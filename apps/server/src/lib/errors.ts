/**
 * 统一错误体与上游错误分类（实现方案 §4.1 / §3.11）。
 * 错误体：{ error: { code, message, requestId } }；客户端据此映射为人设化兜底，不展示原文。
 */
export const ERROR_STATUS = {
  BAD_REQUEST: 400,
  RATE_LIMITED: 429,
  UNSUPPORTED_MEDIA: 415,
  PAYLOAD_TOO_LARGE: 413,
  UPSTREAM_TIMEOUT: 504,
  UPSTREAM_ERROR: 502,
  INTERNAL: 500,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

export class ApiError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly headers: Record<string, string>

  constructor(
    code: ErrorCode,
    message: string,
    options: { status?: number; headers?: Record<string, string> } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = options.status ?? ERROR_STATUS[code]
    this.headers = options.headers ?? {}
  }
}

export interface ErrorBody {
  error: { code: ErrorCode; message: string; requestId: string }
}

export function errorBody(code: ErrorCode, message: string, requestId: string): ErrorBody {
  return { error: { code, message, requestId } }
}

/** 上游调用错误（与降级原因四分类对齐：timeout / network / http / shape） */
export type UpstreamErrorKind = 'timeout' | 'network' | 'http' | 'shape'

export class UpstreamError extends Error {
  constructor(
    readonly kind: UpstreamErrorKind,
    message: string,
  ) {
    super(message)
    this.name = 'UpstreamError'
  }
}

export function isAbortLike(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true
  return /timeout|aborted|abort/i.test(error.message)
}

/** 把未知异常归一化为 UpstreamError */
export function toUpstreamError(error: unknown): UpstreamError {
  if (error instanceof UpstreamError) return error
  if (isAbortLike(error)) {
    return new UpstreamError('timeout', error instanceof Error ? error.message : 'timeout')
  }
  return new UpstreamError('network', error instanceof Error ? error.message : String(error))
}
