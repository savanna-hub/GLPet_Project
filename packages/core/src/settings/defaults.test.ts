import { describe, expect, it } from 'vitest'
import {
  BEDTIME_DEFAULT_TIME,
  DND_DEFAULT_END,
  DND_DEFAULT_START,
  SettingsSchema,
} from '@gulu/shared'
import {
  applySettingsPatch,
  createDefaultSettings,
  DEFAULT_SETTINGS,
  parseStoredSettings,
} from './defaults'
import { resolveFeatureFlags } from '../config/flags'

describe('设置默认值（PRD F11 逐项一致）', () => {
  it('偏好 / 声音 / 陪伴与主动 / 记忆与隐私 全部默认值', () => {
    const d = createDefaultSettings()
    expect(d).toMatchObject({
      nickname: '',
      city: '',
      petSize: 140,
      alwaysOnTop: true,
      autoLaunch: true,
      reducedMotion: false,
      autoNightView: true,
      voiceEnabled: true,
      volume: 80,
      speechRate: 'slow',
      voicePreset: 'gentle-soft',
      sfxEnabled: true,
      sfxVolume: 60,
      watchVoice: false,
      readTypedText: true,
      proactiveRhythm: 'standard',
      briefingEnabled: true,
      followUpEnabled: true,
      dndStart: '23:30',
      dndEnd: '08:00',
      bedtimeEnabled: true,
      bedtimeTime: '23:30',
      lateNightReminderEnabled: true,
      sedentaryEnabled: true,
      allowMemory: true,
      rawTextOptional: false,
      allowSense: true,
    })
    expect(d).toEqual(DEFAULT_SETTINGS)
    expect(SettingsSchema.safeParse(d).success).toBe(true)
    expect(DND_DEFAULT_START).toBe('23:30')
    expect(DND_DEFAULT_END).toBe('08:00')
    expect(BEDTIME_DEFAULT_TIME).toBe('23:30')
  })

  it('createDefaultSettings 返回副本，不污染常量', () => {
    const a = createDefaultSettings()
    a.nickname = '小明'
    expect(DEFAULT_SETTINGS.nickname).toBe('')
    expect(createDefaultSettings().nickname).toBe('')
  })
})

describe('设置补丁校验与合并', () => {
  it('合法补丁合并', () => {
    const next = applySettingsPatch(createDefaultSettings(), { nickname: '小明', petSize: 180 })
    expect(next?.nickname).toBe('小明')
    expect(next?.petSize).toBe(180)
    expect(next?.volume).toBe(80)
  })

  it('非法值整包拒绝（返回 null）', () => {
    const current = createDefaultSettings()
    expect(applySettingsPatch(current, { volume: 101 })).toBeNull()
    expect(applySettingsPatch(current, { petSize: 120 as 140 })).toBeNull()
    expect(applySettingsPatch(current, { dndStart: '25:00' })).toBeNull()
    expect(applySettingsPatch(current, { nickname: '一二三四五六七八九' })).toBeNull()
  })

  it('parseStoredSettings 缺失/非法字段回退默认值', () => {
    expect(parseStoredSettings(null)).toEqual(createDefaultSettings())
    const parsed = parseStoredSettings({ nickname: '豆豆', volume: 'bad', petSize: 100 })
    expect(parsed.nickname).toBe('豆豆')
    expect(parsed.volume).toBe(80)
    expect(parsed.petSize).toBe(100)
  })
})

describe('Feature Flags（构建期强制关闭 > 用户设置 > 默认值）', () => {
  it('默认值与设置覆盖', () => {
    expect(resolveFeatureFlags()).toMatchObject({ watch: true, sense: true, sedentary: false })
    expect(
      resolveFeatureFlags({ settings: { allowSense: false, sedentaryEnabled: true } }).sense,
    ).toBe(false)
    expect(
      resolveFeatureFlags({ settings: { allowSense: true, sedentaryEnabled: true } }).sedentary,
    ).toBe(false)
  })

  it('构建期强制关闭优先级最高', () => {
    expect(resolveFeatureFlags({ build: { watch: false } }).watch).toBe(false)
    expect(
      resolveFeatureFlags({
        build: { watch: false },
        settings: { allowSense: true, sedentaryEnabled: true },
      }).watch,
    ).toBe(false)
    expect(resolveFeatureFlags({ build: { rectFallback: true } }).rectFallback).toBe(true)
  })
})
