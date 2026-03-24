import crypto from 'crypto'
import { prisma } from './prisma'

interface AuditData {
  tenantId: string
  userId?: string
  apiKeyPrefix: string
  action: string
  resourceType: string
  resourceId?: string
  newValue?: any
  ipAddress: string
}

function buildHashData(data: any, previousHash: string, timestamp: string) {
  return {
    action: data.action,
    resourceType: data.resourceType,
    resourceId: data.resourceId || '',
    userId: data.userId || '',
    newValue: JSON.stringify(data.newValue || {}),
    timestamp,
    previousHash,
  };
}

export async function createAuditLog(data: AuditData) {
  const last = await (prisma as any).auditLog.findFirst({
    where: { tenantId: data.tenantId },
    orderBy: { createdAt: 'asc' },
    select: { chainHash: true },
  })

  const previousHash = last?.chainHash ?? '0'.repeat(64)
  const timestamp = new Date().toISOString()

  const content = JSON.stringify({
    tenantId: data.tenantId,
    userId: data.userId,
    apiKeyPrefix: data.apiKeyPrefix,
    action: data.action,
    resourceType: data.resourceType,
    resourceId: data.resourceId,
    ipAddress: data.ipAddress,
    newValue: data.newValue,
    previousHash,
    timestamp,
  })

  const chainHash = crypto.createHash('sha256').update(content).digest('hex')

  return (prisma as any).auditLog.create({
    data: {
      ...data,
      chainHash,
    },
  })
}
