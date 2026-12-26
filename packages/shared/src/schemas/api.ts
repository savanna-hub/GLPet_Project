import { z } from 'zod'

/**
 * 代理 API 契约（实现方案 §4.2）。
 * S2 预研先落 /api/asr 响应最小字段；W2 补充 chat / tts / weather / briefing。
 * 注意：qwen3-asr-flash 不返回置信度与词级时间戳，故 confidence / words 允许为 null
 *（W2 服务端适配层决定如何填充契约，见 docs/w1-技术预研-S2-录音与声学记录.md）。
 */
export const AsrWordSchema = z.object({
  text: z.string(),
  start_ms: z.number().nonnegative(),
  end_ms: z.number().nonnegative(),
})
export type AsrWord = z.infer<typeof AsrWordSchema>

export const AsrResponseSchema = z.object({
  text: z.string(),
  confidence: z.number().min(0).max(1).nullable(),
  words: z.array(AsrWordSchema).nullable().optional(),
  latency_ms: z.number().nonnegative(),
})
export type AsrResponse = z.infer<typeof AsrResponseSchema>
