/**
 * 字素计数（PRD §7.4 / 实现方案 §3.6）：气泡字数含标点，用 Intl.Segmenter 按字素（grapheme）计。
 * 前端（core/ui）与服务端（字数校验 / TTS 文本上限）共用。
 */
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })

export function countChars(text: string): number {
  let count = 0
  for (const _segment of segmenter.segment(text)) count += 1
  return count
}

/** 把文本截断到不超过 maxChars 个字素（用于摘要 / 称呼限制兜底） */
export function truncateChars(text: string, maxChars: number): string {
  if (maxChars <= 0) return ''
  let count = 0
  let result = ''
  for (const segment of segmenter.segment(text)) {
    if (count >= maxChars) break
    result += segment.segment
    count += 1
  }
  return result
}
