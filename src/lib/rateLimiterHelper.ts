import { redis } from './redis'

export async function checkSlidingWindow(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; current: number; limit: number; resetAt: number }> {
  const now = Date.now()
  const windowStart = now - windowMs
  const redisKey = `rl:${key}`

  const pipe = redis.pipeline()
  pipe.zremrangebyscore(redisKey, 0, windowStart)
  pipe.zadd(redisKey, now, `${now}-${Math.random()}`)
  pipe.zcard(redisKey)
  pipe.pexpire(redisKey, windowMs)

  const results = await pipe.exec()
  const current = results![2][1] as number

  const oldest = await redis.zrange(redisKey, 0, 0, 'WITHSCORES')
  const oldestScore = oldest[1] ? parseInt(oldest[1]) : now
  const resetAt = Math.ceil((oldestScore + windowMs) / 1000)

  return { allowed: current <= limit, current, limit, resetAt }
}
