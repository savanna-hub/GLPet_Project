import { describe, expect, it } from 'vitest'
import { createMemoryRateLimiter } from './rateLimit'

describe('guard/rateLimit：按 key 固定窗口限流', () => {
  it('达到上限前放行，超限拒绝并给出 retryAfterSec', () => {
    const limiter = createMemoryRateLimiter()
    const rule = { limit: 3, windowMs: 60_000 }
    const t0 = 1_000_000
    expect(limiter.check('chat:1.2.3.4:abc', rule, t0).allowed).toBe(true)
    expect(limiter.check('chat:1.2.3.4:abc', rule, t0 + 1000).allowed).toBe(true)
    expect(limiter.check('chat:1.2.3.4:abc', rule, t0 + 2000).allowed).toBe(true)
    const blocked = limiter.check('chat:1.2.3.4:abc', rule, t0 + 15_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSec).toBe(45)
  })

  it('不同 key 独立计数；窗口过期后重新计数', () => {
    const limiter = createMemoryRateLimiter()
    const rule = { limit: 1, windowMs: 60_000 }
    expect(limiter.check('a', rule, 0).allowed).toBe(true)
    expect(limiter.check('a', rule, 1).allowed).toBe(false)
    expect(limiter.check('b', rule, 1).allowed).toBe(true)
    expect(limiter.check('a', rule, 60_000).allowed).toBe(true)
  })

  it('reset 清空全部计数', () => {
    const limiter = createMemoryRateLimiter()
    const rule = { limit: 1, windowMs: 60_000 }
    expect(limiter.check('a', rule, 0).allowed).toBe(true)
    expect(limiter.check('a', rule, 1).allowed).toBe(false)
    limiter.reset()
    expect(limiter.check('a', rule, 2).allowed).toBe(true)
  })
})
