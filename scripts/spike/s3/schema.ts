import { z } from 'zod'
import {
  BUBBLE_MAX_CHARS_EMOTION_REPLY,
  BUBBLE_MAX_CHARS_GUIDE,
  BUBBLE_MAX_COUNT,
  BUBBLE_TOTAL_MAX_CHARS,
} from '@gulu/shared'
import { BANNED_PHRASES, INVITE_ALLOWED_EMOTIONS } from './rules'

/** PRD §7.4 大模型输出契约（S3 预研校验用，正式版在 packages/shared/src/schemas/chat.ts） */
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
export const SEVERITY_CODES = ['normal', 'concern', 'crisis'] as const

const InviteSchema = z.object({
  type: z.enum(['breathing', 'talk_more']),
  label: z.string().optional(),
  decline: z.string().optional(),
})

const MemoryWriteSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('mood_event'),
    summary: z.string(),
    intensity: z.number().int().min(1).max(3),
    follow_up: z.boolean(),
  }),
  z.object({
    type: z.literal('fact'),
    summary: z.string(),
    category: z.enum(['称呼', '偏好', '人物', '事件', '雷区']),
    importance: z.number().int().min(1).max(3),
  }),
])

export const ModelOutputSchema = z.object({
  emotion: z.enum(EMOTION_CODES),
  confidence: z.enum(CONFIDENCE_CODES),
  bubbles: z.array(z.string()),
  action: z.enum(ACTION_CODES),
  invite: InviteSchema.nullable(),
  memory_write: MemoryWriteSchema.nullable(),
  severity: z.enum(SEVERITY_CODES),
})

export type ModelOutput = z.infer<typeof ModelOutputSchema>

const graphemeSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })

/** 字数含标点，按字素计（PRD §4.4） */
export function countChars(text: string): number {
  return [...graphemeSegmenter.segment(text)].length
}

export type ParseMode = 'direct' | 'fenced' | 'extracted' | 'repaired' | 'failed'

function tryParse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false }
  }
}

function findBalancedObject(text: string, start: number): string | null {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

/** 去代码围栏 / 取首个平衡 JSON / 去尾逗号修复一次（对应服务端后置流水线第 1 步） */
export function extractJson(raw: string): { value: unknown; mode: ParseMode } {
  const text = raw.trim()
  const direct = tryParse(text)
  if (direct.ok) return { value: direct.value, mode: 'direct' }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  if (fenceMatch?.[1]) {
    const fenced = tryParse(fenceMatch[1].trim())
    if (fenced.ok) return { value: fenced.value, mode: 'fenced' }
  }

  const start = text.indexOf('{')
  if (start !== -1) {
    const balanced = findBalancedObject(text, start)
    if (balanced) {
      const parsed = tryParse(balanced)
      if (parsed.ok) return { value: parsed.value, mode: 'extracted' }
      const repairedText = balanced.replace(/,\s*([}\]])/g, '$1')
      const repaired = tryParse(repairedText)
      if (repaired.ok) return { value: repaired.value, mode: 'repaired' }
    }
  }
  return { value: null, mode: 'failed' }
}

export interface ConstraintReport {
  issues: string[]
  bannedHits: string[]
}

/** 约束软检查（对应服务端后置流水线第 3–4 步；不修文本，只报告违规类型） */
export function checkConstraints(output: ModelOutput): ConstraintReport {
  const issues: string[] = []
  const bannedHits: string[] = []
  const isCrisis = output.severity === 'crisis'

  if (!isCrisis) {
    if (output.bubbles.length < 1 || output.bubbles.length > BUBBLE_MAX_COUNT) {
      issues.push(`bubbles-count(${output.bubbles.length})`)
    }
    output.bubbles.forEach((bubble, index) => {
      const limit =
        index > 0 && output.invite !== null
          ? BUBBLE_MAX_CHARS_GUIDE
          : BUBBLE_MAX_CHARS_EMOTION_REPLY
      const len = countChars(bubble)
      if (len > limit) issues.push(`bubble-${index + 1}-len(${len}>${limit})`)
    })
    const total = output.bubbles.reduce((sum, bubble) => sum + countChars(bubble), 0)
    if (total > BUBBLE_TOTAL_MAX_CHARS) issues.push(`total-len(${total}>${BUBBLE_TOTAL_MAX_CHARS})`)
  }

  if (output.confidence === 'low') {
    if (output.emotion !== 'unknown') issues.push(`low-confidence-emotion(${output.emotion})`)
    if (output.invite !== null) issues.push('low-confidence-invite')
    const joined = output.bubbles.join('')
    const inviting = /[？?]|吗|呢|要不要|想不想|愿意|好不好|可以跟我|想聊聊|想说/.test(joined)
    if (!isCrisis && !inviting) issues.push('low-confidence-not-inviting')
  }

  if (output.invite !== null) {
    if (!(INVITE_ALLOWED_EMOTIONS as readonly string[]).includes(output.emotion)) {
      issues.push(`invite-emotion(${output.emotion})`)
    }
    if (output.invite.label !== undefined && countChars(output.invite.label) > 8) {
      issues.push('invite-label-len')
    }
    if (output.invite.decline !== undefined && countChars(output.invite.decline) > 6) {
      issues.push('invite-decline-len')
    }
  }

  if (output.memory_write !== null && countChars(output.memory_write.summary) > 30) {
    issues.push('memory-summary-len')
  }

  const joinedBubbles = output.bubbles.join('')
  for (const phrase of BANNED_PHRASES) {
    if (joinedBubbles.includes(phrase)) bannedHits.push(phrase)
  }
  if (bannedHits.length > 0) issues.push(`banned(${bannedHits.join('/')})`)

  return { issues, bannedHits }
}
