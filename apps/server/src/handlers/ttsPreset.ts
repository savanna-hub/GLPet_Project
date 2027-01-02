import type { Context } from 'hono'
import { z } from 'zod'
import { TTS_PRESET_CDN_SMAXAGE_SEC } from '@gulu/shared'
import type { AppContext, AppEnv } from '../context'
import { highFrequency } from '../lib/content'
import { ApiError, toUpstreamError } from '../lib/errors'
import { ttsRateMultiplier } from '../lib/env'
import { enforceRateLimit, toArrayBuffer } from '../lib/request'

const RateQuerySchema = z.enum(['slow', 'normal', 'fast'])

/**
 * GET /api/tts/preset?presetId=&rate=&v=（实现方案 §4.2）：
 * - presetId 必须在 high-frequency.json 白名单内（否则 400）；不接受客户端传 text；
 * - 服务端始终按当前内容表取文案，防止白名单被当作任意文本的免费 TTS；
 * - v 仅作缓存失效参数（不做严格相等校验）；带 v → public, s-maxage=2592000, immutable；
 *   缺 v → private, no-store；
 * - 实例内存缓存按 presetId + 语速缓存（热缓存）；日志只记 presetId / ok / 耗时。
 */
export async function handleTtsPreset(c: Context<AppEnv>, ctx: AppContext): Promise<Response> {
  const started = performance.now()
  const requestId = c.get('requestId')
  enforceRateLimit(c, ctx.limiter, 'ttsPreset', ctx.config.limits.ttsPreset, ctx.now())

  if (c.req.query('text') !== undefined) {
    throw new ApiError('BAD_REQUEST', 'text is not accepted')
  }
  const presetId = (c.req.query('presetId') ?? '').trim()
  if (presetId.length === 0) throw new ApiError('BAD_REQUEST', 'missing presetId')
  const item = highFrequency.items.find((entry) => entry.id === presetId)
  if (!item) throw new ApiError('BAD_REQUEST', 'unknown presetId')

  const rateRaw = c.req.query('rate')
  let rateCode: 'slow' | 'normal' | 'fast' | undefined
  if (rateRaw !== undefined) {
    const parsed = RateQuerySchema.safeParse(rateRaw)
    if (!parsed.success) throw new ApiError('BAD_REQUEST', 'invalid rate')
    rateCode = parsed.data
  }
  const rate = ttsRateMultiplier(rateCode ?? item.rate, ctx.config.tts.defaultRate)
  const cacheKey = `${presetId}|${rate}`

  let cached = ctx.ttsPresetCache.get(cacheKey)
  if (!cached) {
    try {
      const result = await ctx.providers.tts.synthesize(item.text, {
        signal: AbortSignal.timeout(ctx.config.tts.timeoutMs),
        rate,
        format: 'mp3',
      })
      cached = { audio: result.audio, contentType: result.contentType || 'audio/mpeg' }
      ctx.ttsPresetCache.set(cacheKey, cached)
    } catch (error) {
      const upstream = toUpstreamError(error)
      ctx.logger.warn('tts_preset', {
        requestId: requestId.slice(0, 8),
        presetId,
        ok: false,
        reason: upstream.kind,
      })
      throw new ApiError(
        upstream.kind === 'timeout' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
        'tts upstream error',
      )
    }
  }

  const version = c.req.query('v')
  const cacheControl =
    version !== undefined && version.length > 0
      ? `public, s-maxage=${TTS_PRESET_CDN_SMAXAGE_SEC}, immutable`
      : 'private, no-store'

  ctx.logger.info('tts_preset', {
    requestId: requestId.slice(0, 8),
    presetId,
    ok: true,
    ms: Math.round(performance.now() - started),
  })
  return c.body(toArrayBuffer(cached.audio), 200, {
    'Content-Type': cached.contentType,
    'Cache-Control': cacheControl,
  })
}
