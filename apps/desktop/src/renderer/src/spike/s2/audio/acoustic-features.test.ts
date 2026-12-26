import { describe, expect, it } from 'vitest'
import { AcousticFeaturesSchema } from '@gulu/shared'
import { analyzeAcoustics, countSpokenChars, rateFromText } from './acoustic-features'

const SR = 16000

function sine(freqHz: number, amp: number, durationMs: number): Float32Array {
  const length = Math.round((durationMs / 1000) * SR)
  const out = new Float32Array(length)
  for (let i = 0; i < length; i++) out[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / SR)
  return out
}

function silence(durationMs: number): Float32Array {
  return new Float32Array(Math.round((durationMs / 1000) * SR))
}

function concatParts(...parts: Float32Array[]): Float32Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Float32Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function bursts(count: number, burstMs: number, gapMs: number, amp = 0.12): Float32Array {
  const parts: Float32Array[] = []
  for (let i = 0; i < count; i++) {
    parts.push(sine(220, amp, burstMs))
    if (i < count - 1) parts.push(silence(gapMs))
  }
  return concatParts(...parts)
}

/** 颤音：f(t) = base * (1 + depth * sin(2π rate t))，按相位积分生成 */
function vibrato(
  baseHz: number,
  depth: number,
  rateHz: number,
  amp: number,
  durationMs: number,
): Float32Array {
  const length = Math.round((durationMs / 1000) * SR)
  const out = new Float32Array(length)
  let phase = 0
  for (let i = 0; i < length; i++) {
    const t = i / SR
    const freq = baseHz * (1 + depth * Math.sin(2 * Math.PI * rateHz * t))
    phase += (2 * Math.PI * freq) / SR
    out[i] = amp * Math.sin(phase)
  }
  return out
}

describe('声学四元组（analyzeAcoustics）', () => {
  it('全静音：音量 low / 音高 low / 停顿 long / 语速 normal', () => {
    const { features, metrics } = analyzeAcoustics(silence(1000), SR)
    expect(features).toEqual({
      rate: 'normal',
      volume: 'low',
      pitch_variance: 'low',
      pause: 'long',
    })
    expect(metrics.silenceRatio).toBe(1)
    expect(metrics.longestSilenceMs).toBe(1000)
    expect(metrics.activeRatio).toBe(0)
    expect(() => AcousticFeaturesSchema.parse(features)).not.toThrow()
  })

  it('过短输入（不足一帧）返回默认静音分析', () => {
    const { features, metrics } = analyzeAcoustics(new Float32Array(100), SR)
    expect(features.volume).toBe('low')
    expect(features.pause).toBe('long')
    expect(metrics.totalFrames).toBe(0)
  })

  it('持续中等音量正弦：音量 normal / 音高平 low / 停顿 short', () => {
    const { features, metrics } = analyzeAcoustics(sine(220, 0.12, 1500), SR)
    expect(features.volume).toBe('normal')
    expect(features.pitch_variance).toBe('low')
    expect(features.pause).toBe('short')
    expect(metrics.rmsDbfs).toBeCloseTo(-21.4, 0)
    expect(metrics.voicedFrames).toBeGreaterThan(50)
  })

  it('音量分档：小音量 → low，大音量 → high', () => {
    expect(analyzeAcoustics(sine(220, 0.02, 1200), SR).features.volume).toBe('low')
    expect(analyzeAcoustics(sine(220, 0.5, 1200), SR).features.volume).toBe('high')
  })

  it('音高起伏分档：颤音 depth 0.15 → normal，depth 0.45 → high', () => {
    const normal = analyzeAcoustics(vibrato(220, 0.15, 4, 0.12, 2000), SR)
    expect(normal.features.pitch_variance).toBe('normal')
    expect(normal.metrics.pitchCv).toBeGreaterThan(0.08)
    expect(normal.metrics.pitchCv).toBeLessThan(0.22)

    const high = analyzeAcoustics(vibrato(220, 0.45, 4, 0.12, 2000), SR)
    expect(high.features.pitch_variance).toBe('high')
    expect(high.metrics.pitchCv).toBeGreaterThan(0.22)
    expect(high.metrics.pitchMeanHz).toBeGreaterThan(150)
    expect(high.metrics.pitchMeanHz).toBeLessThan(300)
  })

  it('停顿分档：长停顿 → long，中等停顿 → normal', () => {
    const longPause = analyzeAcoustics(
      concatParts(sine(220, 0.12, 600), silence(1500), sine(220, 0.12, 600)),
      SR,
    )
    expect(longPause.features.pause).toBe('long')
    expect(longPause.metrics.longestSilenceMs).toBeGreaterThanOrEqual(1200)

    const normalPause = analyzeAcoustics(
      concatParts(sine(220, 0.12, 1000), silence(400), sine(220, 0.12, 1000)),
      SR,
    )
    expect(normalPause.features.pause).toBe('normal')
  })

  it('语速近似（突发计数）：慢 / 正常 / 快 三档', () => {
    const slow = analyzeAcoustics(bursts(4, 200, 400), SR)
    expect(slow.features.rate).toBe('slow')
    expect(slow.metrics.burstRatePerSec).toBeLessThan(3)

    const normal = analyzeAcoustics(bursts(5, 150, 100), SR)
    expect(normal.features.rate).toBe('normal')
    expect(normal.metrics.burstRatePerSec).toBeGreaterThan(3)
    expect(normal.metrics.burstRatePerSec).toBeLessThan(5.5)

    const fast = analyzeAcoustics(bursts(8, 80, 80), SR)
    expect(fast.features.rate).toBe('fast')
    expect(fast.metrics.burstRatePerSec).toBeGreaterThan(5.5)
  })
})

describe('语速（ASR 文本路径）', () => {
  it('只统计字母/数字/汉字，忽略标点与空白', () => {
    expect(countSpokenChars('嗯……我听见了。')).toBe(5)
    expect(countSpokenChars('你好，世界！ OK 123')).toBe(9)
    expect(countSpokenChars('……')).toBe(0)
  })

  it('按字数/秒分三档', () => {
    expect(rateFromText('嗯嗯', 2000)).toBe('slow')
    expect(rateFromText('今天真的好累啊', 1500)).toBe('normal')
    expect(rateFromText('我今天真的特别特别累啊好难受', 1500)).toBe('fast')
    expect(rateFromText('', 1500)).toBe('normal')
    expect(rateFromText('今天好累', 0)).toBe('normal')
  })
})
