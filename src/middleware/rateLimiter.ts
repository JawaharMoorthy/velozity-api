import { Request, Response, NextFunction } from 'express'
import { redis } from '../lib/redis'
import { checkSlidingWindow } from '../lib/rateLimiterHelper'
import { emailQueue } from '../queues/emailQueue'
import { prisma } from '../lib/prisma'

const ENDPOINT_LIMITS: Record<string, number> = {
  'POST:/api/users': 50,
  'POST:/api/tenants': 20,
  'GET:/api/users': 200,
  'GET:/audit': 100,
}

export async function rateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const tenantId = req.tenant?.id
  const apiKey = req.headers['x-api-key'] as string
  const endpoint = `${req.method}:${req.path}`

  const [globalResult, endpointResult, burstResult] = await Promise.all([
    checkSlidingWindow(`global:${tenantId}`, 1000, 60_000),
    checkSlidingWindow(
      `endpoint:${tenantId}:${endpoint}`,
      ENDPOINT_LIMITS[endpoint] || 300,
      60_000
    ),
    checkSlidingWindow(`burst:${apiKey}`, 50, 5_000),
  ])

  res.setHeader('X-RateLimit-Limit', globalResult.limit)
  res.setHeader(
    'X-RateLimit-Remaining',
    Math.max(0, globalResult.limit - globalResult.current)
  )
  res.setHeader('X-RateLimit-Reset', globalResult.resetAt)

  // Check 80% warning and send email (max once per hour)
  if (globalResult.current >= globalResult.limit * 0.8) {
    const warningKey = `rl:warning:${tenantId}`
    const alreadyWarned = await redis.get(warningKey)
    if (!alreadyWarned) {
      await redis.set(warningKey, '1', 'EX', 3600)
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        include: { users: { where: { role: 'OWNER' } } },
      })
      if (tenant?.users[0]) {
        const emailLog = await prisma.emailLog.create({
          data: {
            tenantId,
            recipient: tenant.users[0].email,
            template: 'RATE_LIMIT_WARNING',
            status: 'pending',
          },
        })
        await emailQueue.add('send-email', {
          recipient: tenant.users[0].email,
          templateName: 'RATE_LIMIT_WARNING',
          templateData: {
            current: globalResult.current,
            limit: globalResult.limit,
          },
          tenantId,
          emailLogId: emailLog.id,
        })
      }
    }
  }

  const checks = [
    { ...globalResult, tier: 'global' },
    { ...endpointResult, tier: 'endpoint' },
    { ...burstResult, tier: 'burst' },
  ]

for (const check of checks) {
    if (!check.allowed) {
      await redis.incr(`rl:breach:${tenantId}`)
      return res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Rate limit exceeded',
          details: {
            tier: check.tier,
            limit: check.limit,
            current: check.current,
            retryAfter: check.resetAt - Math.floor(Date.now() / 1000),
          },
        },
      })
    }
  }

  next()
}