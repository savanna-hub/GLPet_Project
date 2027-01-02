import type { Context } from 'hono'
import type { z } from 'zod'
import { JSON_BODY_MAX_BYTES, RATE_LIMIT_WINDOW_MS } from '@gulu/shared'
import { ApiError } from './errors'
import type { AppEnv } from '../context'
import type { RateLimiter } from '../guard/rateLimit'

const encoder = new TextEncoder()

/** 读取并校验 JSON 请求体（大小上限、Content-Type、Zod；失败抛 ApiError） */
export async function readJsonBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase()
  if (!contentType.includes('application/json')) {
    throw new ApiError('UNSUPPORTED_MEDIA', 'expected application/json')
  }
  const lengthHeader = c.req.header('content-length')
  if (lengthHeader && Number(lengthHeader) > JSON_BODY_MAX_BYTES) {
    throw new ApiError('PAYLOAD_TOO_LARGE', 'payload too large')
  }
  const text = await c.req.text()
  if (encoder.encode(text).byteLength > JSON_BODY_MAX_BYTES) {
    throw new ApiError('PAYLOAD_TOO_LARGE', 'payload too large')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    throw new ApiError('BAD_REQUEST', 'invalid json')
  }
  const result = schema.safeParse(parsed)
  if (!result.success) {
    throw new ApiError('BAD_REQUEST', 'invalid request body')
  }
  return result.data
}

/** 客户端 IP（仅用于限流分桶，不写日志）：优先 X-Forwarded-For 第一个地址 */
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = c.req.header('x-real-ip')
  if (realIp) return realIp.trim().slice(0, 64)
  return 'unknown'
}

/** 限流分桶 key：IP + X-Gulu-Session（会话令牌仅限流用，不是鉴权凭据） */
export function rateLimitKey(c: Context, route: string): string {
  const session = (c.req.header('x-gulu-session') ?? '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64)
  return `${route}:${clientIp(c)}:${session || '-'}`
}

export function enforceRateLimit(
  c: Context<AppEnv>,
  limiter: RateLimiter,
  route: string,
  limit: number,
  now: number,
): void {
  const result = limiter.check(
    rateLimitKey(c, route),
    {
      limit,
      windowMs: RATE_LIMIT_WINDOW_MS,
    },
    now,
  )
  if (!result.allowed) {
    throw new ApiError('RATE_LIMITED', 'too many requests', {
      headers: { 'Retry-After': String(result.retryAfterSec) },
    })
  }
}

/** 把 Uint8Array 复制为纯 ArrayBuffer（Hono c.body 对 Uint8Array<ArrayBuffer> 类型更严格） */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}
