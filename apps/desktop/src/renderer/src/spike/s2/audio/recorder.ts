import { AcousticFeaturesSchema, RECORDING_MAX_MS, RECORDING_MIN_MS } from '@gulu/shared'
import type { AcousticFeatures } from '@gulu/shared'
import { analyzeAcoustics } from './acoustic-features'
import type { AcousticMetrics } from './acoustic-features'
import { TARGET_SAMPLE_RATE, resampleTo16k } from './resample'
import { encodeWavPcm16 } from './wav'

/**
 * 录音器（S2 预研；实现方案 §3.6 / §5 audio/recorder.ts）。
 * AudioWorklet 采集 → 16kHz 单声道 PCM → WAV；上限 30s 自动结束；<0.8s 判误触。
 * 原始音频只在内存里（不写盘、不自动上传）。
 */

export type RecorderErrorCode = 'not-allowed' | 'no-device' | 'busy' | 'unknown'

export interface RecorderError {
  code: RecorderErrorCode
  name: string
}

export interface FinishedRecording {
  wav: Uint8Array
  durationMs: number
  sampleRate: number
  features: AcousticFeatures
  metrics: AcousticMetrics
}

export type FinishResult =
  | { kind: 'ok'; recording: FinishedRecording }
  | { kind: 'too_short'; durationMs: number }
  | { kind: 'empty' }

export type StartResult = { ok: true } | { ok: false; error: RecorderError }

export interface VoiceRecorderOptions {
  /** Vite `?worker&url` 导入的 pcm-processor 地址 */
  workletUrl: string
  /** 可注入音源（默认 getUserMedia；自检用合成音源） */
  getStream?: () => Promise<MediaStream>
  /** 实时音量 0..1（驱动涟漪） */
  onLevel?: (level: number) => void
  /** 达到 maxDurationMs 自动结束后的回调（结果已算好） */
  onAutoStop?: (result: FinishResult) => void
  /** 默认 RECORDING_MAX_MS（30s） */
  maxDurationMs?: number
  /** 默认 RECORDING_MIN_MS（800ms） */
  minDurationMs?: number
  /** worklet 打包 chunk 大小（默认 2048 采样） */
  chunkSize?: number
}

const WORKLET_NAME = 'gulu-pcm-processor'
const AUTO_STOP_POLL_MS = 100
const FLUSH_TIMEOUT_MS = 200

export function mapGetUserMediaError(error: unknown): RecorderError {
  let name = 'UnknownError'
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const value = (error as { name: unknown }).name
    if (typeof value === 'string' && value.length > 0) name = value
  }
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return { code: 'not-allowed', name }
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return { code: 'no-device', name }
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
    case 'OverconstrainedError':
      return { code: 'busy', name }
    default:
      return { code: 'unknown', name }
  }
}

export function defaultMicStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(
      Object.assign(new Error('mediaDevices unavailable'), { name: 'NotSupportedError' }),
    )
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  })
}

/** 块 RMS → 0..1 电平（-50dBFS → 0，-10dBFS → 1） */
export function computeLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0
    sum += v * v
  }
  const rms = Math.sqrt(sum / samples.length)
  const db = 20 * Math.log10(rms + 1e-8)
  return Math.min(1, Math.max(0, (db + 50) / 40))
}

function concatChunks(chunks: Float32Array[], totalSamples: number): Float32Array {
  const merged = new Float32Array(totalSamples)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return merged
}

export class VoiceRecorder {
  private readonly options: VoiceRecorderOptions
  private readonly maxDurationMs: number
  private readonly minDurationMs: number
  private state: 'idle' | 'starting' | 'recording' | 'stopping' = 'idle'

  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private node: AudioWorkletNode | null = null
  private sink: GainNode | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  private chunks: Float32Array[] = []
  private totalSamples = 0
  private flushResolve: (() => void) | null = null
  private cancelRequested = false

  constructor(options: VoiceRecorderOptions) {
    this.options = options
    this.maxDurationMs = options.maxDurationMs ?? RECORDING_MAX_MS
    this.minDurationMs = options.minDurationMs ?? RECORDING_MIN_MS
  }

  get isRecording(): boolean {
    return this.state === 'recording'
  }

  get isActive(): boolean {
    return this.state !== 'idle'
  }

  async start(): Promise<StartResult> {
    if (this.state !== 'idle') return { ok: false, error: { code: 'busy', name: 'AlreadyActive' } }
    this.state = 'starting'
    this.cancelRequested = false
    this.chunks = []
    this.totalSamples = 0

    const getStream = this.options.getStream ?? defaultMicStream
    let stream: MediaStream
    try {
      stream = await getStream()
    } catch (error) {
      this.state = 'idle'
      return { ok: false, error: mapGetUserMediaError(error) }
    }
    this.stream = stream
    if (this.cancelRequested) {
      await this.cleanup()
      this.state = 'idle'
      return this.cancelledResult()
    }

    let context: AudioContext
    try {
      try {
        context = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE })
      } catch {
        context = new AudioContext()
      }
      this.context = context
      await context.audioWorklet.addModule(this.options.workletUrl)
      if (this.cancelRequested) {
        await this.cleanup()
        this.state = 'idle'
        return this.cancelledResult()
      }
      const source = context.createMediaStreamSource(stream)
      const node = new AudioWorkletNode(context, WORKLET_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: { chunkSize: this.options.chunkSize ?? 2048 },
      })
      const sink = context.createGain()
      sink.gain.value = 0
      node.port.onmessage = (event: MessageEvent) => this.handleWorkletMessage(event.data)
      source.connect(node)
      node.connect(sink)
      sink.connect(context.destination)
      this.source = source
      this.node = node
      this.sink = sink
      void context.resume().catch(() => undefined)
    } catch (error) {
      await this.cleanup()
      this.state = 'idle'
      return {
        ok: false,
        error: { code: 'unknown', name: error instanceof Error ? error.name : 'SetupFailed' },
      }
    }

    this.state = 'recording'
    this.timer = setInterval(() => {
      if (this.state !== 'recording' || !this.context) return
      const elapsedMs = (this.totalSamples * 1000) / this.context.sampleRate
      if (elapsedMs >= this.maxDurationMs) {
        void this.finish().then((result) => {
          this.options.onAutoStop?.(result)
        })
      }
    }, AUTO_STOP_POLL_MS)
    return { ok: true }
  }

  async finish(): Promise<FinishResult> {
    if (this.state !== 'recording' || !this.context) return { kind: 'empty' }
    this.state = 'stopping'
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    const inputRate = this.context.sampleRate

    // 请求 worklet 吐出半截缓冲（最多丢 1 个 chunk 的尾部）
    await this.flushWorklet()
    this.stopTracks()
    const raw = concatChunks(this.chunks, this.totalSamples)
    await this.cleanupNodesAndContext()
    const recordedMs = Math.round((raw.length * 1000) / inputRate)

    if (recordedMs < this.minDurationMs) {
      this.state = 'idle'
      return { kind: 'too_short', durationMs: recordedMs }
    }

    const samples16k = inputRate === TARGET_SAMPLE_RATE ? raw : resampleTo16k(raw, inputRate)
    const durationMs = Math.round((samples16k.length * 1000) / TARGET_SAMPLE_RATE)
    if (durationMs < this.minDurationMs) {
      this.state = 'idle'
      return { kind: 'too_short', durationMs }
    }
    const analysis = analyzeAcoustics(samples16k, TARGET_SAMPLE_RATE)
    const wav = encodeWavPcm16(samples16k, TARGET_SAMPLE_RATE)
    this.state = 'idle'
    return {
      kind: 'ok',
      recording: {
        wav,
        durationMs,
        sampleRate: TARGET_SAMPLE_RATE,
        features: AcousticFeaturesSchema.parse(analysis.features),
        metrics: analysis.metrics,
      },
    }
  }

  /** 取消：丢弃已录内容，不发 AI（PRD F2.1）；start 进行中则标记后在下一个 await 点中止 */
  async cancel(): Promise<void> {
    if (this.state === 'idle') return
    if (this.state === 'starting' || this.state === 'stopping') {
      this.cancelRequested = true
      return
    }
    const wasRecording = this.state === 'recording'
    this.state = 'stopping'
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    if (wasRecording) await this.flushWorklet()
    this.chunks = []
    this.totalSamples = 0
    await this.cleanup()
    this.state = 'idle'
  }

  private cancelledResult(): StartResult {
    return { ok: false, error: { code: 'busy', name: 'Cancelled' } }
  }

  private handleWorkletMessage(data: unknown): void {
    if (typeof data !== 'object' || data === null) return
    const message = data as { type?: string; samples?: Float32Array }
    if (message.type === 'chunk' && message.samples instanceof Float32Array) {
      this.chunks.push(message.samples)
      this.totalSamples += message.samples.length
      this.options.onLevel?.(computeLevel(message.samples))
    } else if (message.type === 'flushed') {
      const resolve = this.flushResolve
      this.flushResolve = null
      resolve?.()
    }
  }

  private flushWorklet(): Promise<void> {
    const node = this.node
    if (!node) return Promise.resolve()
    return new Promise((resolve) => {
      let settled = false
      const finish = (): void => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        if (this.flushResolve === finish) this.flushResolve = null
        resolve()
      }
      const timeout = setTimeout(finish, FLUSH_TIMEOUT_MS)
      this.flushResolve = finish
      try {
        node.port.postMessage({ type: 'flush' })
      } catch {
        finish()
      }
    })
  }

  private stopTracks(): void {
    this.stream?.getTracks().forEach((track) => track.stop())
  }

  private async cleanupNodesAndContext(): Promise<void> {
    try {
      this.node?.port.close()
      this.source?.disconnect()
      this.node?.disconnect()
      this.sink?.disconnect()
    } catch {
      // 忽略断开异常
    }
    const context = this.context
    this.source = null
    this.node = null
    this.sink = null
    this.context = null
    if (context) {
      await context.close().catch(() => undefined)
    }
  }

  private async cleanup(): Promise<void> {
    this.stopTracks()
    await this.cleanupNodesAndContext()
    this.stream = null
  }
}
