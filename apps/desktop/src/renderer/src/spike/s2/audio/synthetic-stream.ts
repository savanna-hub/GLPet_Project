/**
 * S2 自检用合成音源：不依赖真实麦克风，生成可控电平/节奏的 MediaStream。
 * 仅预研自检使用（?synthetic=tone），正常录音走 getUserMedia。
 */

export type SyntheticProfile = 'tone' | 'quiet' | 'loud' | 'pause'

export interface SyntheticSource {
  stream: MediaStream
  stop: () => void
}

const PROFILE_AMPLITUDE: Record<Exclude<SyntheticProfile, 'pause'>, number> = {
  tone: 0.12, // ≈ -21.4 dBFS → 音量 normal
  quiet: 0.02, // ≈ -37 dBFS → low
  loud: 0.5, // ≈ -9 dBFS → high
}

export function normalizeSyntheticProfile(raw: string | null): SyntheticProfile | null {
  if (raw === 'tone' || raw === 'quiet' || raw === 'loud' || raw === 'pause') return raw
  return null
}

export async function createSyntheticStream(profile: SyntheticProfile): Promise<SyntheticSource> {
  const context = new AudioContext({ sampleRate: 16000 })
  const destination = context.createMediaStreamDestination()
  const oscillator = context.createOscillator()
  oscillator.type = 'sine'
  oscillator.frequency.value = 220
  const gain = context.createGain()

  if (profile === 'pause') {
    // 0.6s 发声 → 1.6s 静音 → 0.6s 发声（用于验证停顿分档）
    const now = context.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.setValueAtTime(0.12, now)
    gain.gain.setValueAtTime(0, now + 0.6)
    gain.gain.setValueAtTime(0.12, now + 2.2)
  } else {
    gain.gain.value = PROFILE_AMPLITUDE[profile]
  }

  oscillator.connect(gain)
  gain.connect(destination)
  oscillator.start()
  void context.resume().catch(() => undefined)

  return {
    stream: destination.stream,
    stop: () => {
      try {
        oscillator.stop()
      } catch {
        // 已停止
      }
      void context.close().catch(() => undefined)
    },
  }
}
