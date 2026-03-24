import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import * as dotenv from 'dotenv'

dotenv.config()

// Use require to avoid type conflicts between pg versions
const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})

const adapter = new PrismaPg(pool)
export const prisma = new PrismaClient({ adapter } as any)

export function scopedPrisma(tenantId: string) {
  const p = prisma as any
  return {
    user: {
      findMany: (args?: any) =>
        p.user.findMany({ ...args, where: { ...args?.where, tenantId } }),
      findFirst: (args?: any) =>
        p.user.findFirst({ ...args, where: { ...args?.where, tenantId } }),
      create: (args: any) =>
        p.user.create({ ...args, data: { ...args.data, tenantId } }),
      count: (args?: any) =>
        p.user.count({ ...args, where: { ...args?.where, tenantId } }),
    },
    auditLog: {
      findMany: (args?: any) =>
        p.auditLog.findMany({ ...args, where: { ...args?.where, tenantId } }),
      findFirst: (args?: any) =>
        p.auditLog.findFirst({ ...args, where: { ...args?.where, tenantId } }),
      create: (args: any) =>
        p.auditLog.create({ ...args, data: { ...args.data, tenantId } }),
    },
    emailLog: {
      findMany: (args?: any) =>
        p.emailLog.findMany({ ...args, where: { ...args?.where, tenantId } }),
      create: (args: any) =>
        p.emailLog.create({ ...args, data: { ...args.data, tenantId } }),
      update: (args: any) =>
        p.emailLog.update({ ...args }),
    },
  }
}
