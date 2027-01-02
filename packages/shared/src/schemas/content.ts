import { z } from 'zod'
import {
  ACTION_CODES,
  ActionCodeSchema,
  PET_EXPRESSION_CODES,
  PetExpressionSchema,
  SFX_NAMES,
  SfxNameSchema,
  FallbackCategorySchema,
} from './chat'

/**
 * 内容包（packages/content）JSON 结构 Schema（实现方案 §3.12）。
 * 服务端、客户端与 scripts/check-content.ts 共用；语义校验（字数 / 禁忌词 / 覆盖率）在
 * scripts/lib/content-checker.ts。
 */

const VersionSchema = z.string().min(1)

// ---- lines/fallbacks.zh-CN.json ----

export const FallbackEntrySchema = z.object({
  id: z.string().min(1),
  bubbles: z.array(z.string().min(1)).min(1).max(2),
  action: ActionCodeSchema,
})
export type FallbackEntry = z.infer<typeof FallbackEntrySchema>

export const FallbacksFileSchema = z.object({
  version: VersionSchema,
  locale: z.string().min(1),
  items: z.record(FallbackCategorySchema, z.array(FallbackEntrySchema).min(1)),
})
export type FallbacksFile = z.infer<typeof FallbacksFileSchema>

// ---- lines/greetings.zh-CN.json ----

export const GreetingSegmentSchema = z.object({
  id: z.string().min(1),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(0).max(23),
  greeting: z.string().min(1),
})
export type GreetingSegment = z.infer<typeof GreetingSegmentSchema>

export const GreetingsFileSchema = z.object({
  version: VersionSchema,
  locale: z.string().min(1),
  segments: z.array(GreetingSegmentSchema).min(1),
  blessings: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })).min(1),
  briefing: z.object({
    weather: z.record(z.string(), z.string().min(1)),
    weatherFallback: z.string().min(1),
    shareTemplates: z.array(z.string().min(1)).min(1),
    yesterdayFactTemplate: z.string().min(1),
    buttons: z.object({ watch: z.string().min(1), later: z.string().min(1) }),
  }),
})
export type GreetingsFile = z.infer<typeof GreetingsFileSchema>

// ---- lines/pet-lines.zh-CN.json ----

const MenuItemsTextSchema = z.object({
  talk: z.string().min(1),
  listen: z.string().min(1),
  breathe: z.string().min(1),
  watch: z.string().min(1),
  'quiet-1h': z.string().min(1),
  settings: z.string().min(1),
  hide: z.string().min(1),
  quit: z.string().min(1),
})

const TrayItemsTextSchema = z.object({
  show: z.string().min(1),
  hide: z.string().min(1),
  settings: z.string().min(1),
  companion: z.string().min(1),
  quit: z.string().min(1),
})

export const IdleActionSchema = z.object({
  id: z.string().min(1),
  expression: PetExpressionSchema,
  motion: z.string().min(1),
  weight: z.number().positive(),
})
export type IdleAction = z.infer<typeof IdleActionSchema>

export const OnboardingStepTextSchema = z.object({
  step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  bubbles: z.array(z.string().min(1)).min(1).max(2),
  ackLabel: z.string().min(1).max(12).optional(),
})
export type OnboardingStepText = z.infer<typeof OnboardingStepTextSchema>

export const PetLinesFileSchema = z.object({
  version: VersionSchema,
  locale: z.string().min(1),
  petting: z.object({
    lines: z.array(z.string().min(1)).min(1),
  }),
  /** 邀请按钮缺省文案（实现方案 §3.12：label ≤8 字、decline ≤6 字） */
  inviteDefaults: z.object({
    defaultLabel: z.string().min(1).max(8),
    defaultDecline: z.string().min(1).max(6),
  }),
  idleActions: z.array(IdleActionSchema).min(1),
  quickMenu: z.object({ title: z.string().min(1), items: MenuItemsTextSchema }),
  trayMenu: TrayItemsTextSchema,
  input: z.object({
    placeholder: z.string().min(1),
    send: z.string().min(1),
    close: z.string().min(1),
  }),
  listening: z.object({
    title: z.string().min(1),
    send: z.string().min(1),
    cancel: z.string().min(1),
  }),
  onboarding: z.object({
    steps: z.array(OnboardingStepTextSchema).min(3),
    disclaimer: z.string().min(1),
    skip: z.string().min(1),
    optional: z.object({
      title: z.string().min(1),
      nicknameLabel: z.string().min(1),
      nicknamePlaceholder: z.string().min(1),
      cityLabel: z.string().min(1),
      cityPlaceholder: z.string().min(1),
      save: z.string().min(1),
      skipLabel: z.string().min(1),
    }),
    firstTalkHint: z.string().min(1),
  }),
  signBoard: z.object({
    lateNightText: z.string().min(1),
    ackLine: z.string().min(1),
  }),
  toast: z.object({
    comingSoon: z.string().min(1),
    settingsComingSoon: z.string().min(1),
    micDenied: z.string().min(1),
    micBusy: z.string().min(1),
    micNoDevice: z.string().min(1),
    quiet1h: z.string().min(1),
    genericError: z.string().min(1),
  }),
  reply: z.object({
    tooShort: z.string().min(1),
    lowConfidence: z.string().min(1),
    thinkingHum: z.string().min(1),
  }),
  companion: z.object({
    metDays: z.string().min(1),
    summary: z.string().min(1),
  }),
  breathing: z.object({
    title: z.string().min(1),
    inhale: z.string().min(1),
    exhale: z.string().min(1),
    roundTemplate: z.string().min(1),
    endButton: z.string().min(1),
    mute: z.string().min(1),
    unmute: z.string().min(1),
    finishedLine: z.string().min(1),
  }),
  bedtime: z.object({
    title: z.string().min(1),
    body: z.string().min(1),
    sleepButton: z.string().min(1),
    snoozeButton: z.string().min(1),
  }),
  watch: z.object({ exitButton: z.string().min(1) }),
  crisis: z.object({
    title: z.string().min(1),
    lines: z.array(z.string().min(1)).min(1),
    closeLabel: z.string().min(1),
  }),
})
export type PetLinesFile = z.infer<typeof PetLinesFileSchema>

// ---- lines/high-frequency.json ----

export const HighFrequencyItemSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  rate: z.enum(['slow', 'normal', 'fast']).optional(),
})
export const HighFrequencyFileSchema = z.object({
  version: VersionSchema,
  items: z.array(HighFrequencyItemSchema).min(1),
})
export type HighFrequencyFile = z.infer<typeof HighFrequencyFileSchema>
export type HighFrequencyItem = z.infer<typeof HighFrequencyItemSchema>

// ---- rules/banned-phrases.json ----

export const PhrasePatternSchema = z.object({
  type: z.enum(['keyword', 'regex']),
  value: z.string().min(1),
})
export type PhrasePattern = z.infer<typeof PhrasePatternSchema>

export const BannedPhrasesFileSchema = z.object({
  version: VersionSchema,
  categories: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        patterns: z.array(PhrasePatternSchema).min(1),
      }),
    )
    .min(1),
})
export type BannedPhrasesFile = z.infer<typeof BannedPhrasesFileSchema>

// ---- rules/crisis-keywords.json ----

export const CrisisKeywordCategorySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  patterns: z.array(PhrasePatternSchema).min(1),
  allowlist: z.array(z.string().min(1)).default([]),
})
export const CrisisKeywordsFileSchema = z.object({
  version: VersionSchema,
  locale: z.string().min(1),
  items: z.array(CrisisKeywordCategorySchema).min(1),
})
export type CrisisKeywordsFile = z.infer<typeof CrisisKeywordsFileSchema>

// ---- rules/hotlines.json ----

export const HotlineEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  number: z.string().min(1),
  tel: z.string().min(1),
  serviceHours: z.string().min(1),
  region: z.string().min(1),
  website: z.string().nullable(),
  source: z.string().min(1),
  verifiedAt: z.string().nullable(),
  note: z.string().optional(),
})
export const HotlinesFileSchema = z.object({
  version: VersionSchema,
  verified: z.boolean(),
  items: z.array(HotlineEntrySchema).min(1),
})
export type HotlinesFile = z.infer<typeof HotlinesFileSchema>
export type HotlineEntry = z.infer<typeof HotlineEntrySchema>

// ---- rules/actions.json ----

export const ActionMappingSchema = z.object({
  code: ActionCodeSchema,
  expression: PetExpressionSchema,
  motion: z.string().min(1),
  sfx: SfxNameSchema.nullable(),
  label: z.string().min(1),
})
export const ActionsFileSchema = z.object({
  version: VersionSchema,
  expressions: z.array(PetExpressionSchema),
  actions: z.array(ActionMappingSchema).min(1),
})
export type ActionsFile = z.infer<typeof ActionsFileSchema>
export type ActionMapping = z.infer<typeof ActionMappingSchema>

/** check-content 用于交叉校验的枚举清单（value 为 code 数组） */
export const CONTENT_ENUM_SOURCES = {
  emotion: ['calm', 'happy', 'tired', 'low', 'anxious', 'irritable', 'unknown'],
  confidence: ['high', 'medium', 'low'],
  action: [...ACTION_CODES],
  invite_type: ['breathing', 'talk_more'],
  memory_write_type: ['mood_event', 'fact'],
  severity: ['normal', 'concern', 'crisis'],
  scene: ['emotion_reply', 'guide', 'briefing'],
  mood_source: ['voice', 'text'],
  crisis_source: ['local_keyword', 'server_keyword', 'model'],
  follow_up_result: ['better', 'still_low', 'ignored', 'timeout'],
  foreground_category: ['video', 'work', 'meeting', 'game', 'other', 'unknown'],
  fallback_category: [
    'tired',
    'low',
    'anxious',
    'irritable',
    'happy',
    'calm',
    'offline',
    'unheard',
  ],
  expression: [...PET_EXPRESSION_CODES],
  fact_category: ['nickname', 'preference', 'person', 'event', 'taboo'],
  acoustic_rate: ['slow', 'normal', 'fast'],
  acoustic_volume: ['low', 'normal', 'high'],
  acoustic_pitch_variance: ['low', 'normal', 'high'],
  acoustic_pause: ['short', 'normal', 'long'],
  speech_rate: ['slow', 'normal', 'fast'],
  proactive_rhythm: ['low', 'standard', 'high'],
  voice_preset: ['gentle-soft'],
  pet_size: ['100', '140', '180'],
} as const

export const SfxListSchema = z.array(SfxNameSchema)

// ---- rules/enums.zh-CN.json ----

export const EnumsFileSchema = z.object({
  version: VersionSchema,
  enums: z.record(z.string(), z.record(z.string(), z.string().min(1))),
})
export type EnumsFile = z.infer<typeof EnumsFileSchema>

// ---- rules/proactive-rules.json ----

export const ProactiveRulesFileSchema = z.object({
  version: VersionSchema,
  rhythm: z.object({
    low: z.object({ dailyOptionalMax: z.number().int(), minIntervalMin: z.number() }),
    standard: z.object({ dailyOptionalMax: z.number().int(), minIntervalMin: z.number() }),
    high: z.object({ dailyOptionalMax: z.number().int(), minIntervalMin: z.number() }),
  }),
  briefing: z.object({ dailyMax: z.number().int(), fixed: z.boolean() }),
  followUp: z.object({
    delayHours: z.number(),
    earliestLocalHour: z.number().int(),
    latestLocalHour: z.number().int(),
    expireHours: z.number(),
    maxPerEvent: z.number().int(),
    countsTowardQuota: z.boolean(),
    delayAfterBriefingMin: z.number(),
  }),
  lateNight: z.object({
    startHour: z.number().int(),
    endHour: z.number().int(),
    continuousVideoMin: z.number(),
    toleranceSwitchMin: z.number(),
    maxPerNight: z.number().int(),
    minIntervalMin: z.number(),
    countsTowardQuota: z.boolean(),
  }),
  bedtime: z.object({
    defaultTime: z.string(),
    snoozeMin: z.number(),
    snoozeMax: z.number().int(),
    catchUpWindowMin: z.number(),
    countsTowardQuota: z.boolean(),
  }),
  sedentary: z.object({
    enabled: z.boolean(),
    continuousWorkMin: z.number(),
    dailyMax: z.number().int(),
    minIntervalMin: z.number(),
    countsTowardQuota: z.boolean(),
  }),
  dnd: z.object({ start: z.string(), end: z.string() }),
  quietHours: z.number(),
  ignoreDowngradeAfter: z.number().int(),
  userActiveIdleMaxSec: z.number().int(),
})
export type ProactiveRulesFile = z.infer<typeof ProactiveRulesFileSchema>

// ---- rules/foreground-rules.json ----

export const ForegroundRulesFileSchema = z.object({
  version: VersionSchema,
  categories: z.array(z.string().min(1)).min(1),
  browserProcesses: z.array(z.string().min(1)),
  rules: z
    .array(
      z.object({
        category: z.string().min(1),
        processes: z.array(z.string().min(1)),
        titleKeywords: z.array(z.string().min(1)),
      }),
    )
    .min(1),
  idleMaxSeconds: z.number().int().positive(),
})
export type ForegroundRulesFile = z.infer<typeof ForegroundRulesFileSchema>

// ---- rules/bilibili-filter.json ----

export const BilibiliFilterFileSchema = z.object({
  version: VersionSchema,
  allowedCategories: z.array(z.string().min(1)).min(1),
  allowKeywords: z.array(z.string().min(1)),
  blockKeywords: z.array(z.string().min(1)),
  maxShownDays: z.number().int().positive(),
  popularTtlSeconds: z.number().int().positive(),
})
export type BilibiliFilterFile = z.infer<typeof BilibiliFilterFileSchema>

/** fallbacks 8 类在 shared 中的列表（checker 用） */
export const FALLBACK_CATEGORY_LIST = FallbackCategorySchema.options

// 保留 SFX_NAMES 引用，避免未使用告警（供 check-content 使用）
export { SFX_NAMES }
