/** 设置 Schema 统一来自 @gulu/shared（跨 IPC / 存储 / 测试的单一来源） */
export {
  HHMMSchema,
  PET_SIZE_VALUES,
  PROACTIVE_RHYTHM_CODES,
  PetSizeSchema,
  ProactiveRhythmSchema,
  SPEECH_RATE_CODES,
  SPEECH_RATE_MULTIPLIER,
  SettingsPatchSchema,
  SettingsSchema,
  SpeechRateSchema,
  VOICE_PRESET_CODES,
  VoicePresetSchema,
} from '@gulu/shared'
export type { Settings, SettingsPatch } from '@gulu/shared'
