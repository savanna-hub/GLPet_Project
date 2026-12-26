import { describe, expect, it } from 'vitest'
import { computeLevel, mapGetUserMediaError } from './recorder'

function domError(name: string): DOMException {
  return new DOMException('forced', name)
}

describe('getUserMedia 错误映射', () => {
  it('拒绝权限类 → not-allowed', () => {
    expect(mapGetUserMediaError(domError('NotAllowedError')).code).toBe('not-allowed')
    expect(mapGetUserMediaError(domError('SecurityError')).code).toBe('not-allowed')
  })

  it('无设备 → no-device', () => {
    expect(mapGetUserMediaError(domError('NotFoundError')).code).toBe('no-device')
  })

  it('占用 / 启动失败 → busy', () => {
    expect(mapGetUserMediaError(domError('NotReadableError')).code).toBe('busy')
    expect(mapGetUserMediaError(domError('AbortError')).code).toBe('busy')
    expect(mapGetUserMediaError(domError('OverconstrainedError')).code).toBe('busy')
  })

  it('未知错误保留原名 → unknown', () => {
    const mapped = mapGetUserMediaError(new Error('boom'))
    expect(mapped.code).toBe('unknown')
    expect(mapped.name).toBe('Error')
    expect(mapGetUserMediaError(null).code).toBe('unknown')
  })
})

describe('实时电平（computeLevel）', () => {
  it('静音为 0，中等音量居中，大音量封顶 1', () => {
    const silent = new Float32Array(1024)
    expect(computeLevel(silent)).toBe(0)

    const moderate = new Float32Array(1024)
    for (let i = 0; i < moderate.length; i++) {
      moderate[i] = 0.1 * Math.sin((2 * Math.PI * 220 * i) / 16000)
    }
    const level = computeLevel(moderate)
    expect(level).toBeGreaterThan(0.55)
    expect(level).toBeLessThan(0.8)

    const loud = new Float32Array(1024).fill(0.5)
    expect(computeLevel(loud)).toBe(1)
  })
})
