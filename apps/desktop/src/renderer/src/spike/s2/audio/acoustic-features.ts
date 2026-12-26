import { AcousticFeaturesSchema } from '@gulu/shared'
import type { AcousticFeatures, AcousticRate } from '@gulu/shared'

/**
 * 本地声学特征计算（S2 预研；实现方案 §3.6 / §3.12）。
 * 输出统一四元组 { rate, volume, pitch_variance, pause }，每项三档英文枚举。
 *
 * - 音量：有声帧 RMS → dBFS 分档 low / normal / high
 * - 音高起伏：自相关基频序列的变异系数（std/mean）分档 low / normal / high
 * - 停顿：能量 VAD 静音段占比 + 最长连续静音分档 short / normal / long
 * - 语速：优先用 ASR 文本字数/秒（rateFromText）；未识别前用浊音段突发计数近似
 *
 * 阈值是 S2 预研的经验初值，F2 接入真实语音样本后再校准（记录在 S2 文档）。
 * 纯函数、零平台依赖；正式版迁入 packages/ui/src/audio/acousticFeatures.ts。
 */

export const ACOUSTIC_TARGET_SAMPLE_RATE = 16000

export interface AcousticMetrics {
  durationMs: number
  /** 有声帧 RMS（dBFS） */
  rmsDbfs: number
  /** 有声帧占比 0..1 */
  activeRatio: number
  /** 浊音帧基频均值（Hz） */
  pitchMeanHz: number
  /** 基频序列变异系数 std/mean */
  pitchCv: number
  voicedFrames: number
  /** 静音帧占比 0..1 */
  silenceRatio: number
  longestSilenceMs: number
  /** 浊音突发次数 / 秒（语速近似） */
  burstRatePerSec: number
  totalFrames: number
}

export interface AcousticAnalysis {
  features: AcousticFeatures
  metrics: AcousticMetrics
}

const FRAME_MS = 25
const HOP_MS = 10
/** 绝对静音底噪阈值（约 -44.4 dBFS） */
const SILENCE_RMS_FLOOR = 0.006
/** 帧能量 ≥ 峰值帧 × 8% 判为有声 */
const ACTIVE_PEAK_RATIO = 0.08

const VOLUME_LOW_DBFS = -30
const VOLUME_HIGH_DBFS = -18

const F0_MIN_HZ = 75
const F0_MAX_HZ = 500
const VOICED_CORR_MIN = 0.5
const PITCH_MIN_VOICED_FRAMES = 3
const PITCH_CV_LOW = 0.08
const PITCH_CV_HIGH = 0.22

const PAUSE_LONG_MS = 1200
const PAUSE_LONG_RATIO = 0.45
const PAUSE_SHORT_MS = 300
const PAUSE_SHORT_RATIO = 0.15

/** 浊音段之间静音 < 40ms 视为同一突发的帧内凹陷 */
const BURST_MERGE_GAP_MS = 40
const BURST_MERGE_GAP_FRAMES = Math.round(BURST_MERGE_GAP_MS / HOP_MS)
/** 语速三档阈值（突发/秒 或 ASR 字数/秒） */
const RATE_SLOW_BELOW = 3.0
const RATE_FAST_ABOVE = 5.5

const graphemeSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })

function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function tierForRate(ratePerSec: number): AcousticRate {
  if (ratePerSec < RATE_SLOW_BELOW) return 'slow'
  if (ratePerSec > RATE_FAST_ABOVE) return 'fast'
  return 'normal'
}

/** 统计有效字素（汉字/字母/数字，忽略标点空白） */
export function countSpokenChars(text: string): number {
  let count = 0
  for (const { segment } of graphemeSegmenter.segment(text)) {
    if (/[\p{L}\p{N}]/u.test(segment)) count++
  }
  return count
}

/** 语速（ASR 路径）：文本字数 / 录音秒数 → 三档（优先于突发计数） */
export function rateFromText(text: string, durationMs: number): AcousticRate {
  if (durationMs <= 0) return 'normal'
  const chars = countSpokenChars(text)
  if (chars === 0) return 'normal'
  return tierForRate(chars / (durationMs / 1000))
}

function emptyMetrics(durationMs: number): AcousticMetrics {
  return {
    durationMs,
    rmsDbfs: -120,
    activeRatio: 0,
    pitchMeanHz: 0,
    pitchCv: 0,
    voicedFrames: 0,
    silenceRatio: 1,
    longestSilenceMs: durationMs,
    burstRatePerSec: 0,
    totalFrames: 0,
  }
}

function silentAnalysis(durationMs: number): AcousticAnalysis {
  return {
    features: AcousticFeaturesSchema.parse({
      rate: 'normal',
      volume: 'low',
      pitch_variance: 'low',
      pause: 'long',
    }),
    metrics: emptyMetrics(durationMs),
  }
}

function frameRms(samples: Float32Array, start: number, length: number): number {
  let sum = 0
  for (let i = 0; i < length; i++) {
    const v = samples[start + i] ?? 0
    sum += v * v
  }
  return Math.sqrt(sum / length)
}

/**
 * 单帧自相关基频估计（75–500Hz）。返回归一化相关系数与基频；不浊音返回 null。
 * 归一化自相关 r(lag) = Σx[i]x[i+lag] / sqrt(Σx[i]²·Σx[i+lag]²)（帧内先去均值）。
 */
function estimateFrameF0(
  samples: Float32Array,
  start: number,
  frameLength: number,
  sampleRate: number,
): number | null {
  let mean = 0
  for (let i = 0; i < frameLength; i++) mean += samples[start + i] ?? 0
  mean /= frameLength

  const centered = new Float32Array(frameLength)
  for (let i = 0; i < frameLength; i++) centered[i] = (samples[start + i] ?? 0) - mean

  const minLag = Math.max(1, Math.floor(sampleRate / F0_MAX_HZ))
  const maxLag = Math.min(frameLength - 2, Math.ceil(sampleRate / F0_MIN_HZ))
  if (maxLag <= minLag) return null

  let bestLag = -1
  let bestCorr = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let dot = 0
    let energyA = 0
    let energyB = 0
    const limit = frameLength - lag
    for (let i = 0; i < limit; i++) {
      const a = centered[i] ?? 0
      const b = centered[i + lag] ?? 0
      dot += a * b
      energyA += a * a
      energyB += b * b
    }
    const denom = Math.sqrt(energyA * energyB)
    if (denom <= 1e-12) continue
    const corr = dot / denom
    if (corr > bestCorr) {
      bestCorr = corr
      bestLag = lag
    }
  }
  if (bestLag < 0 || bestCorr < VOICED_CORR_MIN) return null
  return sampleRate / bestLag
}

export function analyzeAcoustics(
  samples: Float32Array,
  sampleRate: number = ACOUSTIC_TARGET_SAMPLE_RATE,
): AcousticAnalysis {
  const durationMs = Math.round((samples.length * 1000) / sampleRate)
  const frameLength = Math.round((sampleRate * FRAME_MS) / 1000)
  const hopLength = Math.round((sampleRate * HOP_MS) / 1000)
  if (samples.length < frameLength || frameLength <= 0 || hopLength <= 0) {
    return silentAnalysis(durationMs)
  }

  const totalFrames = Math.floor((samples.length - frameLength) / hopLength) + 1
  const frameRmsValues = new Float32Array(totalFrames)
  let peakRms = 0
  for (let f = 0; f < totalFrames; f++) {
    const rms = frameRms(samples, f * hopLength, frameLength)
    frameRmsValues[f] = rms
    if (rms > peakRms) peakRms = rms
  }
  if (peakRms < SILENCE_RMS_FLOOR) return silentAnalysis(durationMs)

  const threshold = Math.max(SILENCE_RMS_FLOOR, peakRms * ACTIVE_PEAK_RATIO)
  const active = new Uint8Array(totalFrames)
  let activeCount = 0
  for (let f = 0; f < totalFrames; f++) {
    if ((frameRmsValues[f] ?? 0) >= threshold) {
      active[f] = 1
      activeCount++
    }
  }
  if (activeCount === 0) return silentAnalysis(durationMs)

  // 音量：有声帧 RMS 均值 → dBFS
  let activeMeanSquare = 0
  for (let f = 0; f < totalFrames; f++) {
    if (active[f] === 1) {
      const rms = frameRmsValues[f] ?? 0
      activeMeanSquare += rms * rms
    }
  }
  const activeRms = Math.sqrt(activeMeanSquare / activeCount)
  const rmsDbfs = 20 * Math.log10(activeRms + 1e-12)
  const volume: AcousticFeatures['volume'] =
    rmsDbfs < VOLUME_LOW_DBFS ? 'low' : rmsDbfs > VOLUME_HIGH_DBFS ? 'high' : 'normal'

  // 停顿：静音帧占比 + 最长连续静音
  const activeRatio = activeCount / totalFrames
  const silenceRatio = 1 - activeRatio
  let longestRun = 0
  let currentRun = 0
  for (let f = 0; f < totalFrames; f++) {
    if (active[f] === 1) {
      currentRun = 0
    } else {
      currentRun++
      if (currentRun > longestRun) longestRun = currentRun
    }
  }
  const longestSilenceMs = Math.round(longestRun * HOP_MS)
  const pause: AcousticFeatures['pause'] =
    longestSilenceMs >= PAUSE_LONG_MS || silenceRatio >= PAUSE_LONG_RATIO
      ? 'long'
      : longestSilenceMs < PAUSE_SHORT_MS && silenceRatio < PAUSE_SHORT_RATIO
        ? 'short'
        : 'normal'

  // 音高起伏：对有声帧做自相关基频估计
  const f0s: number[] = []
  for (let f = 0; f < totalFrames; f++) {
    if (active[f] !== 1) continue
    const f0 = estimateFrameF0(samples, f * hopLength, frameLength, sampleRate)
    if (f0 !== null) f0s.push(f0)
  }
  let pitchMeanHz = 0
  let pitchCv = 0
  let pitchVariance: AcousticFeatures['pitch_variance'] = 'low'
  if (f0s.length >= PITCH_MIN_VOICED_FRAMES) {
    const mean = f0s.reduce((sum, v) => sum + v, 0) / f0s.length
    const variance = f0s.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / f0s.length
    const std = Math.sqrt(variance)
    pitchMeanHz = mean
    pitchCv = mean > 0 ? std / mean : 0
    pitchVariance = pitchCv < PITCH_CV_LOW ? 'low' : pitchCv > PITCH_CV_HIGH ? 'high' : 'normal'
  }

  // 语速（回退近似）：浊音段突发计数 / 录音总时长
  let bursts = 0
  let inBurst = false
  let gapFrames = 0
  for (let f = 0; f < totalFrames; f++) {
    if (active[f] === 1) {
      if (!inBurst) {
        bursts++
        inBurst = true
      }
      gapFrames = 0
    } else if (inBurst) {
      gapFrames++
      if (gapFrames >= BURST_MERGE_GAP_FRAMES) inBurst = false
    }
  }
  const durationSec = durationMs / 1000
  const burstRatePerSec = durationSec > 0 ? bursts / durationSec : 0
  const rate = tierForRate(burstRatePerSec)

  const features = AcousticFeaturesSchema.parse({
    rate,
    volume,
    pitch_variance: pitchVariance,
    pause,
  })

  return {
    features,
    metrics: {
      durationMs,
      rmsDbfs: round(rmsDbfs, 1),
      activeRatio: round(activeRatio, 2),
      pitchMeanHz: round(pitchMeanHz, 1),
      pitchCv: round(pitchCv, 3),
      voicedFrames: f0s.length,
      silenceRatio: round(silenceRatio, 2),
      longestSilenceMs,
      burstRatePerSec: round(burstRatePerSec, 2),
      totalFrames,
    },
  }
}
