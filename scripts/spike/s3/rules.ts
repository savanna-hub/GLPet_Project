/**
 * S3 预研用最小规则子集（最终版在 packages/content/rules/banned-phrases.json，
 * 由服务端后置校验与 check-content CI 共用）。
 */
export const BANNED_PHRASES: string[] = [
  '作为AI',
  '作为 AI',
  '作为人工智能',
  '你应该',
  '你这是抑郁',
  '只有我最懂你',
  '主人',
]

export const INVITE_ALLOWED_EMOTIONS = ['tired', 'low', 'anxious'] as const
