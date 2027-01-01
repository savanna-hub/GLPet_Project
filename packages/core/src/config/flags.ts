import type { Settings } from '@gulu/shared'

/**
 * Feature Flags（实现方案 §3.13 / CLAUDE.md）。
 * 优先级：构建期强制关闭 > 用户设置 > 默认值。
 * - FF_WATCH / FF_SENSE：P0 功能，默认开；
 * - FF_SEDENTARY / FF_GLOBAL_HOTKEY：P1，尚未实现，默认关（设置中隐藏对应行）；
 * - FF_DEMO_MODE：Web 演示；FF_RECT_FALLBACK：透明窗降级（由构建期 / 环境变量设置）。
 */
export interface FeatureFlags {
  watch: boolean
  sense: boolean
  sedentary: boolean
  globalHotkey: boolean
  demoMode: boolean
  rectFallback: boolean
}

export type FeatureFlagKey = keyof FeatureFlags

export const DEFAULT_FEATURE_FLAGS: Readonly<FeatureFlags> = Object.freeze({
  watch: true,
  sense: true,
  sedentary: false,
  globalHotkey: false,
  demoMode: false,
  rectFallback: false,
})

export interface FeatureFlagInputs {
  /** 构建期 / 环境变量覆盖（false = 强制关闭） */
  build?: Partial<FeatureFlags>
  /** 用户设置（仅影响可配置项） */
  settings?: Pick<Settings, 'sedentaryEnabled' | 'allowSense'>
}

export function resolveFeatureFlags(inputs: FeatureFlagInputs = {}): FeatureFlags {
  const flags: FeatureFlags = { ...DEFAULT_FEATURE_FLAGS }

  // 1. 用户设置（只对可配置且已实现的功能生效）
  if (inputs.settings) {
    if (flags.sense) flags.sense = inputs.settings.allowSense
    if (flags.sedentary) flags.sedentary = inputs.settings.sedentaryEnabled
  }

  // 2. 构建期覆盖：false 为强制关闭（优先级最高）；true 只能打开已实现的功能开关
  //    （P1 未实现的 sedentary / globalHotkey 不可被构建期打开）
  const build = inputs.build ?? {}
  for (const key of Object.keys(flags) as FeatureFlagKey[]) {
    const override = build[key]
    if (override === false) flags[key] = false
    else if (override === true && key !== 'sedentary' && key !== 'globalHotkey') flags[key] = true
  }

  return flags
}
