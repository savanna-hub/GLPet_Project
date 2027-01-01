import { describe, expect, it } from 'vitest'
import {
  BUBBLE_DWELL_BASE_MS,
  BUBBLE_DWELL_MAX_MS,
  BUBBLE_DWELL_PER_CHAR_MS,
  BUBBLE_TOTAL_MAX_CHARS,
  FALLBACK_CATEGORY_CODES,
} from '@gulu/shared'
import { contentBundle, pickFallback } from '../content'
import { createSeededRandom } from '../utils/random'
import {
  bubbleDwellMs,
  maxCharsPerBubble,
  totalBubbleDwellMs,
  validateBubbles,
} from './bubbleComposer'
import {
  fallbackCategoryForEmotion,
  offlineFallback,
  pickEmotionFallback,
  unheardFallback,
} from './fallback'

describe('气泡字数与停留时长（实现方案 §3.6 / PRD §4.4）', () => {
  it('单条上限：情绪回应 20 / 引导与小报 30', () => {
    expect(maxCharsPerBubble('emotion_reply')).toBe(20)
    expect(maxCharsPerBubble('guide')).toBe(30)
    expect(maxCharsPerBubble('briefing')).toBe(30)
  })

  it('停留时长 = 4s + 0.15s/字，上限 10s', () => {
    expect(bubbleDwellMs('')).toBe(BUBBLE_DWELL_BASE_MS)
    expect(bubbleDwellMs('咕噜咕噜…')).toBe(BUBBLE_DWELL_BASE_MS + 5 * BUBBLE_DWELL_PER_CHAR_MS)
    expect(bubbleDwellMs('咕'.repeat(100))).toBe(BUBBLE_DWELL_MAX_MS)
    expect(totalBubbleDwellMs(['咕噜咕噜…', '嗯…再摸一下。'])).toBe(
      bubbleDwellMs('咕噜咕噜…') + bubbleDwellMs('嗯…再摸一下。'),
    )
  })

  it('validateBubbles：1–2 条、单条上限、总长 ≤40', () => {
    expect(validateBubbles(['嗯，我听见了。今天辛苦了。']).ok).toBe(true)
    expect(validateBubbles(['一二三四五六七八九十一二三四五六七八九十']).ok).toBe(true)
    expect(validateBubbles(['一二三四五六七八九十一二三四五六七八九十一']).ok).toBe(false)
    expect(validateBubbles([]).ok).toBe(false)
    expect(validateBubbles(['a', 'b', 'c']).ok).toBe(false)
    expect(validateBubbles(['一'.repeat(30)], { scene: 'guide' }).ok).toBe(true)
    expect(validateBubbles(['一'.repeat(30)], { scene: 'emotion_reply' }).ok).toBe(false)
    expect(validateBubbles(['一'.repeat(20), '二'.repeat(20)]).ok).toBe(true)
    expect(validateBubbles(['一'.repeat(20), '二'.repeat(21)]).ok).toBe(false)
    expect(BUBBLE_TOTAL_MAX_CHARS).toBe(40)
  })
})

describe('本地兜底（8 类，每类 ≥3 条）', () => {
  it('8 类全部存在且可选取', () => {
    const random = createSeededRandom(7)
    for (const category of FALLBACK_CATEGORY_CODES) {
      const entries = contentBundle.fallbacks.items[category]
      expect(entries.length).toBeGreaterThanOrEqual(3)
      const picked = pickFallback(category, random)
      expect(picked.bubbles.length).toBeGreaterThanOrEqual(1)
      expect(picked.bubbles.length).toBeLessThanOrEqual(2)
    }
  })

  it('情绪归类与离线/听不清兜底', () => {
    expect(fallbackCategoryForEmotion('tired')).toBe('tired')
    expect(fallbackCategoryForEmotion('low')).toBe('low')
    expect(fallbackCategoryForEmotion('anxious')).toBe('anxious')
    expect(fallbackCategoryForEmotion('irritable')).toBe('irritable')
    expect(fallbackCategoryForEmotion('happy')).toBe('happy')
    expect(fallbackCategoryForEmotion('calm')).toBe('calm')
    expect(fallbackCategoryForEmotion('unknown')).toBe('calm')
    expect(offlineFallback(createSeededRandom(1)).id).toMatch(/^offline-/)
    expect(unheardFallback(createSeededRandom(1)).id).toMatch(/^unheard-/)
    expect(pickEmotionFallback('tired', createSeededRandom(1)).id).toMatch(/^tired-/)
  })
})
