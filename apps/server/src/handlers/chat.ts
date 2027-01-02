import type { Context } from 'hono'
import { z } from 'zod'
import {
  CHAT_INPUT_MAX_CHARS,
  CHAT_SERVER_BUDGET_MS,
  ChatRequestSchema,
  buildCrisisShortCircuit,
  truncateChars,
  type ChatRequest,
  type ChatResponse,
} from '@gulu/shared'
import type { AppContext, AppEnv } from '../context'
import { containsCrisisKeywords } from '../guard/crisisWords'
import { validateChatOutput } from '../guard/validateOutput'
import { ApiError, toUpstreamError } from '../lib/errors'
import { enforceRateLimit, readJsonBody } from '../lib/request'

/** 先宽松读 input（超出 2000 字截断，PRD / 实现方案 §3.11），再按唯一契约 ChatRequestSchema 校验 */
const RawChatBodySchema = z.object({ input: z.string().min(1) }).passthrough()

/**
 * POST /api/chat（实现方案 §4.1 / §4.2）：
 * 入参校验 → 限流 → 危机词短路（不调用模型）→ 选择 Provider → 调 LLM（上游 7.2s，不重试）
 * → 后置校验/修复/兜底（validateOutput）→ 组装 meta → 返回。
 * 任何上游异常一律 HTTP 200 + 合法兜底 JSON + meta.degraded=true；只有入参错误返回 4xx。
 * 日志只记枚举与耗时，不记录输入原文、模型输出。
 */
export async function handleChat(c: Context<AppEnv>, ctx: AppContext): Promise<Response> {
  const started = performance.now()
  enforceRateLimit(c, ctx.limiter, 'chat', ctx.config.limits.chat, ctx.now())

  const raw = await readJsonBody(c, RawChatBodySchema)
  const input = truncateChars(raw.input.trim(), CHAT_INPUT_MAX_CHARS)
  const parsed = ChatRequestSchema.safeParse({ ...raw, input })
  if (!parsed.success) throw new ApiError('BAD_REQUEST', 'invalid chat request')
  const request: ChatRequest = parsed.data
  const requestId = c.get('requestId')

  c.header('Cache-Control', 'no-store')

  // 服务端危机词短路：命中即不调用模型，直接返回 severity=crisis（来源 server_keyword）
  if (containsCrisisKeywords(request.input)) {
    const response = buildCrisisShortCircuit('server_keyword')
    ctx.logger.info('chat', {
      requestId: requestId.slice(0, 8),
      severity: 'crisis',
      source: 'server_keyword',
      ms: Math.round(performance.now() - started),
    })
    return c.json(response, 200)
  }

  const userPayload = JSON.stringify({
    input: request.input,
    acoustic: request.acoustic,
    emotion_hint: request.emotion_hint,
    context: request.context,
    scene: request.scene,
    client_version: request.client_version,
  })

  let rawText: string | null = null
  let degradeReason: string | null = null
  const timeoutMs = Math.max(200, Math.min(ctx.config.llm.timeoutMs, CHAT_SERVER_BUDGET_MS))
  try {
    rawText = await ctx.providers.llm.complete(ctx.prompts.system, userPayload, {
      signal: AbortSignal.timeout(timeoutMs),
      temperature: ctx.config.llm.temperature,
      maxTokens: ctx.config.llm.maxTokens,
    })
  } catch (error) {
    degradeReason = toUpstreamError(error).kind
  }

  const response: ChatResponse = validateChatOutput(rawText, {
    scene: request.scene,
    input: request.input,
    emotionHint: request.emotion_hint,
  })

  ctx.logger.info('chat', {
    requestId: requestId.slice(0, 8),
    emotion: response.emotion,
    confidence: response.confidence,
    severity: response.severity,
    degraded: response.meta.degraded || degradeReason !== null,
    repaired: response.meta.repaired,
    ...(degradeReason ? { reason: degradeReason } : {}),
    ms: Math.round(performance.now() - started),
  })
  return c.json(response, 200)
}
