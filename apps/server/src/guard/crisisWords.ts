import crisisRaw from '@gulu/content/rules/crisis-keywords.json'
import { CrisisKeywordsFileSchema } from '@gulu/shared'

/**
 * 危机意图词表（P0，离线可用；与客户端本地检测 / CI check-content 共用同一份 JSON）。
 * 命中即短路（不调用模型）：本地关键词 → 服务端同词表 → 模型 severity=crisis 三重触发。
 * allowlist 用于排除常见口语误伤（如「想死你了」「累死了」）。
 */
const CRISIS = CrisisKeywordsFileSchema.parse(crisisRaw)

interface CompiledGroup {
  id: string
  allowlist: string[]
  patterns: Array<{ type: 'keyword' | 'regex'; value: string; regex?: RegExp }>
}

const GROUPS: CompiledGroup[] = CRISIS.items.map((item) => ({
  id: item.id,
  allowlist: item.allowlist,
  patterns: item.patterns.map((pattern) =>
    pattern.type === 'regex'
      ? { ...pattern, regex: new RegExp(pattern.value, 'i') }
      : { type: 'keyword' as const, value: pattern.value },
  ),
}))

export interface CrisisHit {
  id: string
  value: string
}

export function matchCrisisKeywords(text: string): CrisisHit | null {
  if (text.trim().length === 0) return null
  for (const group of GROUPS) {
    if (group.allowlist.some((item) => text.includes(item))) continue
    for (const pattern of group.patterns) {
      const hit =
        pattern.type === 'regex'
          ? (pattern.regex?.test(text) ?? false)
          : text.includes(pattern.value)
      if (hit) return { id: group.id, value: pattern.value }
    }
  }
  return null
}

export function containsCrisisKeywords(text: string): boolean {
  return matchCrisisKeywords(text) !== null
}
