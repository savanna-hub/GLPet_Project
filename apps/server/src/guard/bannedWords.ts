import bannedRaw from '@gulu/content/rules/banned-phrases.json'
import { BannedPhrasesFileSchema } from '@gulu/shared'

/**
 * 禁忌表达扫描（实现方案 §3.12 后置流水线第 4 步；与 check-content CI 共用同一词表）。
 * keyword 为子串匹配；regex 为 JS 正则（忽略大小写）。
 */
const BANNED = BannedPhrasesFileSchema.parse(bannedRaw)

interface CompiledBanned {
  category: string
  value: string
  type: 'keyword' | 'regex'
  regex?: RegExp
}

const COMPILED: CompiledBanned[] = []
for (const category of BANNED.categories) {
  for (const pattern of category.patterns) {
    if (pattern.type === 'regex') {
      COMPILED.push({
        category: category.id,
        value: pattern.value,
        type: 'regex',
        regex: new RegExp(pattern.value, 'i'),
      })
    } else {
      COMPILED.push({ category: category.id, value: pattern.value, type: 'keyword' })
    }
  }
}

export interface BannedHit {
  category: string
  value: string
}

export function findBannedPhrase(text: string): BannedHit | null {
  for (const pattern of COMPILED) {
    const hit =
      pattern.type === 'regex' ? (pattern.regex?.test(text) ?? false) : text.includes(pattern.value)
    if (hit) return { category: pattern.category, value: pattern.value }
  }
  return null
}

export function containsBannedPhrase(text: string): boolean {
  return findBannedPhrase(text) !== null
}
