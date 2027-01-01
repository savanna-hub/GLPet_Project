import type { Emotion, FallbackCategory, FallbackEntry } from '@gulu/shared'
import { pickFallback } from '../content'
import type { RandomPort } from '../ports'

/**
 * 本地兜底（8 类：疲惫 / 低落 / 焦虑 / 烦躁 / 开心 / 平静 / 离线 / 听不清；实现方案 §3.6）。
 * 离线 / 听不清之外的 6 类按情绪归类选取；未知情绪回落到"平静"。
 */
export function fallbackCategoryForEmotion(emotion: Emotion): FallbackCategory {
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

export function pickEmotionFallback(emotion: Emotion, random: RandomPort): FallbackEntry {
  return pickFallback(fallbackCategoryForEmotion(emotion), random)
}

export function offlineFallback(random: RandomPort): FallbackEntry {
  return pickFallback('offline', random)
}

export function unheardFallback(random: RandomPort): FallbackEntry {
  return pickFallback('unheard', random)
}
