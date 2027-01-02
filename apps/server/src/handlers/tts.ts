import type { Context } from 'hono'
import { z } from 'zod'
import { TTS_TEXT_MAX_CHARS, countChars } from '@gulu/shared'
import type { AppContext, AppEnv } from '../context'
import { ApiError, toUpstreamError } from '../lib/errors'
import { ttsRateMultiplier } from '../lib/env'
import { enforceRateLimit, readJsonBody, toArrayBuffer } from '../lib/request'

const TtsBodySchema = z.object({
  text: z.string().min(1),
  rate: z.enum(['slow', 'normal', 'fast']).optional(),
})

/**
 * POST /api/tts（实现方案 §4.1 / §4.2）：动态语音合成。
 * 入参 `{ text, rate? }`（text ≤60 字；MVP 不接受客户端指定 voice）；上游 7.5s 超时；
 * 响应 audio/mpeg + `Cache-Control: private, no-store`（不缓存个人文本；客户端本地 audio_cache 复用）。
 * 日志只记字数与耗时，不记录文本。
 */
export async function handleTts(c: Context<AppEnv>, ctx: AppContext): Promise<Response> {
  const started = performance.now()
  const requestId = c.get('requestId')
  enforceRateLimit(c, ctx.limiter, 'tts', ctx.config.limits.tts, ctx.now())

  const body = await readJsonBody(c, TtsBodySchema)
  const text = body.text.trim()
  if (text.length === 0) throw new ApiError('BAD_REQUEST', 'empty text')
  const chars = countChars(text)
  if (chars > TTS_TEXT_MAX_CHARS) throw new ApiError('BAD_REQUEST', 'text too long')

  const rate = ttsRateMultiplier(body.rate, ctx.config.tts.defaultRate)
  try {
    const result = await ctx.providers.tts.synthesize(text, {
      signal: AbortSignal.timeout(ctx.config.tts.timeoutMs),
      rate,
      format: 'mp3',
    })
    ctx.logger.info('tts', {
      requestId: requestId.slice(0, 8),
      ok: true,
      chars,
      rate,
      ms: Math.round(performance.now() - started),
    })
    return c.body(toArrayBuffer(result.audio), 200, {
      'Content-Type': result.contentType || 'audio/mpeg',
      'Cache-Control': 'private, no-store',
    })
  } catch (error) {
    const upstream = toUpstreamError(error)
    ctx.logger.warn('tts', {
      requestId: requestId.slice(0, 8),
      ok: false,
      reason: upstream.kind,
      chars,
      ms: Math.round(performance.now() - started),
    })
    throw new ApiError(
      upstream.kind === 'timeout' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
      'tts upstream error',
    )
  }
}
