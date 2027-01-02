import fallbacksRaw from '@gulu/content/lines/fallbacks.zh-CN.json'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import highFrequencyRaw from '@gulu/content/lines/high-frequency.json'
import bilibiliFilterRaw from '@gulu/content/rules/bilibili-filter.json'
import {
  BilibiliFilterFileSchema,
  FallbacksFileSchema,
  HighFrequencyFileSchema,
  PetLinesFileSchema,
} from '@gulu/shared'

/**
 * 服务端读取内容包（纯数据；apps/server 只依赖 @gulu/shared 与 @gulu/content）。
 * JSON 经 Zod 校验后加载，避免内容被手改坏时静默出错。
 */
export const fallbacks = FallbacksFileSchema.parse(fallbacksRaw)
export const petLines = PetLinesFileSchema.parse(petLinesRaw)
export const highFrequency = HighFrequencyFileSchema.parse(highFrequencyRaw)
export const bilibiliFilter = BilibiliFilterFileSchema.parse(bilibiliFilterRaw)
