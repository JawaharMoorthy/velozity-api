import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import bcrypt from 'bcrypt'
import crypto from 'crypto'
import * as dotenv from 'dotenv'

dotenv.config()

const { Pool } = require('pg')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter } as any)

async function createAuditChain(
  tenantId: string,
  apiKeyPrefix: string,
  userId: string
) {
  let previousHash = '0000000000000000'

  for (let i = 0; i < 10; i++) {
    const hashTimestamp = new Date().toISOString()

    const hashInput = {
      tenantId,
      userId,
      apiKeyPrefix,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: `seed-user-${i}`,
      ipAddress: '127.0.0.1',
      newValue: { index: i, seeded: true },
      previousHash,
      timestamp: hashTimestamp,
    }

    const chainHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(hashInput))
      .digest('hex')

    await (prisma as any).auditLog.create({
      data: {
        tenantId,
        userId,
        apiKeyPrefix,
        action: 'USER_CREATED',
        resourceType: 'user',
        resourceId: `seed-user-${i}`,
        ipAddress: '127.0.0.1',
        newValue: { index: i, seeded: true },
        chainHash,
        hashTimestamp,
      },
    })

    previousHash = chainHash
  }
}

async function main() {
  console.log('Seeding database...')

  await (prisma as any).emailLog.deleteMany()
  await (prisma as any).auditLog.deleteMany()
  await (prisma as any).user.deleteMany()
  await (prisma as any).tenant.deleteMany()

  for (let t = 1; t <= 2; t++) {
    const rawKey = `vg_${crypto.randomBytes(24).toString('hex')}`
    const apiKeyHash = await bcrypt.hash(rawKey, 12)
    const apiKeyPrefix = rawKey.substring(0, 8)

    console.log(`\nTenant ${t} API Key (save this!): ${rawKey}`)

    const tenant = await (prisma as any).tenant.create({
      data: { name: `Tenant ${t}`, apiKeyHash, apiKeyPrefix },
    })

    const owner = await (prisma as any).user.create({
      data: {
        email: `owner${t}@test.com`,
        role: 'OWNER',
        tenantId: tenant.id,
      },
    })

    await (prisma as any).user.createMany({
      data: [
        { email: `member${t}a@test.com`, role: 'MEMBER', tenantId: tenant.id },
        { email: `member${t}b@test.com`, role: 'MEMBER', tenantId: tenant.id },
      ],
    })

    await createAuditChain(tenant.id, apiKeyPrefix, owner.id)
    console.log(`Tenant ${t} created with 3 users and 10 audit log entries`)
  }

  console.log('\nSeeding complete!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
