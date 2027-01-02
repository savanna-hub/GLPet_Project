import { describe, expect, it } from 'vitest'
import { extractJson } from './jsonRepair'

describe('guard/jsonRepair：取平衡 JSON + 本地修复一次', () => {
  it('直接合法 JSON → direct（未修复）', () => {
    const result = extractJson('{"a":1,"b":"x"}')
    expect(result).toEqual({ ok: true, value: { a: 1, b: 'x' }, mode: 'direct', repaired: false })
  })

  it('代码围栏包裹 → fenced', () => {
    const result = extractJson('```json\n{"a": 2}\n```')
    expect(result).toEqual({ ok: true, value: { a: 2 }, mode: 'fenced', repaired: false })
  })

  it('前后带闲聊文字 → 取首个平衡对象（字符串里的花括号不干扰）', () => {
    const result = extractJson('好的，回应如下：{"bubbles":["嗯{好}"]} 希望有帮助')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.mode).toBe('extracted')
      expect(result.value).toEqual({ bubbles: ['嗯{好}'] })
    }
  })

  it('尾逗号 → 本地修复一次（repaired=true）', () => {
    const result = extractJson('{"a":1,"b":[1,2,],}')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.mode).toBe('repaired')
      expect(result.repaired).toBe(true)
      expect(result.value).toEqual({ a: 1, b: [1, 2] })
    }
  })

  it('围栏内的尾逗号也可修复', () => {
    const result = extractJson('```json\n{"a":1,}\n```')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.repaired).toBe(true)
  })

  it('完全不是 JSON / 空文本 / 截断 → 失败（由上层兜底）', () => {
    expect(extractJson('今天辛苦了，早点休息吧。').ok).toBe(false)
    expect(extractJson('   ').ok).toBe(false)
    expect(extractJson('{"a": [1, 2').ok).toBe(false)
  })
})
