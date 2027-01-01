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

/** /api/weather（实现方案 §4.2）：任何失败返回 200 + { weather: null } */
export const WeatherDataSchema = z.object({
  city: z.string(),
  temp_c: z.number(),
  desc: z.string(),
})
export type WeatherData = z.infer<typeof WeatherDataSchema>

export const WeatherResponseSchema = z.object({
  weather: WeatherDataSchema.nullable(),
  fetched_at: z.string(),
})
export type WeatherResponse = z.infer<typeof WeatherResponseSchema>

/** /api/briefing（实现方案 §4.2）：B 站热门候选池（已过滤）；失败返回 200 + videos: [] */
export const BriefingVideoSchema = z.object({
  bvid: z.string(),
  title: z.string(),
  owner: z.string(),
  tname: z.string(),
  tag: z.string(),
})
export type BriefingVideo = z.infer<typeof BriefingVideoSchema>

export const BriefingResponseSchema = z.object({
  videos: z.array(BriefingVideoSchema),
  fetched_at: z.string(),
})
export type BriefingResponse = z.infer<typeof BriefingResponseSchema>
