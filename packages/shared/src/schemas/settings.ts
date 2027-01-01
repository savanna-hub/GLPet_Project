import { z } from 'zod'
import { NICKNAME_MAX_CHARS, PET_SIZES, WEATHER_CITY_MAX_CHARS } from '../constants'

/**
 * 设置项 Schema（PRD F11 / 实现方案 §6.2）。
 * 默认值定义在 packages/core/src/settings/defaults.ts（与 PRD F11 逐项一致）。
 * 字段使用英文 code；中文展示映射在 packages/content/rules/enums.zh-CN.json。
 */

export const SPEECH_RATE_CODES = ['slow', 'normal', 'fast'] as const
/** 语速三档对应倍率（PRD F11：慢 0.9× / 标准 1.0× / 快 1.1×） */
export const SPEECH_RATE_MULTIPLIER = { slow: 0.9, normal: 1.0, fast: 1.1 } as const
export const PROACTIVE_RHYTHM_CODES = ['low', 'standard', 'high'] as const
/** 音色预设：默认「温柔软糯」（服务端实际音色见 TTS_VOICE / S3 定稿 gulu10） */
export const VOICE_PRESET_CODES = ['gentle-soft'] as const

export const SpeechRateSchema = z.enum(SPEECH_RATE_CODES)
export const ProactiveRhythmSchema = z.enum(PROACTIVE_RHYTHM_CODES)
export const VoicePresetSchema = z.enum(VOICE_PRESET_CODES)
export const PetSizeSchema = z.union([z.literal(100), z.literal(140), z.literal(180)])

/** HH:mm（00:00–23:59） */
export const HHMMSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm')

export const SettingsSchema = z.object({
  // ---- 偏好 ----
  nickname: z.string().max(NICKNAME_MAX_CHARS),
  /** 空字符串 = 自动（IP 定位）；用户手填优先 */
  city: z.string().max(WEATHER_CITY_MAX_CHARS),
  petSize: PetSizeSchema,
  alwaysOnTop: z.boolean(),
  autoLaunch: z.boolean(),
  reducedMotion: z.boolean(),
  autoNightView: z.boolean(),
  // ---- 声音 ----
  voiceEnabled: z.boolean(),
  volume: z.number().int().min(0).max(100),
  speechRate: SpeechRateSchema,
  voicePreset: VoicePresetSchema,
  sfxEnabled: z.boolean(),
  sfxVolume: z.number().int().min(0).max(100),
  watchVoice: z.boolean(),
  readTypedText: z.boolean(),
  // ---- 陪伴与主动 ----
  proactiveRhythm: ProactiveRhythmSchema,
  briefingEnabled: z.boolean(),
  followUpEnabled: z.boolean(),
  dndStart: HHMMSchema,
  dndEnd: HHMMSchema,
  bedtimeEnabled: z.boolean(),
  bedtimeTime: HHMMSchema,
  lateNightReminderEnabled: z.boolean(),
  sedentaryEnabled: z.boolean(),
  // ---- 记忆与隐私 ----
  allowMemory: z.boolean(),
  rawTextOptional: z.boolean(),
  allowSense: z.boolean(),
})

export type Settings = z.infer<typeof SettingsSchema>

/** settings/update 的深部分更新（所有字段可选） */
export const SettingsPatchSchema = z.object({
  nickname: z.string().max(NICKNAME_MAX_CHARS).optional(),
  city: z.string().max(WEATHER_CITY_MAX_CHARS).optional(),
  petSize: PetSizeSchema.optional(),
  alwaysOnTop: z.boolean().optional(),
  autoLaunch: z.boolean().optional(),
  reducedMotion: z.boolean().optional(),
  autoNightView: z.boolean().optional(),
  voiceEnabled: z.boolean().optional(),
  volume: z.number().int().min(0).max(100).optional(),
  speechRate: SpeechRateSchema.optional(),
  voicePreset: VoicePresetSchema.optional(),
  sfxEnabled: z.boolean().optional(),
  sfxVolume: z.number().int().min(0).max(100).optional(),
  watchVoice: z.boolean().optional(),
  readTypedText: z.boolean().optional(),
  proactiveRhythm: ProactiveRhythmSchema.optional(),
  briefingEnabled: z.boolean().optional(),
  followUpEnabled: z.boolean().optional(),
  dndStart: HHMMSchema.optional(),
  dndEnd: HHMMSchema.optional(),
  bedtimeEnabled: z.boolean().optional(),
  bedtimeTime: HHMMSchema.optional(),
  lateNightReminderEnabled: z.boolean().optional(),
  sedentaryEnabled: z.boolean().optional(),
  allowMemory: z.boolean().optional(),
  rawTextOptional: z.boolean().optional(),
  allowSense: z.boolean().optional(),
})

export type SettingsPatch = z.infer<typeof SettingsPatchSchema>

/** 三档尺寸取值校验（与 shared constants 的 PET_SIZES 对齐） */
export const PET_SIZE_VALUES = PET_SIZES
