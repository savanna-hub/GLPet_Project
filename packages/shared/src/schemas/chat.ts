import { z } from 'zod'

/**
 * 情绪 / 动作 / LLM 输出契约 —— 全端唯一口径（实现方案 §3.12 / PRD §7.4）。
 * 统一「英文枚举 code + 中文展示映射」：中文映射在
 * packages/content/rules/enums.zh-CN.json；本文件是 code 的唯一来源。
 */

export const EMOTION_CODES = [
  'calm',
  'happy',
  'tired',
  'low',
  'anxious',
  'irritable',
  'unknown',
] as const
export const CONFIDENCE_CODES = ['high', 'medium', 'low'] as const
export const ACTION_CODES = [
  'none',
  'wave',
  'jump_happy',
  'spin',
  'head_tilt',
  'approach_comfort',
  'ear_drop',
  'cling',
  'sit_close',
  'step_back',
  'offer_sign',
  'sleepy',
  'nod',
] as const
export const INVITE_TYPE_CODES = ['breathing', 'talk_more'] as const
export const MEMORY_WRITE_TYPE_CODES = ['mood_event', 'fact'] as const
export const SEVERITY_CODES = ['normal', 'concern', 'crisis'] as const
export const SCENE_CODES = ['emotion_reply', 'guide', 'briefing'] as const
export const MOOD_SOURCE_CODES = ['voice', 'text'] as const
export const CRISIS_SOURCE_CODES = ['local_keyword', 'server_keyword', 'model'] as const
export const FOLLOW_UP_RESULT_CODES = ['better', 'still_low', 'ignored', 'timeout'] as const
export const FOREGROUND_CATEGORY_CODES = [
  'video',
  'work',
  'meeting',
  'game',
  'other',
  'unknown',
] as const
/** 8 类兜底（疲惫 / 低落 / 焦虑 / 烦躁 / 开心 / 平静 / 离线 / 听不清，实现方案 §3.12） */
export const FALLBACK_CATEGORY_CODES = [
  'tired',
  'low',
  'anxious',
  'irritable',
  'happy',
  'calm',
  'offline',
  'unheard',
] as const
/** 咕噜 8 表情（PRD §4.4 组件规范） */
export const PET_EXPRESSION_CODES = [
  'idle',
  'happy',
  'comfort',
  'curious',
  'wronged',
  'sleepy',
  'sign',
  'sleeping',
] as const
/** 音效（PRD §4.5 声音设计） */
export const SFX_NAMES = ['boop', 'purr', 'bell', 'wood', 'yawn'] as const
/** 记忆事实分类（PRD §7.2 / 实现方案 §3.7） */
export const FACT_CATEGORY_CODES = ['nickname', 'preference', 'person', 'event', 'taboo'] as const

export const EmotionSchema = z.enum(EMOTION_CODES)
export const ConfidenceSchema = z.enum(CONFIDENCE_CODES)
export const ActionCodeSchema = z.enum(ACTION_CODES)
export const InviteTypeSchema = z.enum(INVITE_TYPE_CODES)
export const MemoryWriteTypeSchema = z.enum(MEMORY_WRITE_TYPE_CODES)
export const SeveritySchema = z.enum(SEVERITY_CODES)
export const SceneSchema = z.enum(SCENE_CODES)
export const MoodSourceSchema = z.enum(MOOD_SOURCE_CODES)
export const CrisisSourceSchema = z.enum(CRISIS_SOURCE_CODES)
export const FollowUpResultSchema = z.enum(FOLLOW_UP_RESULT_CODES)
export const ForegroundCategorySchema = z.enum(FOREGROUND_CATEGORY_CODES)
export const FallbackCategorySchema = z.enum(FALLBACK_CATEGORY_CODES)
export const PetExpressionSchema = z.enum(PET_EXPRESSION_CODES)
export const SfxNameSchema = z.enum(SFX_NAMES)
export const FactCategorySchema = z.enum(FACT_CATEGORY_CODES)

export type Emotion = z.infer<typeof EmotionSchema>
export type Confidence = z.infer<typeof ConfidenceSchema>
export type ActionCode = z.infer<typeof ActionCodeSchema>
export type InviteType = z.infer<typeof InviteTypeSchema>
export type MemoryWriteType = z.infer<typeof MemoryWriteTypeSchema>
export type Severity = z.infer<typeof SeveritySchema>
export type Scene = z.infer<typeof SceneSchema>
export type MoodSource = z.infer<typeof MoodSourceSchema>
export type CrisisSource = z.infer<typeof CrisisSourceSchema>
export type FollowUpResult = z.infer<typeof FollowUpResultSchema>
export type ForegroundCategory = z.infer<typeof ForegroundCategorySchema>
export type FallbackCategory = z.infer<typeof FallbackCategorySchema>
export type PetExpression = z.infer<typeof PetExpressionSchema>
export type SfxName = z.infer<typeof SfxNameSchema>
export type FactCategory = z.infer<typeof FactCategorySchema>

/** PRD §7.4 字段约束：label ≤8 字、decline ≤6 字 */
export const INVITE_LABEL_MAX_CHARS = 8
export const INVITE_DECLINE_MAX_CHARS = 6
/** PRD §7.4：memory_write.summary ≤30 字；情绪事件摘要 ≤30 字（实现方案 §3.7） */
export const MEMORY_SUMMARY_MAX_CHARS = 30

export const InviteSchema = z.object({
  type: InviteTypeSchema,
  label: z.string().min(1).max(INVITE_LABEL_MAX_CHARS),
  decline: z.string().min(1).max(INVITE_DECLINE_MAX_CHARS),
})
export type Invite = z.infer<typeof InviteSchema>

export const MemoryWriteSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('mood_event'),
    summary: z.string().min(1).max(MEMORY_SUMMARY_MAX_CHARS),
    intensity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    follow_up: z.boolean(),
  }),
  z.object({
    type: z.literal('fact'),
    summary: z.string().min(1).max(MEMORY_SUMMARY_MAX_CHARS),
    category: FactCategorySchema.optional(),
    importance: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  }),
])
export type MemoryWrite = z.infer<typeof MemoryWriteSchema>

export const ChatMetaSchema = z.object({
  degraded: z.boolean(),
  repaired: z.boolean(),
  /** 危机短路来源（仅 severity=crisis 且服务端/本地短路时出现） */
  source: CrisisSourceSchema.optional(),
})
export type ChatMeta = z.infer<typeof ChatMetaSchema>

/** 服务端 /api/chat 响应契约（实现方案 §3.12 / §4.2；PRD §7.4） */
export const ChatResponseSchema = z.object({
  emotion: EmotionSchema,
  confidence: ConfidenceSchema,
  /** 1–2 条；危机短路响应允许为空数组（客户端忽略 bubbles 走危机卡片） */
  bubbles: z.array(z.string().min(1)).max(2),
  action: ActionCodeSchema,
  invite: InviteSchema.nullable(),
  memory_write: MemoryWriteSchema.nullable(),
  severity: SeveritySchema,
  meta: ChatMetaSchema.default({ degraded: false, repaired: false }),
})
export type ChatResponse = z.infer<typeof ChatResponseSchema>

/** 危机短路响应（实现方案 §3.12；不调用模型） */
export function buildCrisisShortCircuit(source: 'server_keyword' | 'model'): ChatResponse {
  return {
    emotion: 'unknown',
    confidence: 'low',
    bubbles: [],
    action: 'none',
    invite: null,
    memory_write: null,
    severity: 'crisis',
    meta: { degraded: false, repaired: false, source },
  }
}

/** POST /api/chat 请求体（PRD §7.4 / 实现方案 §4.2） */
export const ChatRequestSchema = z.object({
  input: z.string().min(1),
  acoustic: z.object({
    rate: z.enum(['slow', 'normal', 'fast']),
    volume: z.enum(['low', 'normal', 'high']),
    pitch_variance: z.enum(['low', 'normal', 'high']),
    pause: z.enum(['short', 'normal', 'long']),
  }),
  emotion_hint: EmotionSchema.nullable(),
  scene: SceneSchema,
  client_version: z.string(),
  context: z.object({
    time: z.string(),
    weekday: z.string(),
    foreground_category: ForegroundCategorySchema,
    relationship_days: z.number().int().nonnegative(),
    nickname: z.string(),
    memories: z.array(z.string()),
    recent_turns: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })),
  }),
})
export type ChatRequest = z.infer<typeof ChatRequestSchema>
