import {
  BEDTIME_DEFAULT_TIME,
  DND_DEFAULT_END,
  DND_DEFAULT_START,
  PET_SIZE_DEFAULT,
  SettingsPatchSchema,
  SettingsSchema,
} from '@gulu/shared'
import type { Settings, SettingsPatch } from '@gulu/shared'

/**
 * 设置默认值 —— 与 PRD F11 逐项一致（实现方案 §6.2）。
 * 改默认值需同步 PRD / 实现方案并考虑 settings.json 迁移。
 *
 * | 偏好 | 称呼 空；城市 自动（空）；大小 中 140px；始终置顶 开；开机自启动 开；减弱动效 关；自动夜览 开 |
 * | 声音 | 语音回应 开；音量 80；语速 慢 0.9×；音色 温柔软糯；音效 开 / 60%；陪看时说话 关；打字也朗读 开 |
 * | 陪伴与主动 | 节奏 标准；开机小报 开；未闭环回访 开；勿扰 23:30–08:00；睡前 开 / 23:30；深夜刷视频 开；久坐 开（P1） |
 * | 记忆与隐私 | 允许记住我 开；raw_text_optional 关；允许感知软件 开 |
 */
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  // 偏好
  nickname: '',
  city: '',
  petSize: PET_SIZE_DEFAULT,
  alwaysOnTop: true,
  autoLaunch: true,
  reducedMotion: false,
  autoNightView: true,
  // 声音
  voiceEnabled: true,
  volume: 80,
  speechRate: 'slow',
  voicePreset: 'gentle-soft',
  sfxEnabled: true,
  sfxVolume: 60,
  watchVoice: false,
  readTypedText: true,
  // 陪伴与主动
  proactiveRhythm: 'standard',
  briefingEnabled: true,
  followUpEnabled: true,
  dndStart: DND_DEFAULT_START,
  dndEnd: DND_DEFAULT_END,
  bedtimeEnabled: true,
  bedtimeTime: BEDTIME_DEFAULT_TIME,
  lateNightReminderEnabled: true,
  sedentaryEnabled: true,
  // 记忆与隐私
  allowMemory: true,
  rawTextOptional: false,
  allowSense: true,
})

export function createDefaultSettings(): Settings {
  return { ...DEFAULT_SETTINGS }
}

/** 校验并合并一次设置补丁（未知字段与非法值一律拒绝：返回 null 由调用方决定忽略） */
export function applySettingsPatch(current: Settings, patch: SettingsPatch): Settings | null {
  const parsedPatch = SettingsPatchSchema.safeParse(patch)
  if (!parsedPatch.success) return null
  const merged: Record<string, unknown> = { ...current }
  for (const [key, value] of Object.entries(parsedPatch.data)) {
    if (value !== undefined) merged[key] = value
  }
  const parsed = SettingsSchema.safeParse(merged)
  return parsed.success ? parsed.data : null
}

/** 解析存储中的设置（缺失字段用默认值补齐；非法字段回退默认值） */
export function parseStoredSettings(raw: unknown): Settings {
  const defaults = createDefaultSettings()
  if (typeof raw !== 'object' || raw === null) return defaults
  const shape = SettingsSchema.shape
  const source = raw as Record<string, unknown>
  const candidate: Record<string, unknown> = { ...defaults }
  // 逐字段校验：单个字段非法只回退该字段默认值，不连带丢弃其他合法设置
  for (const key of Object.keys(defaults) as Array<keyof Settings>) {
    if (!(key in source)) continue
    const fieldSchema = shape[key]
    const parsed = fieldSchema.safeParse(source[key])
    if (parsed.success) candidate[key] = parsed.data
  }
  const parsed = SettingsSchema.safeParse(candidate)
  return parsed.success ? parsed.data : defaults
}
