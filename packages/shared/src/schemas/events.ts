import { z } from 'zod'

/**
 * 本地埋点事件名与结构（PRD §8.2 / 实现方案 §3.10）。
 * 埋点名与 PRD §8.2 完全一致；props 只允许原始类型（白名单字段），不得写入原文。
 */
export const TELEMETRY_EVENT_NAMES = [
  'app_launch',
  'daily_first_active',
  'onboarding_step',
  'pet_touch',
  'listen_start',
  'listen_end',
  'asr_result',
  'chat_response',
  'tts_result',
  'user_correct',
  'invite_shown',
  'invite_accepted',
  'breath_session',
  'proactive_sent',
  'proactive_ignored',
  'proactive_responded',
  'followup_sent',
  'followup_replied',
  'bedtime_shown',
  'bedtime_action',
  'watch_session',
  'memory_write',
  'memory_delete',
  'crisis_triggered',
  'degrade_event',
] as const
export const TelemetryEventNameSchema = z.enum(TELEMETRY_EVENT_NAMES)
export type TelemetryEventName = z.infer<typeof TelemetryEventNameSchema>

export const TelemetryPropValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()])
export type TelemetryPropValue = z.infer<typeof TelemetryPropValueSchema>

export const TelemetryEventSchema = z.object({
  event: TelemetryEventNameSchema,
  /** epoch ms */
  ts: z.number().int().nonnegative(),
  props: z.record(z.string(), TelemetryPropValueSchema),
})
export type TelemetryEvent = z.infer<typeof TelemetryEventSchema>

/** 事件文件按月分文件：events/events-YYYY-MM.jsonl（实现方案 §3.10） */
export function eventsFileNameFor(ts: number): string {
  const d = new Date(ts)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  return `events-${year}-${month}.jsonl`
}
