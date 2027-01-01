import {
  BUBBLE_DWELL_BASE_MS,
  BUBBLE_DWELL_MAX_MS,
  BUBBLE_DWELL_PER_CHAR_MS,
  BUBBLE_MAX_CHARS_EMOTION_REPLY,
  BUBBLE_MAX_CHARS_GUIDE,
  BUBBLE_MAX_COUNT,
  BUBBLE_TOTAL_MAX_CHARS,
  type Scene,
} from '@gulu/shared'
import { countChars } from '../utils/charCount'

/**
 * 气泡字数与时长（实现方案 §3.6 / PRD §4.4 / §7.4）。
 * - 字数含标点，按字素计（Intl.Segmenter）；
 * - 情绪回应 ≤20 字/条；引导/提示与小报/分享 ≤30 字/条；单次 1–2 条、总长 ≤40 字；
 * - 停留时长 = 4s + 0.15s/字，上限 10s（单条气泡）。
 */

export function maxCharsPerBubble(scene: Scene): number {
  return scene === 'emotion_reply' ? BUBBLE_MAX_CHARS_EMOTION_REPLY : BUBBLE_MAX_CHARS_GUIDE
}

export function bubbleDwellMs(text: string): number {
  return Math.min(
    BUBBLE_DWELL_MAX_MS,
    BUBBLE_DWELL_BASE_MS + BUBBLE_DWELL_PER_CHAR_MS * countChars(text),
  )
}

export function totalBubbleDwellMs(texts: readonly string[]): number {
  let total = 0
  for (const text of texts) total += bubbleDwellMs(text)
  return total
}

export interface BubbleValidationResult {
  ok: boolean
  issues: string[]
}

export interface BubbleValidationOptions {
  /** 不传时默认按情绪回应（≤20 字/条） */
  scene?: Scene
  /** 覆盖单条上限（引导类可用 30） */
  maxPerBubble?: number
}

export function validateBubbles(
  texts: readonly string[],
  options: BubbleValidationOptions = {},
): BubbleValidationResult {
  const issues: string[] = []
  const limit = options.maxPerBubble ?? maxCharsPerBubble(options.scene ?? 'emotion_reply')
  if (texts.length < 1) issues.push('bubbles must contain at least 1 item')
  if (texts.length > BUBBLE_MAX_COUNT) {
    issues.push(`bubbles must contain at most ${BUBBLE_MAX_COUNT} items (got ${texts.length})`)
  }
  let total = 0
  texts.forEach((text, index) => {
    const length = countChars(text)
    total += length
    if (length < 1) issues.push(`bubble[${index}] is empty`)
    if (length > limit) issues.push(`bubble[${index}] is ${length} chars, exceeds ${limit}`)
  })
  if (total > BUBBLE_TOTAL_MAX_CHARS) {
    issues.push(`total length is ${total} chars, exceeds ${BUBBLE_TOTAL_MAX_CHARS}`)
  }
  return { ok: issues.length === 0, issues }
}
