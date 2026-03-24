import { Router, Request, Response } from 'express'
import { prisma, scopedPrisma } from '../lib/prisma'
import crypto from 'crypto'
import * as dotenv from 'dotenv'

dotenv.config()

const router = Router()

router.get('/', async (req: Request, res: Response) => {
  try {
    const db = scopedPrisma(req.tenant.id)
    const { userId, action, resourceType, from, to, cursor, limit } = req.query

    const where: any = {}
    if (userId) where.userId = userId
    if (action) where.action = action
    if (resourceType) where.resourceType = resourceType
    if (from || to) {
      where.createdAt = {}
      if (from) where.createdAt.gte = new Date(from as string)
      if (to) where.createdAt.lte = new Date(to as string)
    }
    if (cursor) {
      where.cursor = { gt: BigInt(cursor as string) }
    }

    const take = Math.min(parseInt(limit as string) || 20, 100)
    const logs = await db.auditLog.findMany({
      where: { ...where, tenantId: req.tenant.id },
      orderBy: { cursor: 'asc' },
      take: take + 1,
    })

    const hasMore = logs.length > take
    const items = hasMore ? logs.slice(0, take) : logs
    const nextCursor = hasMore ? items[items.length - 1].cursor.toString() : null

    return res.status(200).json({
      logs: items.map((l: any) => ({ ...l, cursor: l.cursor.toString() })),
      nextCursor,
      hasMore,
    })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

router.get('/verify', async (req: Request, res: Response) => {
  try {
    const internalKey = req.headers['x-internal-key'] as string
    if (!internalKey || internalKey !== process.env.INTERNAL_API_KEY) {
      return res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Invalid internal API key', details: null },
      })
    }

    const { tenantId } = req.query
    if (!tenantId) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'tenantId is required', details: null },
      })
    }

    const logs = await (prisma as any).auditLog.findMany({
      where: { tenantId: tenantId as string },
      orderBy: { cursor: 'asc' },
    })

    let previousHash = '0'.repeat(64) // Initial hash for the first entry

    for (const log of logs) {
      const { chainHash, cursor, createdAt, ...data } = log
      const content = JSON.stringify({
        ...data,
        previousHash,
        timestamp: createdAt.toISOString(),
      })
      const expected = crypto.createHash('sha256').update(content).digest('hex')

      if (expected !== chainHash) {
        console.log("❌ BROKEN AT:", log.id);
        return res.status(200).json({
          intact: false,
          brokenAtId: log.id,
          message: 'Audit chain has been tampered with',
        })
      }
      previousHash = chainHash
    }

    return res.status(200).json({
      intact: true,
      verified: logs.length,
      message: 'Audit chain is intact',
    })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

export default router
