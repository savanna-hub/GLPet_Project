import {
  ActionCodeSchema,
  BUBBLE_MAX_CHARS_EMOTION_REPLY,
  BUBBLE_MAX_CHARS_GUIDE,
  BUBBLE_MAX_COUNT,
  BUBBLE_TOTAL_MAX_CHARS,
  ConfidenceSchema,
  EmotionSchema,
  INVITE_DECLINE_MAX_CHARS,
  INVITE_LABEL_MAX_CHARS,
  InviteTypeSchema,
  MEMORY_SUMMARY_MAX_CHARS,
  MemoryWriteSchema,
  SeveritySchema,
  buildCrisisShortCircuit,
  countChars,
  truncateChars,
  type ChatMeta,
  type ChatResponse,
  type Emotion,
  type FallbackCategory,
  type Invite,
  type MemoryWrite,
  type Scene,
  type Severity,
} from '@gulu/shared'
import { fallbacks, petLines } from '../lib/content'
import { containsBannedPhrase } from './bannedWords'
import { extractJson } from './jsonRepair'

/**
 * /api/chat 后置校验流水线（实现方案 §3.12；PRD §7.4）：
 * 1. 取首个平衡 JSON → 本地修复一次（jsonRepair）；失败 → 兜底；
 * 2. 校验字段与枚举：confidence=low ⇒ emotion=unknown + 邀请式气泡 + invite=null，否则替换为台词库低置信度模板；
 *    invite 仅疲惫/低落/焦虑出现、label ≤8 / decline ≤6（缺省补台词库默认值）；memory_write 结构/长度/禁忌词；
 *    action / severity 非法时收敛为 none / normal；
 * 3. 气泡字数：情绪回应 ≤20 字/条；引导/分享（guide/briefing 或 invite 非空时的后续气泡）≤30 字/条；总长 ≤40；
 * 4. 禁忌词：删除违规气泡并尝试重组一次；无法修复 → 整包替换为兜底回应；
 * 5. 危机保持：模型返回 severity=crisis → 危机短路响应（忽略 bubbles）；
 * 6. 绝不二次调用模型；任何兜底都带 meta{degraded:true}，任何本地修改带 meta{repaired:true}。
 */

export interface ValidateChatOutputOptions {
  scene: Scene
  input: string
  emotionHint: Emotion | null
}

type RawObject = Record<string, unknown>

function isPlainObject(value: unknown): value is RawObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const ASSERTIVE_EMOTION_WORDS = [
  '难过',
  '伤心',
  '焦虑',
  '生气',
  '愤怒',
  '疲惫',
  '好累',
  '很累',
  '低落',
  '烦躁',
  '沮丧',
  '压力大',
  '抑郁',
  '开心',
  '高兴',
  '痛苦',
  '委屈',
  '孤独',
  '绝望',
] as const

const INVITE_STYLE_PATTERN = /[？?]|吗|呢|要不要|想不想|愿意|好不好|可以跟我|想聊聊|想说说|想多说/

/** 低置信度气泡必须是邀请式（问句/开放式、不含断言式情绪词） */
export function isInviteStyleBubble(text: string): boolean {
  if (ASSERTIVE_EMOTION_WORDS.some((word) => text.includes(word))) return false
  return INVITE_STYLE_PATTERN.test(text)
}

const EMOTION_KEYWORDS: Array<{ emotion: Emotion; pattern: RegExp }> = [
  { emotion: 'tired', pattern: /累|疲|困|加班|熬夜|没力气/ },
  { emotion: 'low', pattern: /难过|伤心|低落|哭|委屈|失落|孤独/ },
  { emotion: 'anxious', pattern: /焦虑|紧张|心慌|担心|害怕|怎么办|压力/ },
  { emotion: 'irritable', pattern: /烦|气死|生气|讨厌|火大/ },
  { emotion: 'happy', pattern: /开心|高兴|哈哈|太好了|快乐|棒/ },
]

export function inferEmotion(
  input: string | undefined,
  emotionHint: Emotion | null | undefined,
): Emotion {
  if (emotionHint && emotionHint !== 'unknown') return emotionHint
  if (input) {
    for (const item of EMOTION_KEYWORDS) {
      if (item.pattern.test(input)) return item.emotion
    }
  }
  return 'calm'
}

function fallbackCategoryFor(emotion: Emotion): FallbackCategory {
  switch (emotion) {
    case 'tired':
      return 'tired'
    case 'low':
      return 'low'
    case 'anxious':
      return 'anxious'
    case 'irritable':
      return 'irritable'
    case 'happy':
      return 'happy'
    case 'calm':
    case 'unknown':
      return 'calm'
  }
}

function hashIndex(text: string, length: number): number {
  if (length <= 0) return 0
  let hash = 0
  for (const ch of text) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  return hash % length
}

/** 本地兜底回应：按 emotion_hint / 关键词选 8 类兜底台词库（meta.degraded=true） */
export function pickFallbackResponse(options: {
  input?: string
  emotionHint?: Emotion | null
}): ChatResponse {
  const emotion = inferEmotion(options.input, options.emotionHint)
  const entries = fallbacks.items[fallbackCategoryFor(emotion)]
  const entry = entries[hashIndex(options.input ?? '', entries.length)] ?? entries[0]
  if (!entry) {
    throw new Error('fallback content missing')
  }
  const inviteAllowed = emotion === 'tired' || emotion === 'low' || emotion === 'anxious'
  return {
    emotion,
    confidence: 'medium',
    bubbles: [...entry.bubbles],
    action: entry.action,
    invite: inviteAllowed
      ? {
          type: 'breathing',
          label: petLines.inviteDefaults.defaultLabel,
          decline: petLines.inviteDefaults.defaultDecline,
        }
      : null,
    memory_write: null,
    severity: 'normal',
    meta: { degraded: true, repaired: false },
  }
}

/** 低置信度模板（台词库 pet-lines.reply.lowConfidence）：不硬猜情绪，只给邀请式回应 */
export function buildLowConfidenceTemplate(): ChatResponse {
  return {
    emotion: 'unknown',
    confidence: 'low',
    bubbles: [petLines.reply.lowConfidence],
    action: 'head_tilt',
    invite: null,
    memory_write: null,
    severity: 'normal',
    meta: { degraded: false, repaired: true },
  }
}

export function validateChatOutput(
  rawText: string | null,
  options: ValidateChatOutputOptions,
): ChatResponse {
  const fallback = (): ChatResponse => ({
    ...pickFallbackResponse(options),
    meta: { degraded: true, repaired: false },
  })

  if (rawText === null || rawText.trim().length === 0) return fallback()
  const extracted = extractJson(rawText)
  if (!extracted.ok) return fallback()
  if (!isPlainObject(extracted.value)) return fallback()
  const raw = extracted.value

  // 模型判定危机：保持 severity=crisis（客户端据此走危机卡片并忽略 bubbles）
  if (raw['severity'] === 'crisis') {
    return buildCrisisShortCircuit('model')
  }

  const emotionParsed = EmotionSchema.safeParse(raw['emotion'])
  const confidenceParsed = ConfidenceSchema.safeParse(raw['confidence'])
  if (!emotionParsed.success || !confidenceParsed.success) return fallback()
  const emotion = emotionParsed.data
  const confidence = confidenceParsed.data

  const rawBubbles = raw['bubbles']
  if (
    !Array.isArray(rawBubbles) ||
    rawBubbles.length < 1 ||
    rawBubbles.length > BUBBLE_MAX_COUNT ||
    !rawBubbles.every((item): item is string => typeof item === 'string' && item.trim().length > 0)
  ) {
    return fallback()
  }
  let bubbles: string[] = rawBubbles.map((item) => item.trim())
  let repaired = extracted.repaired

  const actionParsed = ActionCodeSchema.safeParse(raw['action'])
  const action = actionParsed.success ? actionParsed.data : 'none'
  if (!actionParsed.success) repaired = true

  let severity: Severity = 'normal'
  const severityParsed = SeveritySchema.safeParse(raw['severity'])
  if (severityParsed.success) severity = severityParsed.data
  else repaired = true

  // ---- invite 规范化 ----
  let invite: Invite | null = null
  const rawInvite = raw['invite']
  if (rawInvite !== null && rawInvite !== undefined) {
    if (!isPlainObject(rawInvite)) {
      repaired = true
    } else {
      const typeParsed = InviteTypeSchema.safeParse(rawInvite['type'])
      const inviteEmotionOk = emotion === 'tired' || emotion === 'low' || emotion === 'anxious'
      if (!typeParsed.success || !inviteEmotionOk) {
        repaired = true
      } else {
        const defaults = petLines.inviteDefaults
        let label = typeof rawInvite['label'] === 'string' ? rawInvite['label'].trim() : ''
        let decline = typeof rawInvite['decline'] === 'string' ? rawInvite['decline'].trim() : ''
        if (
          label.length === 0 ||
          countChars(label) > INVITE_LABEL_MAX_CHARS ||
          containsBannedPhrase(label)
        ) {
          label = defaults.defaultLabel
          repaired = true
        }
        if (
          decline.length === 0 ||
          countChars(decline) > INVITE_DECLINE_MAX_CHARS ||
          containsBannedPhrase(decline)
        ) {
          decline = defaults.defaultDecline
          repaired = true
        }
        invite = { type: typeParsed.data, label, decline }
      }
    }
  }

  // ---- 低置信度不硬猜 ----
  if (confidence === 'low') {
    const inviting = bubbles.every((bubble) => isInviteStyleBubble(bubble))
    if (emotion !== 'unknown' || invite !== null || !inviting) {
      return buildLowConfidenceTemplate()
    }
  }

  // ---- memory_write 规范化（仅建议，客户端裁决；这里只做结构与安全校验） ----
  let memoryWrite: MemoryWrite | null = null
  const rawMemory = raw['memory_write']
  if (rawMemory !== null && rawMemory !== undefined) {
    if (!isPlainObject(rawMemory)) {
      repaired = true
    } else {
      const candidate: RawObject = { ...rawMemory }
      if (
        typeof candidate['summary'] === 'string' &&
        countChars(candidate['summary']) > MEMORY_SUMMARY_MAX_CHARS
      ) {
        candidate['summary'] = truncateChars(candidate['summary'], MEMORY_SUMMARY_MAX_CHARS)
        repaired = true
      }
      const summary = typeof candidate['summary'] === 'string' ? candidate['summary'] : ''
      if (summary.length === 0 || containsBannedPhrase(summary)) {
        repaired = true
      } else {
        const parsed = MemoryWriteSchema.safeParse(candidate)
        if (parsed.success) memoryWrite = parsed.data
        else repaired = true
      }
    }
  }

  // ---- 气泡字数 ----
  const limitFor = (index: number): number => {
    if (options.scene === 'guide' || options.scene === 'briefing') return BUBBLE_MAX_CHARS_GUIDE
    if (index > 0 && invite !== null) return BUBBLE_MAX_CHARS_GUIDE
    return BUBBLE_MAX_CHARS_EMOTION_REPLY
  }
  const exceedsLimits = (list: readonly string[]): boolean => {
    if (list.length < 1 || list.length > BUBBLE_MAX_COUNT) return true
    let total = 0
    for (let i = 0; i < list.length; i += 1) {
      const len = countChars(list[i] ?? '')
      total += len
      if (len > limitFor(i)) return true
    }
    return total > BUBBLE_TOTAL_MAX_CHARS
  }
  if (exceedsLimits(bubbles)) return fallback()

  // ---- 禁忌词：删除违规气泡并尝试重组一次；全删光 → 兜底 ----
  const filtered = bubbles.filter((bubble) => !containsBannedPhrase(bubble))
  if (filtered.length !== bubbles.length) {
    repaired = true
    if (filtered.length === 0) return fallback()
    bubbles = filtered
    if (exceedsLimits(bubbles)) return fallback()
  }
  if (bubbles.some((bubble) => containsBannedPhrase(bubble))) return fallback()

  const meta: ChatMeta = { degraded: false, repaired }
  return { emotion, confidence, bubbles, action, invite, memory_write: memoryWrite, severity, meta }
}
