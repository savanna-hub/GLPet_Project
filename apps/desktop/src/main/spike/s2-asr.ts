import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { ASR_CLIENT_TIMEOUT_MS, AsrResponseSchema } from '@gulu/shared'

/**
 * S2 预研：主进程上传录音到本地代理 POST /api/asr 测时延。
 * 与正式契约一致：multipart/form-data（audio / language / duration_ms），
 * 单次 6s 超时，网络错/超时/5xx 重试 1 次，4xx 与响应非法不重试（PRD §4.4 / 实现方案 §4.2）。
 * 只记录字段白名单日志（耗时/状态/尝试次数），不打印音频与转写文本。
 */

export interface S2AsrRequest {
  apiBase: string
  wav: Uint8Array
  durationMs: number
  fetchImpl?: typeof fetch
}

export interface S2AsrOutcome {
  ok: boolean
  attempts: number
  totalMs: number
  upstreamMs: number | null
  text: string | null
  errorCode: 'timeout' | 'network' | 'http' | 'invalid' | null
  httpStatus: number | null
  requestId: string | null
}

/** 仅用于限流分桶，不是鉴权凭据（实现方案 §3.11） */
const SESSION_ID = randomUUID()

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name = (error as { name?: unknown }).name
  return name === 'TimeoutError' || name === 'AbortError'
}

function buildForm(wav: Uint8Array, durationMs: number): FormData {
  const form = new FormData()
  // 复制到独立 ArrayBuffer 的视图，避免 SharedArrayBuffer 类型与 BlobPart 不兼容
  const copy = new Uint8Array(wav.byteLength)
  copy.set(wav)
  form.append('audio', new Blob([copy], { type: 'audio/wav' }), 'speech.wav')
  form.append('language', 'zh')
  form.append('duration_ms', String(Math.round(durationMs)))
  return form
}

export async function requestS2Asr(request: S2AsrRequest): Promise<S2AsrOutcome> {
  const fetchImpl = request.fetchImpl ?? fetch
  const url = `${request.apiBase.replace(/\/+$/, '')}/api/asr`
  const started = performance.now()
  const elapsed = (): number => round(performance.now() - started)

  for (let attempt = 1; attempt <= 2; attempt++) {
    let response: Response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        body: buildForm(request.wav, request.durationMs),
        headers: {
          'X-Gulu-Client': 'desktop',
          'X-Gulu-Session': SESSION_ID,
        },
        signal: AbortSignal.timeout(ASR_CLIENT_TIMEOUT_MS),
      })
    } catch (error) {
      const timedOut = isTimeoutError(error)
      const outcome: S2AsrOutcome = {
        ok: false,
        attempts: attempt,
        totalMs: elapsed(),
        upstreamMs: null,
        text: null,
        errorCode: timedOut ? 'timeout' : 'network',
        httpStatus: null,
        requestId: null,
      }
      if (attempt < 2) continue
      return outcome
    }

    const requestId = response.headers.get('x-request-id')
    if (!response.ok) {
      const outcome: S2AsrOutcome = {
        ok: false,
        attempts: attempt,
        totalMs: elapsed(),
        upstreamMs: null,
        text: null,
        errorCode: 'http',
        httpStatus: response.status,
        requestId,
      }
      if (response.status >= 500 && attempt < 2) continue
      return outcome
    }

    try {
      const json: unknown = await response.json()
      const parsed = AsrResponseSchema.safeParse(json)
      if (!parsed.success) {
        return {
          ok: false,
          attempts: attempt,
          totalMs: elapsed(),
          upstreamMs: null,
          text: null,
          errorCode: 'invalid',
          httpStatus: response.status,
          requestId,
        }
      }
      return {
        ok: true,
        attempts: attempt,
        totalMs: elapsed(),
        upstreamMs: round(parsed.data.latency_ms),
        text: parsed.data.text,
        errorCode: null,
        httpStatus: response.status,
        requestId,
      }
    } catch {
      return {
        ok: false,
        attempts: attempt,
        totalMs: elapsed(),
        upstreamMs: null,
        text: null,
        errorCode: 'invalid',
        httpStatus: response.status,
        requestId,
      }
    }
  }

  return {
    ok: false,
    attempts: 2,
    totalMs: elapsed(),
    upstreamMs: null,
    text: null,
    errorCode: 'network',
    httpStatus: null,
    requestId: null,
  }
}
