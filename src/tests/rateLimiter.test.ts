import { checkSlidingWindow } from '../lib/rateLimiterHelper'
import { redis } from '../lib/redis'

describe('Sliding Window Rate Limiter', () => {
  afterEach(async () => {
    await redis.flushall()
  })

  afterAll(async () => {
    await redis.quit()
  })

  it('should allow requests within limit', async () => {
    const result = await checkSlidingWindow('test:key', 10, 60000)
    expect(result.allowed).toBe(true)
    expect(result.current).toBe(1)
  })

  it('should block requests over limit', async () => {
    for (let i = 0; i < 10; i++) {
      await checkSlidingWindow('test:block', 10, 60000)
    }
    const result = await checkSlidingWindow('test:block', 10, 60000)
    expect(result.allowed).toBe(false)
    expect(result.current).toBe(11)
  })

  it('should slide the window correctly', async () => {
    const now = Date.now()
    const key = 'test:slide'

    // Add 5 old requests outside window
    for (let i = 0; i < 5; i++) {
      await redis.zadd(`rl:${key}`, now - 70000, `old-${i}`)
    }

    // Add 5 recent requests inside window
    for (let i = 0; i < 5; i++) {
      await checkSlidingWindow(key, 10, 60000)
    }

    // Should have space for more (old ones expired)
    const result = await checkSlidingWindow(key, 10, 60000)
    expect(result.allowed).toBe(true)
    expect(result.current).toBeLessThanOrEqual(6)
  })

  it('should return correct reset time', async () => {
    const result = await checkSlidingWindow('test:reset', 10, 60000)
    const now = Math.floor(Date.now() / 1000)
    expect(result.resetAt).toBeGreaterThan(now)
    expect(result.resetAt).toBeLessThanOrEqual(now + 61)
  })
})
