import { Request, Response, NextFunction } from 'express'
import { prisma } from '../lib/prisma'
import bcrypt from 'bcrypt'

declare global {
  namespace Express {
    interface Request {
      tenant: any
      user?: any
    }
  }
}

export async function resolveTenant(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const apiKey = req.headers['x-api-key'] as string

  if (!apiKey) {
    return res.status(401).json({
      error: {
        code: 'NO_API_KEY',
        message: 'API key is required',
        details: null,
      },
    })
  }

  const prefix = apiKey.substring(0, 8)

  const tenants = await (prisma as any).tenant.findMany({
    where: { apiKeyPrefix: prefix },
  })

  let matchedTenant = null

  for (const tenant of tenants) {
    const isMain = await bcrypt.compare(apiKey, tenant.apiKeyHash)
    if (isMain) {
      matchedTenant = tenant
      break
    }

    if (
      tenant.rotatingKeyHash &&
      tenant.rotatingKeyExpiresAt &&
      tenant.rotatingKeyExpiresAt > new Date()
    ) {
      const isRotating = await bcrypt.compare(apiKey, tenant.rotatingKeyHash)
      if (isRotating) {
        matchedTenant = tenant
        break
      }
    }
  }

  if (!matchedTenant) {
    return res.status(401).json({
      error: {
        code: 'INVALID_API_KEY',
        message: 'Invalid API key',
        details: null,
      },
    })
  }

  req.tenant = matchedTenant

  // Get user email from header if provided
  const userEmail = req.headers['x-user-email'] as string
  if (userEmail) {
    const user = await (prisma as any).user.findFirst({
      where: {
        email: userEmail,
        tenantId: matchedTenant.id,
      },
    })
    req.user = user
  } else {
    // Default to owner for backward compatibility
    const owner = await (prisma as any).user.findFirst({
      where: {
        tenantId: matchedTenant.id,
        role: 'OWNER',
      },
    })
    req.user = owner
  }

  next()
}