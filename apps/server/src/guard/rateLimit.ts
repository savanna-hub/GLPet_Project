/**
 * 限流（实现方案 §3.11 / §4.1）：按 IP + X-Gulu-Session 的固定窗口计数（1 分钟窗口）。
 * W2 使用实例内存实现；接口保持 RateLimiter，后续可平换 Upstash Redis（未配置时内存兜底）。
 */
export interface RateLimitRule {
  limit: number
  windowMs: number
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSec: number
}

export interface RateLimiter {
  check(key: string, rule: RateLimitRule, now: number): RateLimitResult
  reset(): void
}

interface Bucket {
  windowStart: number
  count: number
}

export function createMemoryRateLimiter(): RateLimiter {
  const buckets = new Map<string, Bucket>()
  let lastPrune = 0

  return {
    check(key, rule, now) {
      if (now - lastPrune > 5 * 60 * 1000) {
        lastPrune = now
        for (const [bucketKey, bucket] of buckets) {
          if (now - bucket.windowStart >= rule.windowMs) buckets.delete(bucketKey)
        }
      }
      let bucket = buckets.get(key)
      if (!bucket || now - bucket.windowStart >= rule.windowMs) {
        bucket = { windowStart: now, count: 0 }
        buckets.set(key, bucket)
      }
      if (bucket.count >= rule.limit) {
        const retryAfterMs = bucket.windowStart + rule.windowMs - now
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        }
      }
      bucket.count += 1
      return {
        allowed: true,
        remaining: Math.max(0, rule.limit - bucket.count),
        retryAfterSec: 0,
      }
    },
    reset() {
      buckets.clear()
      lastPrune = 0
    },
  }
}
