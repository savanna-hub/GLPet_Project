import { describe, expect, it } from 'vitest'
import { TARGET_SAMPLE_RATE, resampleTo16k } from './resample'

function sine(freqHz: number, amp: number, sampleRate: number, durationMs: number): Float32Array {
  const length = Math.round((sampleRate * durationMs) / 1000)
  const out = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate)
  }
  return out
}

function rms(samples: Float32Array): number {
  let sum = 0
  for (const v of samples) sum += v * v
  return Math.sqrt(sum / samples.length)
}

describe('resampleTo16k', () => {
  it('48k→16k 输出长度为 1/3，常量信号保持', () => {
    const input = new Float32Array(4800).fill(0.5)
    const out = resampleTo16k(input, 48000)
    expect(out.length).toBe(1600)
    for (const v of out) expect(Math.abs(v - 0.5)).toBeLessThan(1e-6)
  })

  it('44100→16k 长度与 1 秒时长吻合', () => {
    const input = sine(440, 0.1, 44100, 1000)
    const out = resampleTo16k(input, 44100)
    expect(out.length).toBe(16000)
    expect(TARGET_SAMPLE_RATE).toBe(16000)
  })

  it('440Hz 正弦降采样后 RMS 接近原幅度 / √2', () => {
    const input = sine(440, 0.1, 48000, 500)
    const out = resampleTo16k(input, 48000)
    expect(out.length).toBe(8000)
    expect(rms(out)).toBeCloseTo(0.1 / Math.SQRT2, 2)
  })

  it('同采样率返回拷贝，非法采样率返回空数组', () => {
    const input = new Float32Array([0.1, 0.2, 0.3])
    const out = resampleTo16k(input, 16000)
    expect(out.length).toBe(3)
    for (let i = 0; i < input.length; i++) expect(out[i]).toBeCloseTo(input[i] ?? 0, 6)
    expect(out).not.toBe(input)
    expect(resampleTo16k(input, 0).length).toBe(0)
    expect(resampleTo16k(input, Number.NaN).length).toBe(0)
  })
})
