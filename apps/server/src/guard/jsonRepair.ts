/**
 * LLM 输出 JSON 提取与本地修复一次（实现方案 §3.12 后置流水线第 1 步）：
 * 去代码围栏 → 取首个平衡 JSON 对象 → 去尾逗号等本地修复一次；仍失败返回 ok=false（由调用方兜底）。
 * 绝不二次调用模型。
 */
export type JsonParseMode = 'direct' | 'fenced' | 'extracted' | 'repaired'

export type JsonExtractResult =
  { ok: true; value: unknown; mode: JsonParseMode; repaired: boolean } | { ok: false }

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
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

/** 本地修复：去尾逗号 / 中文引号 → 英文引号 / 连续逗号 */
function repairCandidate(text: string): string {
  return text
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/}\s*{/g, '},{')
}

export function extractJson(raw: string): JsonExtractResult {
  const text = raw.trim()
  if (text.length === 0) return { ok: false }

  const direct = tryParse(text)
  if (direct.ok) return { ok: true, value: direct.value, mode: 'direct', repaired: false }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  if (fenceMatch?.[1]) {
    const fencedText = fenceMatch[1].trim()
    const fenced = tryParse(fencedText)
    if (fenced.ok) return { ok: true, value: fenced.value, mode: 'fenced', repaired: false }
    const fencedRepaired = tryParse(repairCandidate(fencedText))
    if (fencedRepaired.ok) {
      return { ok: true, value: fencedRepaired.value, mode: 'repaired', repaired: true }
    }
  }

  const start = text.indexOf('{')
  if (start !== -1) {
    const balanced = findBalancedObject(text, start)
    if (balanced) {
      const parsed = tryParse(balanced)
      if (parsed.ok) return { ok: true, value: parsed.value, mode: 'extracted', repaired: false }
      const repaired = tryParse(repairCandidate(balanced))
      if (repaired.ok) return { ok: true, value: repaired.value, mode: 'repaired', repaired: true }
    }
  }
  return { ok: false }
}
