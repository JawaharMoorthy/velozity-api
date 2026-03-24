import { Router, Request, Response } from 'express'
import { prisma } from '../lib/prisma'
import { createAuditLog } from '../lib/audit'
import { emailQueue } from '../queues/emailQueue'
import bcrypt from 'bcrypt'
import crypto from 'crypto'

const router = Router()

// Create tenant
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name } = req.body
    if (!name) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Name is required', details: null },
      })
    }

    const rawKey = `vg_${crypto.randomBytes(24).toString('hex')}`
    const apiKeyHash = await bcrypt.hash(rawKey, 12)
    const apiKeyPrefix = rawKey.substring(0, 8)

    const tenant = await prisma.tenant.create({
      data: { name, apiKeyHash, apiKeyPrefix },
    })

    return res.status(201).json({
      tenant: { id: tenant.id, name: tenant.name, createdAt: tenant.createdAt },
      apiKey: rawKey,
      message: 'Save this API key — it will never be shown again',
    })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

// Rotate API key
router.post('/rotate-key', async (req: Request, res: Response) => {
  try {
    const tenant = req.tenant
    const user = req.user

    if (!user || user.role !== 'OWNER') {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Only owners can rotate API keys', details: null },
      })
    }

    const newRawKey = `vg_${crypto.randomBytes(24).toString('hex')}`
    const newKeyHash = await bcrypt.hash(newRawKey, 12)
    const newKeyPrefix = newRawKey.substring(0, 8)

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000)

    await prisma.tenant.update({
      where: { id: tenant.id },
      data: {
        rotatingKeyHash: tenant.apiKeyHash,
        rotatingKeyExpiresAt: expiresAt,
        apiKeyHash: newKeyHash,
        apiKeyPrefix: newKeyPrefix,
      },
    })

    await createAuditLog({
      tenantId: tenant.id,
      userId: user.id,
      apiKeyPrefix: tenant.apiKeyPrefix,
      action: 'API_KEY_ROTATED',
      resourceType: 'tenant',
      resourceId: tenant.id,
      ipAddress: req.ip || '0.0.0.0',
    })

    const ownerUsers = await prisma.user.findMany({
      where: { tenantId: tenant.id, role: 'OWNER' },
    })

    for (const owner of ownerUsers) {
      const emailLog = await prisma.emailLog.create({
        data: {
          tenantId: tenant.id,
          recipient: owner.email,
          template: 'API_KEY_ROTATED',
          status: 'pending',
        },
      })
      await emailQueue.add('send-email', {
        recipient: owner.email,
        templateName: 'API_KEY_ROTATED',
        templateData: { rotatedAt: new Date().toISOString() },
        tenantId: tenant.id,
        emailLogId: emailLog.id,
      })
    }

    return res.status(200).json({
      apiKey: newRawKey,
      oldKeyExpiresAt: expiresAt,
      message: 'Old key valid for 15 minutes. Save your new key now.',
    })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

export default router

