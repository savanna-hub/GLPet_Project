/**
 * 领域层结果类型（实现方案 §3.13）：领域函数返回 Result<T, DomainError>，不把异常直接抛给 UI。
 * 用户可见错误文案一律从台词库按 messageKey 取（不出现堆栈 / 英文 / HTTP 状态码）。
 */
export type Result<T, E = DomainError> = { ok: true; value: T } | { ok: false; error: E }

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value }
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error }
}

export type DomainErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'storage'
  | 'timeout'
  | 'network'
  | 'http'
  | 'invalid_response'
  | 'permission'
  | 'unavailable'
  | 'unknown'

export interface DomainError {
  code: DomainErrorCode
  /** 台词库中用户化文案的 key（如 'toast.genericError'） */
  messageKey: string
  /** 仅供本地日志排障（不直接展示给用户） */
  detail?: string
}

export function domainError(
  code: DomainErrorCode,
  messageKey: string,
  detail?: string,
): DomainError {
  return detail === undefined ? { code, messageKey } : { code, messageKey, detail }
}
