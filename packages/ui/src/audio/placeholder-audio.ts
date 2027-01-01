import type { SfxName } from '@gulu/shared'

/**
 * W1 占位音频层：用 Web Audio 合成轻柔音色，占位「音效」与「TTS 播放/停止」两条链路。
 * - 真实音效文件与 TTS 播放器（audio/sfx.ts / ttsPlayer.ts）在 W2 接入；
 * - 这里保证 F1 可演示：被摸咕噜声对应的 sfx/play、tts/speak → 播放、tts/stop → 立即停止；
 * - 任何 AudioContext 不可用 / 被自动播放策略拦截的情况都静默忽略，不影响交互。
 */

let sharedContext: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!sharedContext) sharedContext = new Ctor()
    if (sharedContext.state === 'suspended') void sharedContext.resume().catch(() => undefined)
    return sharedContext
  } catch {
    return null
  }
}

interface ToneOptions {
  type: OscillatorType
  freqStart: number
  freqEnd: number
  durationMs: number
  gain: number
  delayMs?: number
  vibratoHz?: number
  vibratoDepth?: number
}

function playTone(options: ToneOptions): void {
  const ctx = getContext()
  if (!ctx) return
  try {
    const start = ctx.currentTime + (options.delayMs ?? 0) / 1000
    const duration = options.durationMs / 1000
    const end = start + duration
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = options.type
    osc.frequency.setValueAtTime(options.freqStart, start)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.freqEnd), end)
    if (options.vibratoHz && options.vibratoDepth) {
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.frequency.value = options.vibratoHz
      lfoGain.gain.value = options.vibratoDepth
      lfo.connect(lfoGain)
      lfoGain.connect(osc.frequency)
      lfo.start(start)
      lfo.stop(end)
    }
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(options.gain, start + Math.min(0.04, duration * 0.3))
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(end + 0.02)
  } catch {
    // 静默忽略音频异常（不阻塞交互）
  }
}

/** 占位音效（W2 替换为 audio/sfx.ts 的音频文件） */
export function playPlaceholderSfx(name: SfxName): void {
  switch (name) {
    case 'purr':
      // 咕噜声：约 600ms 的柔和低鸣 + 颤动
      playTone({
        type: 'triangle',
        freqStart: 78,
        freqEnd: 70,
        durationMs: 600,
        gain: 0.045,
        vibratoHz: 18,
        vibratoDepth: 6,
      })
      break
    case 'boop':
      playTone({ type: 'sine', freqStart: 620, freqEnd: 880, durationMs: 120, gain: 0.03 })
      break
    case 'bell':
      playTone({ type: 'sine', freqStart: 880, freqEnd: 880, durationMs: 520, gain: 0.025 })
      playTone({
        type: 'sine',
        freqStart: 1320,
        freqEnd: 1320,
        durationMs: 380,
        gain: 0.012,
        delayMs: 20,
      })
      break
    case 'wood':
      playTone({ type: 'triangle', freqStart: 240, freqEnd: 170, durationMs: 90, gain: 0.03 })
      break
    case 'yawn':
      playTone({ type: 'sine', freqStart: 330, freqEnd: 190, durationMs: 520, gain: 0.025 })
      break
  }
}

let activeTtsStop: (() => void) | null = null

/**
 * 占位 TTS：按字数合成一段轻缓的哼鸣代表"正在说话"，返回停止函数。
 * W2 替换为真实 TTS 播放器（audio/ttsPlayer.ts：单通道、可打断、失败退回纯文字）。
 */
export function playPlaceholderTts(text: string): () => void {
  stopPlaceholderTts()
  const ctx = getContext()
  if (!ctx) return () => undefined
  const durationMs = Math.min(3500, Math.max(900, 500 + [...text].length * 90))
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  try {
    const start = ctx.currentTime + 0.02
    const end = start + durationMs / 1000
    osc.type = 'sine'
    osc.frequency.setValueAtTime(520, start)
    osc.frequency.linearRampToValueAtTime(560, end)
    filter.type = 'lowpass'
    filter.frequency.value = 900
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(0.028, start + 0.08)
    gain.gain.setValueAtTime(0.028, Math.max(start + 0.08, end - 0.25))
    gain.gain.linearRampToValueAtTime(0.0001, end)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(end + 0.02)
  } catch {
    return () => undefined
  }
  let stopped = false
  const stop = (): void => {
    if (stopped) return
    stopped = true
    try {
      osc.stop()
    } catch {
      // 已停止
    }
    if (activeTtsStop === stop) activeTtsStop = null
  }
  activeTtsStop = stop
  return stop
}

export function stopPlaceholderTts(): void {
  activeTtsStop?.()
  activeTtsStop = null
}
