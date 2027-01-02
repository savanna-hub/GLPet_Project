import type { Context } from 'hono'
import {
  ASR_MAX_AUDIO_BYTES,
  ASR_SERVER_BUDGET_MS,
  AsrResponseSchema,
  RECORDING_MAX_MS,
} from '@gulu/shared'
import type { AppContext, AppEnv } from '../context'
import { ApiError, toUpstreamError } from '../lib/errors'
import { enforceRateLimit } from '../lib/request'

/**
 * POST /api/asr（实现方案 §4.1 / §4.2）：
 * multipart/form-data：audio（16k 单声道 WAV ≤2MB / ≤30s）、language=zh、duration_ms；
 * 上游 4.5s（服务端总预算 5.5s）；服务端不重试（客户端对网络错/超时/5xx 重试 1 次，4xx 不重试）。
 * 日志只记 ok / latency_ms / error_type，绝不记录转写文本。
 */
export async function handleAsr(c: Context<AppEnv>, ctx: AppContext): Promise<Response> {
  const started = performance.now()
  const requestId = c.get('requestId')
  enforceRateLimit(c, ctx.limiter, 'asr', ctx.config.limits.asr, ctx.now())

  const contentType = (c.req.header('content-type') ?? '').toLowerCase()
  if (!contentType.startsWith('multipart/form-data')) {
    throw new ApiError('UNSUPPORTED_MEDIA', 'expected multipart/form-data')
  }

  let form: FormData
  try {
    form = await c.req.formData()
  } catch {
    throw new ApiError('BAD_REQUEST', 'invalid form data')
  }

  const audio = form.get('audio')
  if (audio === null || typeof audio === 'string') {
    throw new ApiError('BAD_REQUEST', 'missing audio')
  }
  const blob = audio as Blob
  if (blob.size === 0) throw new ApiError('BAD_REQUEST', 'empty audio')
  if (blob.size > ASR_MAX_AUDIO_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE', 'audio too large')

  const durationRaw = form.get('duration_ms')
  if (typeof durationRaw === 'string' && durationRaw.trim().length > 0) {
    const duration = Number(durationRaw)
    if (!Number.isFinite(duration) || duration < 0 || duration > RECORDING_MAX_MS) {
      throw new ApiError('BAD_REQUEST', 'invalid duration_ms')
    }
  }
  const languageRaw = form.get('language')
  const language =
    typeof languageRaw === 'string' && /^[a-zA-Z-]{2,8}$/.test(languageRaw) ? languageRaw : 'zh'

  const wav = new Uint8Array(await blob.arrayBuffer())
  const isWav =
    wav.byteLength >= 12 &&
    String.fromCharCode(wav[0] ?? 0, wav[1] ?? 0, wav[2] ?? 0, wav[3] ?? 0) === 'RIFF' &&
    String.fromCharCode(wav[8] ?? 0, wav[9] ?? 0, wav[10] ?? 0, wav[11] ?? 0) === 'WAVE'
  if (!isWav) throw new ApiError('UNSUPPORTED_MEDIA', 'expected wav audio')

  try {
    const timeoutMs = Math.min(ctx.config.asr.timeoutMs, ASR_SERVER_BUDGET_MS)
    const result = await ctx.providers.asr.transcribe(wav, {
      signal: AbortSignal.timeout(timeoutMs),
      language,
    })
    const text = result.text.trim()
    if (text.length === 0) throw toUpstreamError(new Error('empty transcription'))
    const latencyMs = Math.round(performance.now() - started)
    const body = AsrResponseSchema.parse({
      text,
      confidence: result.confidence,
      words: result.words ?? null,
      latency_ms: latencyMs,
    })
    c.header('Cache-Control', 'no-store')
    ctx.logger.info('asr', {
      requestId: requestId.slice(0, 8),
      ok: true,
      latency_ms: latencyMs,
    })
    return c.json(body, 200)
  } catch (error) {
    const upstream = toUpstreamError(error)
    ctx.logger.warn('asr', {
      requestId: requestId.slice(0, 8),
      ok: false,
      error_type: upstream.kind,
      ms: Math.round(performance.now() - started),
    })
    throw new ApiError(
      upstream.kind === 'timeout' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
      'asr upstream error',
    )
  }
}
