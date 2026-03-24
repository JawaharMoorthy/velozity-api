import { Router, Request, Response } from 'express'
import { prisma } from '../lib/prisma'
import { redis } from '../lib/redis'
import { emailQueue, deadLetterQueue } from '../queues/emailQueue'
import { internalKeyAuth } from '../middleware/auth'

const router = Router()
const responseTimes: number[] = []

export function recordResponseTime(ms: number) {
  responseTimes.push(ms)
  if (responseTimes.length > 1000) responseTimes.shift()
}

router.get('/health', internalKeyAuth, async (req: Request, res: Response) => {
  try {
    let dbStatus = 'ok'
    try {
      await (prisma as any).$queryRaw`SELECT 1`
    } catch {
      dbStatus = 'error'
    }

    let redisStatus = 'ok'
    try {
      await redis.ping()
    } catch {
      redisStatus = 'error'
    }

    const pendingJobs = await emailQueue.getWaitingCount()
    const failedJobs = await emailQueue.getFailedCount()
    const dlqJobs = await deadLetterQueue.getWaitingCount()

    const avgResponseTime =
      responseTimes.length > 0
        ? Math.round(
            responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
          )
        : 0

    return res.status(200).json({
      status:
        dbStatus === 'ok' && redisStatus === 'ok' ? 'healthy' : 'degraded',
      database: dbStatus,
      redis: redisStatus,
      queue: {
        pending: pendingJobs,
        failed: failedJobs,
        deadLetter: dlqJobs,
      },
      avgResponseTimeMs: avgResponseTime,
      timestamp: new Date().toISOString(),
    })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

router.get('/metrics', internalKeyAuth, async (req: Request, res: Response) => {
  try {
    const tenants = await (prisma as any).tenant.findMany({
      include: { users: true, emailLogs: true },
    })

    const metrics = await Promise.all(
      tenants.map(async (tenant: any) => {
        // Total requests from Redis
        const globalKey = `rl:global:${tenant.id}`
        const totalRequests = await redis.zcard(globalKey)

        // Requests by endpoint
        const endpointKeys = await redis.keys(`rl:endpoint:${tenant.id}:*`)
        const requestsByEndpoint: Record<string, number> = {}
        for (const key of endpointKeys) {
          const endpoint = key.replace(`rl:endpoint:${tenant.id}:`, '')
          requestsByEndpoint[endpoint] = await redis.zcard(key)
        }

        // Rate limit breaches
        const breachKey = `rl:breach:${tenant.id}`
        const breachCount = parseInt((await redis.get(breachKey)) || '0')

        // Email stats
        const emailSuccess = tenant.emailLogs.filter(
          (e: any) => e.status === 'sent'
        ).length
        const emailTotal = tenant.emailLogs.length

        return {
          tenantId: tenant.id,
          tenantName: tenant.name,
          totalUsers: tenant.users.length,
          totalRequests,
          requestsByEndpoint,
          rateLimitBreachCount: breachCount,
          emailDeliverySuccessRate:
            emailTotal > 0
              ? Math.round((emailSuccess / emailTotal) * 100)
              : 0,
        }
      })
    )

    return res.status(200).json({ metrics })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

export default router
