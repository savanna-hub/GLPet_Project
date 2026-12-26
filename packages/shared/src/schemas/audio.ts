import { z } from 'zod'

/**
 * 声学四元组契约（实现方案 §3.6 / §3.12；S2 预研落地，W2 并入 ChatRequest）。
 * 统一英文枚举 code，中文展示映射将放在 packages/content/rules/enums.zh-CN.json。
 */
export const ACOUSTIC_RATE_CODES = ['slow', 'normal', 'fast'] as const
export const ACOUSTIC_VOLUME_CODES = ['low', 'normal', 'high'] as const
export const ACOUSTIC_PITCH_VARIANCE_CODES = ['low', 'normal', 'high'] as const
export const ACOUSTIC_PAUSE_CODES = ['short', 'normal', 'long'] as const

export const AcousticRateSchema = z.enum(ACOUSTIC_RATE_CODES)
export const AcousticVolumeSchema = z.enum(ACOUSTIC_VOLUME_CODES)
export const AcousticPitchVarianceSchema = z.enum(ACOUSTIC_PITCH_VARIANCE_CODES)
export const AcousticPauseSchema = z.enum(ACOUSTIC_PAUSE_CODES)

export const AcousticFeaturesSchema = z.object({
  rate: AcousticRateSchema,
  volume: AcousticVolumeSchema,
  pitch_variance: AcousticPitchVarianceSchema,
  pause: AcousticPauseSchema,
})

export type AcousticRate = z.infer<typeof AcousticRateSchema>
export type AcousticVolume = z.infer<typeof AcousticVolumeSchema>
export type AcousticPitchVariance = z.infer<typeof AcousticPitchVarianceSchema>
export type AcousticPause = z.infer<typeof AcousticPauseSchema>
export type AcousticFeatures = z.infer<typeof AcousticFeaturesSchema>
