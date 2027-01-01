import fallbacksRaw from '@gulu/content/lines/fallbacks.zh-CN.json'
import greetingsRaw from '@gulu/content/lines/greetings.zh-CN.json'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import highFrequencyRaw from '@gulu/content/lines/high-frequency.json'
import actionsRaw from '@gulu/content/rules/actions.json'
import bannedPhrasesRaw from '@gulu/content/rules/banned-phrases.json'
import crisisKeywordsRaw from '@gulu/content/rules/crisis-keywords.json'
import hotlinesRaw from '@gulu/content/rules/hotlines.json'
import enumsRaw from '@gulu/content/rules/enums.zh-CN.json'
import proactiveRulesRaw from '@gulu/content/rules/proactive-rules.json'
import foregroundRulesRaw from '@gulu/content/rules/foreground-rules.json'
import bilibiliFilterRaw from '@gulu/content/rules/bilibili-filter.json'
import {
  ActionsFileSchema,
  BannedPhrasesFileSchema,
  BilibiliFilterFileSchema,
  CrisisKeywordsFileSchema,
  EnumsFileSchema,
  FallbacksFileSchema,
  ForegroundRulesFileSchema,
  GreetingsFileSchema,
  HighFrequencyFileSchema,
  HotlinesFileSchema,
  PetLinesFileSchema,
  ProactiveRulesFileSchema,
} from '@gulu/shared'

/**
 * 内容包运行时视图（packages/content 的 JSON 经 Zod 校验后加载）。
 * 跨边界数据一律经 Zod 校验（实现方案 §3.1）；内容不合法会在启动 / 测试时直接暴露。
 */
export const contentBundle = {
  fallbacks: FallbacksFileSchema.parse(fallbacksRaw),
  greetings: GreetingsFileSchema.parse(greetingsRaw),
  petLines: PetLinesFileSchema.parse(petLinesRaw),
  highFrequency: HighFrequencyFileSchema.parse(highFrequencyRaw),
  actions: ActionsFileSchema.parse(actionsRaw),
  bannedPhrases: BannedPhrasesFileSchema.parse(bannedPhrasesRaw),
  crisisKeywords: CrisisKeywordsFileSchema.parse(crisisKeywordsRaw),
  hotlines: HotlinesFileSchema.parse(hotlinesRaw),
  enums: EnumsFileSchema.parse(enumsRaw),
  proactiveRules: ProactiveRulesFileSchema.parse(proactiveRulesRaw),
  foregroundRules: ForegroundRulesFileSchema.parse(foregroundRulesRaw),
  bilibiliFilter: BilibiliFilterFileSchema.parse(bilibiliFilterRaw),
} as const

export type ContentBundle = typeof contentBundle
