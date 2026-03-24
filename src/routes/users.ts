import { Router, Request, Response } from 'express'
import { prisma, scopedPrisma } from '../lib/prisma'
import { createAuditLog } from '../lib/audit'
import { emailQueue } from '../queues/emailQueue'

const router = Router()

// Get all users in tenant
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = scopedPrisma(req.tenant.id)
    const users = await db.user.findMany()
    return res.status(200).json({ users })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

// Invite user to tenant
router.post('/', async (req: Request, res: Response) => {
  try {
    const { email, role } = req.body
    const tenant = req.tenant

    if (!email) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Email is required', details: null },
      })
    }

    if (req.user?.role !== 'OWNER') {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Only owners can invite users', details: null },
      })
    }

    const db = scopedPrisma(tenant.id)
    const existing = await db.user.findFirst({ where: { email } })
    if (existing) {
      return res.status(409).json({
        error: { code: 'CONFLICT', message: 'User already exists in tenant', details: null },
      })
    }

    const user = await db.user.create({
      data: { email, role: role === 'OWNER' ? 'OWNER' : 'MEMBER' },
    })

    await createAuditLog({
      tenantId: tenant.id,
      userId: req.user?.id,
      apiKeyPrefix: tenant.apiKeyPrefix,
      action: 'USER_INVITED',
      resourceType: 'user',
      resourceId: user.id,
      newValue: { email, role: user.role },
      ipAddress: req.ip || '0.0.0.0',
    })

    const emailLog = await prisma.emailLog.create({
      data: {
        tenantId: tenant.id,
        recipient: email,
        template: 'USER_INVITED',
        status: 'pending',
      },
    })

    await emailQueue.add('send-email', {
      recipient: email,
      templateName: 'USER_INVITED',
      templateData: { email, tenantName: tenant.name, role: user.role },
      tenantId: tenant.id,
      emailLogId: emailLog.id,
    })

    return res.status(201).json({ user })
  } catch (error: any) {
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: error.message, details: null },
    })
  }
})

export default router

