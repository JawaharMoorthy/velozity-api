import { Router, Request, Response } from 'express'
import { prisma } from '../lib/prisma'
import crypto from 'crypto'
import * as dotenv from 'dotenv'

dotenv.config()

const router = Router()

function computeHash(fields: {
  tenantId: string
  userId: string
  apiKeyPrefix: string
  action: string
  resourceType: string
  resourceId: string
  ipAddress: string
  newValue: any
  previousHash: string
  timestamp: string
}): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(fields))
    .digest('hex')
}

router.get('/', async (req: Request, res: Response) => {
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

    let previousHash = '0000000000000000'

    for (const log of logs) {
  const newValue = log.newValue as any
  const normalizedNewValue = newValue 
    ? JSON.parse(JSON.stringify(newValue))
    : newValue

  const expected = crypto
    .createHash('sha256')
    .update(JSON.stringify({
      tenantId: log.tenantId,
      userId: log.userId,
      apiKeyPrefix: log.apiKeyPrefix,
      action: log.action,
      resourceType: log.resourceType,
      resourceId: log.resourceId,
      ipAddress: log.ipAddress,
      newValue: normalizedNewValue,
      previousHash,
      timestamp: log.hashTimestamp,
    }))
    .digest('hex')

  if (expected !== log.chainHash) {
    return res.status(200).json({
      intact: false,
      brokenAtId: log.id,
      message: 'Audit chain has been tampered with',
    })
  }
  previousHash = log.chainHash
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
