import { z } from 'zod'
import { STORAGE_SCHEMA_VERSION } from '../constants'
import { SettingsSchema } from './settings'

/**
 * 本地存储顶层 Schema（实现方案 §3.10 / PRD §7.2）。
 * W1 先落 settings / runtime-state / window-state；其余数据模型（facts / mood_events /
 * relationship / conversation / proactive_log / shown_videos / corrections）在 W2 实现记忆与
 * 存储时补齐。
 */

export const SchemaVersionSchema = z.literal(STORAGE_SCHEMA_VERSION)
export type SchemaVersion = z.infer<typeof SchemaVersionSchema>

/** settings.json：全部设置项 + 顶层 schemaVersion（实现方案 §3.10） */
export const StoredSettingsSchema = SettingsSchema.extend({
  schemaVersion: SchemaVersionSchema,
})
export type StoredSettings = z.infer<typeof StoredSettingsSchema>

/** 贪睡 / 睡前仪式夜间状态（挂在 nightKey 上，实现方案 §3.5） */
export const BedtimeStateSchema = z.object({
  nightKey: z.string(),
  firstSentAt: z.number().nullable(),
  snoozedAt: z.number().nullable(),
  secondSentAt: z.number().nullable(),
  closed: z.enum(['slept', 'snoozed_done', 'mask_closed']).nullable(),
})
export type BedtimeState = z.infer<typeof BedtimeStateSchema>

export const LateNightStateSchema = z.object({
  nightKey: z.string(),
  count: z.number().int().nonnegative(),
  lastAt: z.number().nullable(),
})
export type LateNightState = z.infer<typeof LateNightStateSchema>

/** runtime-state.json（实现方案 §3.10 字段 + W1 补充字段见实现方案变更记录） */
export const RuntimeStateSchema = z.object({
  schemaVersion: SchemaVersionSchema,
  lastFirstActiveDate: z.string().nullable(),
  dailyCounters: z.object({
    date: z.string().nullable(),
    optionalSent: z.number().int().nonnegative(),
  }),
  lastOptionalAt: z.number().nullable(),
  rhythmDowngrade: z.number().int().min(0).max(2),
  quietUntil: z.number().nullable(),
  bedtime: BedtimeStateSchema.nullable(),
  followUpDelayUntil: z.number().nullable(),
  lateNight: LateNightStateSchema.nullable(),
  onboardingDone: z.boolean(),
  promptVersion: z.string(),
  // ---- W1 补充字段（实现方案 §3.10 变更记录 v0.1.8）----
  /** 引导完成后的「按住我，说句话试试」提示是否已展示过（仅一次，PRD F12） */
  firstTalkHintShown: z.boolean(),
  /** 最近一次启动的本地自然日 YYYY-MM-DD（app_launch.firstToday 判定用） */
  lastLaunchDate: z.string().nullable(),
})
export type RuntimeState = z.infer<typeof RuntimeStateSchema>

/** 窗口位置 data/window-state.json（实现方案 §3.2：坐标 DIP，{ displayId, x, y }） */
export const WindowStateSchema = z.object({
  schemaVersion: SchemaVersionSchema,
  displayId: z.number(),
  x: z.number(),
  y: z.number(),
})
export type WindowState = z.infer<typeof WindowStateSchema>

/** W1 默认 runtime-state（首次启动；onboardingDone=false 进入 F12 引导） */
export function createDefaultRuntimeState(promptVersion: string): RuntimeState {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    lastFirstActiveDate: null,
    dailyCounters: { date: null, optionalSent: 0 },
    lastOptionalAt: null,
    rhythmDowngrade: 0,
    quietUntil: null,
    bedtime: null,
    followUpDelayUntil: null,
    lateNight: null,
    onboardingDone: false,
    promptVersion,
    firstTalkHintShown: false,
    lastLaunchDate: null,
  }
}
