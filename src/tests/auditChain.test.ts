import crypto from 'crypto'

function computeHash(fields: any, previousHash: string, timestamp: string): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ ...fields, previousHash, timestamp }))
    .digest('hex')
}

describe('Audit Chain Verification', () => {
  it('should create a valid chain of hashes', () => {
    let previousHash = '0000000000000000'
    const hashes: string[] = []

    for (let i = 0; i < 5; i++) {
      const fields = {
        tenantId: 'tenant-1',
        userId: 'user-1',
        action: 'TEST_ACTION',
        resourceType: 'test',
        resourceId: `resource-${i}`,
        ipAddress: '127.0.0.1',
        newValue: { index: i },
      }
      const timestamp = new Date().toISOString()
      const hash = computeHash(fields, previousHash, timestamp)
      hashes.push(hash)
      previousHash = hash
    }

    expect(hashes.length).toBe(5)
    expect(new Set(hashes).size).toBe(5) // all unique
  })

  it('should detect tampering', () => {
    let previousHash = '0000000000000000'

    const entry1Fields = {
      tenantId: 'tenant-1',
      action: 'CREATE',
      resourceType: 'user',
    }
    const ts1 = new Date().toISOString()
    const hash1 = computeHash(entry1Fields, previousHash, ts1)

    const entry2Fields = {
      tenantId: 'tenant-1',
      action: 'UPDATE',
      resourceType: 'user',
    }
    const ts2 = new Date().toISOString()
    const hash2 = computeHash(entry2Fields, hash1, ts2)

    // Tamper with entry 1
    const tamperedFields = { ...entry1Fields, action: 'DELETE' }
    const tamperedHash = computeHash(tamperedFields, previousHash, ts1)

    // hash2 should not match when recomputed with tampered hash1
    const recomputedHash2 = computeHash(entry2Fields, tamperedHash, ts2)
    expect(recomputedHash2).not.toBe(hash2)
  })

  it('should use genesis hash for first entry', () => {
    const genesisHash = '0000000000000000'
    const fields = { tenantId: 'tenant-1', action: 'CREATE', resourceType: 'user' }
    const timestamp = new Date().toISOString()
    const hash = computeHash(fields, genesisHash, timestamp)
    expect(hash).toBeTruthy()
    expect(hash.length).toBe(64)
  })
})

