import { useCallback, useEffect, useRef, useState } from 'react'
import type { JSX, PointerEvent as ReactPointerEvent } from 'react'
import {
  DesktopEffectSchema,
  GESTURE_LONG_PRESS_MS,
  IPC_CHANNELS,
  RECORDING_MAX_MS,
  RECORDING_MIN_MS,
} from '@gulu/shared'
import type { AcousticFeatures, AcousticRate, UiIntent } from '@gulu/shared'
import { rateFromText } from './audio/acoustic-features'
import type { AcousticMetrics } from './audio/acoustic-features'
import { VoiceRecorder, defaultMicStream } from './audio/recorder'
import type {
  FinishResult,
  FinishedRecording,
  RecorderErrorCode,
  VoiceRecorderOptions,
} from './audio/recorder'
import { createSyntheticStream, normalizeSyntheticProfile } from './audio/synthetic-stream'
import type { SyntheticSource } from './audio/synthetic-stream'
import { bytesToBase64, formatKb } from './audio/test-util'
import { parseWavHeader } from './audio/wav'
import type { WavHeaderInfo } from './audio/wav'
import workletUrl from './audio/pcm-processor?worker&url'
import { SpikePet } from '../spike-pet'
import '../spike-app.css'
import './s2-spike-app.css'

/**
 * S2 技术预研 demo：录音（AudioWorklet 16k WAV）+ 涟漪随音量 + 声学四元组 + 上传测速。
 * 手动启动：GULU_S2_SPIKE=1 pnpm dev:desktop（真实麦克风）；或构建后 electron .
 * 自检启动：GULU_S2_SELFTEST=1（合成音源，不依赖真实麦克风）。
 */

type Phase = 'idle' | 'starting' | 'recording' | 'processing' | 'done' | 'error'

/** 临时文案：与 PRD F2 降级矩阵一致；W1 建 packages/content 后迁入台词库（禁止长期硬编码） */
const TEXT = {
  notAllowed: '我的耳朵打不开。可以点开设置让我听吗？或者你打字告诉我。',
  busy: '我的耳朵好像被占用了，先打字跟我说好吗？',
  tooShort: '嗯？我刚刚没听清。',
  asrFailed: '嗯？没听清。再说一次，或者打字给我？',
} as const

const RATE_LABEL: Record<AcousticRate, string> = { slow: '慢', normal: '正常', fast: '快' }
const VOLUME_LABEL: Record<AcousticFeatures['volume'], string> = {
  low: '小',
  normal: '正常',
  high: '大',
}
const PITCH_LABEL: Record<AcousticFeatures['pitch_variance'], string> = {
  low: '平',
  normal: '正常',
  high: '大',
}
const PAUSE_LABEL: Record<AcousticFeatures['pause'], string> = {
  short: '短',
  normal: '正常',
  long: '长',
}

interface AsrState {
  status: 'idle' | 'uploading' | 'done'
  ok?: boolean
  text?: string | null
  totalMs?: number
  upstreamMs?: number | null
  attempts?: number
  errorCode?: string | null
}

interface S2TestState {
  phase: Phase
  level: number
  levelPeak: number
  lastKind: 'ok' | 'too_short' | null
  shortDurationMs: number | null
  savedPath: string | null
  asr: AsrState
  recording: {
    kind: 'ok'
    durationMs: number
    sampleRate: number
    wavBytes: number
    header: WavHeaderInfo
    features: AcousticFeatures
    metrics: AcousticMetrics
  } | null
}

interface AutoStopCheckResult {
  ok: boolean
  durationMs: number
  detail: string
}

interface S2TestApi {
  getState: () => S2TestState
  setForcedError: (name: string | null) => void
  /** 用独立录音器验证「到上限自动结束」路径（可配置上限 ≈1.2s 代理 30s） */
  runAutoStopCheck: () => Promise<AutoStopCheckResult>
}

declare global {
  interface Window {
    __guluS2Test?: S2TestApi
  }
}

function invokeIntent(intent: UiIntent): void {
  void window.gulu.invoke(IPC_CHANNELS.intent, intent)
}

function uiErrorForCode(code: RecorderErrorCode): { message: string; canOpenSettings: boolean } {
  switch (code) {
    case 'not-allowed':
      return { message: TEXT.notAllowed, canOpenSettings: true }
    case 'no-device':
    case 'busy':
      return { message: TEXT.busy, canOpenSettings: false }
    case 'unknown':
      return { message: TEXT.notAllowed, canOpenSettings: true }
  }
}

export interface S2SpikeAppProps {
  syntheticProfile: string | null
  initialForcedError: string | null
}

export function S2SpikeApp({ syntheticProfile, initialForcedError }: S2SpikeAppProps): JSX.Element {
  const [phase, setPhase] = useState<Phase>('idle')
  const [level, setLevel] = useState(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [result, setResult] = useState<FinishedRecording | null>(null)
  const [lastKind, setLastKind] = useState<'ok' | 'too_short' | null>(null)
  const [shortDurationMs, setShortDurationMs] = useState<number | null>(null)
  const [uiError, setUiError] = useState<{ message: string; canOpenSettings: boolean } | null>(null)
  const [asrState, setAsrState] = useState<AsrState>({ status: 'idle' })
  const [asrRate, setAsrRate] = useState<AcousticRate | null>(null)
  const [savedPath, setSavedPath] = useState<string | null>(null)

  const recorderRef = useRef<VoiceRecorder | null>(null)
  const syntheticRef = useRef<SyntheticSource | null>(null)
  const forcedErrorRef = useRef<string | null>(initialForcedError)
  const stopRequestedRef = useRef(false)
  const recordingModeRef = useRef<'hold' | 'toggle' | null>(null)
  const recordStartedAtRef = useRef(0)
  const holdTimerRef = useRef<number | null>(null)
  const holdingRef = useRef(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)

  const phaseRef = useRef<Phase>('idle')
  const levelRef = useRef(0)
  const levelPeakRef = useRef(0)
  const resultRef = useRef<FinishedRecording | null>(null)
  const lastKindRef = useRef<'ok' | 'too_short' | null>(null)
  const shortDurationRef = useRef<number | null>(null)
  const asrStateRef = useRef<AsrState>({ status: 'idle' })
  const savedPathRef = useRef<string | null>(null)

  const applyFinishResult = useCallback((finished: FinishResult): void => {
    recordingModeRef.current = null
    syntheticRef.current?.stop()
    syntheticRef.current = null
    levelRef.current = 0
    setLevel(0)
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (finished.kind === 'ok') {
      resultRef.current = finished.recording
      setResult(finished.recording)
      lastKindRef.current = 'ok'
      setLastKind('ok')
      shortDurationRef.current = null
      setShortDurationMs(null)
      setUiError(null)
      asrStateRef.current = { status: 'idle' }
      setAsrState(asrStateRef.current)
      setAsrRate(null)
      savedPathRef.current = null
      setSavedPath(null)
      phaseRef.current = 'done'
      setPhase('done')
      return
    }
    if (finished.kind === 'too_short') {
      resultRef.current = null
      setResult(null)
      lastKindRef.current = 'too_short'
      setLastKind('too_short')
      shortDurationRef.current = finished.durationMs
      setShortDurationMs(finished.durationMs)
    }
    phaseRef.current = 'idle'
    setPhase('idle')
  }, [])

  const finishRecording = useCallback(async (): Promise<void> => {
    const recorder = recorderRef.current
    if (!recorder || !recorder.isRecording) return
    phaseRef.current = 'processing'
    setPhase('processing')
    const finished = await recorder.finish()
    applyFinishResult(finished)
  }, [applyFinishResult])

  const startRecording = useCallback(
    async (mode: 'hold' | 'toggle'): Promise<void> => {
      const recorder = recorderRef.current
      if (!recorder) return
      const currentPhase = phaseRef.current
      if (
        currentPhase === 'starting' ||
        currentPhase === 'recording' ||
        currentPhase === 'processing'
      ) {
        return
      }
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
      stopRequestedRef.current = false
      recordingModeRef.current = mode
      levelPeakRef.current = 0
      setElapsedMs(0)
      resultRef.current = null
      setResult(null)
      lastKindRef.current = null
      setLastKind(null)
      shortDurationRef.current = null
      setShortDurationMs(null)
      setUiError(null)
      asrStateRef.current = { status: 'idle' }
      setAsrState(asrStateRef.current)
      setAsrRate(null)
      savedPathRef.current = null
      setSavedPath(null)
      phaseRef.current = 'starting'
      setPhase('starting')
      const started = await recorder.start()
      if (!started.ok) {
        if (started.error.name === 'Cancelled') {
          phaseRef.current = 'idle'
          setPhase('idle')
          return
        }
        syntheticRef.current?.stop()
        syntheticRef.current = null
        phaseRef.current = 'error'
        setPhase('error')
        setUiError(uiErrorForCode(started.error.code))
        return
      }
      recordStartedAtRef.current = performance.now()
      phaseRef.current = 'recording'
      setPhase('recording')
      if (stopRequestedRef.current) {
        stopRequestedRef.current = false
        void finishRecording()
      }
    },
    [finishRecording],
  )

  const cancelRecording = useCallback(async (): Promise<void> => {
    const recorder = recorderRef.current
    if (!recorder) return
    await recorder.cancel()
    syntheticRef.current?.stop()
    syntheticRef.current = null
    recordingModeRef.current = null
    levelRef.current = 0
    setLevel(0)
    phaseRef.current = 'idle'
    setPhase('idle')
  }, [])

  const uploadCurrent = useCallback((): void => {
    const current = resultRef.current
    if (!current || asrStateRef.current.status === 'uploading') return
    const next: AsrState = { status: 'uploading' }
    asrStateRef.current = next
    setAsrState(next)
    invokeIntent({
      type: 'spike/s2-asr-request',
      audioBase64: bytesToBase64(current.wav),
      durationMs: Math.round(current.durationMs),
    })
  }, [])

  // 录音器生命周期（StrictMode 下会挂载-清理-再挂载，清理时取消录音并释放设备）
  useEffect(() => {
    const getStream = (): Promise<MediaStream> => {
      const forced = forcedErrorRef.current
      if (forced) return Promise.reject(new DOMException('forced microphone error', forced))
      const profile = normalizeSyntheticProfile(syntheticProfile)
      if (profile) {
        return createSyntheticStream(profile).then((source) => {
          syntheticRef.current = source
          return source.stream
        })
      }
      return defaultMicStream()
    }
    const recorder = new VoiceRecorder({
      workletUrl,
      getStream,
      chunkSize: 1024,
      onLevel: (value) => {
        if (value > levelPeakRef.current) levelPeakRef.current = value
        levelRef.current = value
        setLevel(value)
      },
      onAutoStop: (finished) => {
        applyFinishResult(finished)
      },
    })
    recorderRef.current = recorder
    return () => {
      if (recorderRef.current === recorder) recorderRef.current = null
      void recorder.cancel()
      syntheticRef.current?.stop()
      syntheticRef.current = null
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current)
        holdTimerRef.current = null
      }
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current)
        audioUrlRef.current = null
      }
    }
  }, [applyFinishResult, syntheticProfile])

  // 监听主进程回来的上传结果 / 保存结果
  useEffect(() => {
    const onEffect = (payload: unknown): void => {
      const parsed = DesktopEffectSchema.safeParse(payload)
      if (!parsed.success) return
      const effect = parsed.data
      if (effect.type === 'spike/s2-asr-result') {
        const next: AsrState = effect.ok
          ? {
              status: 'done',
              ok: true,
              text: effect.text ?? '',
              totalMs: effect.totalMs,
              upstreamMs: effect.upstreamMs,
              attempts: effect.attempts,
              errorCode: null,
            }
          : {
              status: 'done',
              ok: false,
              text: null,
              totalMs: effect.totalMs,
              upstreamMs: null,
              attempts: effect.attempts,
              errorCode: effect.errorCode,
            }
        asrStateRef.current = next
        setAsrState(next)
        const current = resultRef.current
        if (effect.ok && effect.text !== null && current) {
          setAsrRate(rateFromText(effect.text, current.durationMs))
        }
      } else if (effect.type === 'spike/s2-saved') {
        const path = effect.ok ? (effect.path ?? '') : '保存失败'
        savedPathRef.current = path
        setSavedPath(path)
      }
    }
    window.gulu.on(IPC_CHANNELS.effect, onEffect)
    return () => window.gulu.off(IPC_CHANNELS.effect, onEffect)
  }, [])

  // 录音计时显示（只做展示；上限判定由 recorder 按采样数计算）
  useEffect(() => {
    if (phase !== 'recording') return
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - recordStartedAtRef.current
      setElapsedMs(Math.min(elapsed, RECORDING_MAX_MS))
    }, 100)
    return () => window.clearInterval(timer)
  }, [phase])

  // 自检 API（仅 S2 预研页存在）
  useEffect(() => {
    const api: S2TestApi = {
      getState: () => {
        const current = resultRef.current
        return {
          phase: phaseRef.current,
          level: levelRef.current,
          levelPeak: levelPeakRef.current,
          lastKind: lastKindRef.current,
          shortDurationMs: shortDurationRef.current,
          savedPath: savedPathRef.current,
          asr: asrStateRef.current,
          recording: current
            ? {
                kind: 'ok',
                durationMs: current.durationMs,
                sampleRate: current.sampleRate,
                wavBytes: current.wav.length,
                header: parseWavHeader(current.wav),
                features: current.features,
                metrics: current.metrics,
              }
            : null,
        }
      },
      setForcedError: (name) => {
        forcedErrorRef.current = name
      },
      runAutoStopCheck: async () => {
        const source = await createSyntheticStream('tone')
        const options: VoiceRecorderOptions = {
          workletUrl,
          getStream: () => Promise.resolve(source.stream),
          maxDurationMs: 1200,
          chunkSize: 1024,
        }
        const recorder = new VoiceRecorder(options)
        const started = await recorder.start()
        if (!started.ok) {
          source.stop()
          return { ok: false, durationMs: 0, detail: started.error.name }
        }
        const finished = await new Promise<FinishResult>((resolve) => {
          options.onAutoStop = resolve
        })
        source.stop()
        const durationMs =
          finished.kind === 'ok'
            ? finished.recording.durationMs
            : finished.kind === 'too_short'
              ? finished.durationMs
              : 0
        const ok = finished.kind === 'ok' && durationMs >= 1100 && durationMs <= 1600
        return { ok, durationMs, detail: finished.kind }
      },
    }
    window.__guluS2Test = api
    return () => {
      if (window.__guluS2Test === api) delete window.__guluS2Test
    }
  }, [])

  const handleToggle = (): void => {
    if (phaseRef.current === 'recording') {
      void finishRecording()
    } else if (phaseRef.current === 'starting' || phaseRef.current === 'processing') {
      return
    } else {
      void startRecording('toggle')
    }
  }

  const clearHoldTimer = (): void => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }

  const handlePetPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const current = phaseRef.current
    if (current === 'starting' || current === 'recording' || current === 'processing') return
    holdingRef.current = true
    clearHoldTimer()
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null
      if (!holdingRef.current) return
      void startRecording('hold')
    }, GESTURE_LONG_PRESS_MS)
  }

  const releaseHold = (): void => {
    holdingRef.current = false
    clearHoldTimer()
    if (recordingModeRef.current !== 'hold') return
    if (phaseRef.current === 'recording') {
      void finishRecording()
    } else if (phaseRef.current === 'starting') {
      stopRequestedRef.current = true
    }
  }

  const handlePlay = (): void => {
    const current = resultRef.current
    if (!current) return
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    const blob = new Blob([new Uint8Array(current.wav)], { type: 'audio/wav' })
    const url = URL.createObjectURL(blob)
    audioUrlRef.current = url
    const audio = new Audio(url)
    audioRef.current = audio
    void audio.play().catch(() => undefined)
  }

  const handleSave = (): void => {
    const current = resultRef.current
    if (!current) return
    invokeIntent({
      type: 'spike/s2-save-wav',
      audioBase64: bytesToBase64(current.wav),
      durationMs: Math.round(current.durationMs),
    })
  }

  const handleOpenMicSettings = (): void => {
    invokeIntent({ type: 'spike/open-mic-settings' })
  }

  const handleClear = (): void => {
    const current = phaseRef.current
    if (current === 'recording' || current === 'starting' || current === 'processing') return
    resultRef.current = null
    setResult(null)
    lastKindRef.current = null
    setLastKind(null)
    shortDurationRef.current = null
    setShortDurationMs(null)
    setUiError(null)
    asrStateRef.current = { status: 'idle' }
    setAsrState(asrStateRef.current)
    setAsrRate(null)
    savedPathRef.current = null
    setSavedPath(null)
    setElapsedMs(0)
    levelRef.current = 0
    levelPeakRef.current = 0
    setLevel(0)
    phaseRef.current = 'idle'
    setPhase('idle')
  }

  const shownFeatures: AcousticFeatures | null = result
    ? asrRate
      ? { ...result.features, rate: asrRate }
      : result.features
    : null

  let budgetTag: { label: string; tone: 'good' | 'warn' | 'bad' } | null = null
  if (asrState.status === 'done' && asrState.ok && asrState.totalMs !== undefined) {
    if (asrState.totalMs <= 2000) {
      budgetTag = { label: '很快（P50 预算 2s 内）', tone: 'good' }
    } else if (asrState.totalMs <= 4000) {
      budgetTag = { label: '在 P95 预算内（4s）', tone: 'good' }
    } else if (asrState.totalMs <= 6000) {
      budgetTag = { label: '超过 P95（4s），仍在 6s 上限内', tone: 'warn' }
    } else {
      budgetTag = { label: '超出 6s 客户端上限', tone: 'bad' }
    }
  }

  const toggleLabel =
    phase === 'recording'
      ? '说完了（结束）'
      : phase === 'starting'
        ? '正在打开…'
        : phase === 'processing'
          ? '整理录音…'
          : '竖起耳朵（开始说话）'

  const statusText =
    phase === 'starting'
      ? '正在打开麦克风…'
      : phase === 'recording'
        ? `我在听… ${(elapsedMs / 1000).toFixed(1)}s / ${(RECORDING_MAX_MS / 1000).toFixed(0)}s`
        : phase === 'processing'
          ? '正在整理录音…'
          : phase === 'error'
            ? '耳朵没打开'
            : lastKind === 'too_short'
              ? '说得太短了，没听清'
              : lastKind === 'ok'
                ? '录好了：可以试听、上传识别或保存样本'
                : '待机：点「竖起耳朵」或按住咕噜 0.4 秒说话'

  const rings = [0, 1, 2].map((index) => {
    const scale = 0.85 + level * (0.35 + index * 0.22)
    const opacity = Math.max(0.05, 0.12 + level * (0.5 - index * 0.1))
    return (
      <span
        key={index}
        className="s2-ripple"
        style={{ transform: `scale(${scale.toFixed(3)})`, opacity: opacity.toFixed(3) }}
      />
    )
  })

  const asrTotal = Math.round(asrState.totalMs ?? 0)
  const asrUpstream = Math.round(asrState.upstreamMs ?? 0)

  return (
    <div className="s2-stage">
      <div className="s2-card">
        <header className="s2-header">
          <span className="s2-title">S2 录音与声学 · 预研</span>
          <span className="s2-badge">{syntheticProfile ? '合成音源（自检）' : '真实麦克风'}</span>
        </header>

        <div className="s2-status" data-testid="status" data-phase={phase}>
          {statusText}
        </div>

        <div className="s2-pet-area" data-testid="level" data-level={level.toFixed(3)}>
          {rings}
          <div
            className="s2-pet-wrap"
            onPointerDown={handlePetPointerDown}
            onPointerUp={releaseHold}
            onPointerCancel={releaseHold}
            onPointerLeave={releaseHold}
          >
            <SpikePet mood={phase === 'recording' || phase === 'starting' ? 'listening' : 'idle'} />
          </div>
          {(phase === 'recording' || phase === 'starting') && (
            <div className="s2-pill">我在听…</div>
          )}
        </div>

        {uiError && (
          <div className="s2-error" data-testid="error" role="alert">
            <span>{uiError.message}</span>
            {uiError.canOpenSettings && (
              <button
                type="button"
                className="s2-btn s2-btn--small"
                data-testid="open-mic-settings"
                onClick={handleOpenMicSettings}
              >
                打开麦克风设置
              </button>
            )}
          </div>
        )}

        {lastKind === 'too_short' && !result && (
          <div className="s2-error s2-error--soft" data-testid="too-short">
            <span>{TEXT.tooShort}</span>
            {shortDurationMs !== null && (
              <span className="s2-debug">
                （录音 {shortDurationMs}ms &lt; {RECORDING_MIN_MS}ms，判误触，不调 AI）
              </span>
            )}
          </div>
        )}

        {result && shownFeatures && (
          <div
            className="s2-result"
            data-testid="result"
            data-duration={result.durationMs}
            data-rate={shownFeatures.rate}
            data-volume={shownFeatures.volume}
            data-pitch={shownFeatures.pitch_variance}
            data-pause={shownFeatures.pause}
          >
            <div className="s2-row">
              <span className="s2-label">录音</span>
              <span>
                {(result.durationMs / 1000).toFixed(1)} 秒 · {formatKb(result.wav.length)} · 16kHz
                单声道 16bit
              </span>
            </div>
            <div className="s2-feature-grid">
              <span>
                语速：{RATE_LABEL[shownFeatures.rate]}（{shownFeatures.rate}）
                {asrRate ? ' · ASR校正' : ''}
              </span>
              <span>
                音量：{VOLUME_LABEL[shownFeatures.volume]}（{shownFeatures.volume}）
              </span>
              <span>
                音高起伏：{PITCH_LABEL[shownFeatures.pitch_variance]}（
                {shownFeatures.pitch_variance}）
              </span>
              <span>
                停顿：{PAUSE_LABEL[shownFeatures.pause]}（{shownFeatures.pause}）
              </span>
            </div>
            <div className="s2-row s2-mono">
              <span className="s2-label">原始值</span>
              <span>
                RMS {result.metrics.rmsDbfs} dBFS · 音高CV {result.metrics.pitchCv} · 静音{' '}
                {Math.round(result.metrics.silenceRatio * 100)}%（最长{' '}
                {(result.metrics.longestSilenceMs / 1000).toFixed(1)}s） · 突发{' '}
                {result.metrics.burstRatePerSec}/s
              </span>
            </div>
            <div className="s2-asr" data-testid="asr">
              {asrState.status === 'idle' && <span className="s2-muted">还没上传识别</span>}
              {asrState.status === 'uploading' && <span>正在上传识别…</span>}
              {asrState.status === 'done' && asrState.ok && (
                <>
                  <div>
                    <span className="s2-label">识别</span>「{asrState.text || '（空）'}」
                  </div>
                  <div className="s2-mono">
                    总 {asrTotal}ms（ASR {asrUpstream}ms + 上传/代理 ≈{' '}
                    {Math.max(0, asrTotal - asrUpstream)}ms）· 第 {asrState.attempts} 次
                    {asrState.attempts === 2 ? '（重试 1 次）' : ''}
                  </div>
                  {budgetTag && (
                    <div className={`s2-budget s2-budget--${budgetTag.tone}`}>
                      {budgetTag.label}
                    </div>
                  )}
                </>
              )}
              {asrState.status === 'done' && !asrState.ok && (
                <>
                  <div>{TEXT.asrFailed}</div>
                  <div className="s2-debug">
                    调试：{asrState.errorCode ?? 'unknown'} · 第 {asrState.attempts} 次 · {asrTotal}
                    ms
                  </div>
                </>
              )}
            </div>
            {savedPath && <div className="s2-mono s2-muted">样本已保存：{savedPath}</div>}
          </div>
        )}

        <div className="s2-controls">
          <button
            type="button"
            className="s2-btn s2-btn--primary"
            data-testid="toggle"
            onClick={handleToggle}
            disabled={phase === 'starting' || phase === 'processing'}
          >
            {toggleLabel}
          </button>
          {phase === 'recording' && (
            <button
              type="button"
              className="s2-btn s2-btn--danger"
              data-testid="cancel"
              onClick={() => void cancelRecording()}
            >
              取消
            </button>
          )}
          <button
            type="button"
            className="s2-btn"
            data-testid="upload"
            onClick={uploadCurrent}
            disabled={!result || asrState.status === 'uploading'}
          >
            {asrState.status === 'uploading' ? '识别中…' : '上传识别（测时延）'}
          </button>
          <button
            type="button"
            className="s2-btn"
            data-testid="play"
            onClick={handlePlay}
            disabled={!result}
          >
            试听
          </button>
          <button
            type="button"
            className="s2-btn"
            data-testid="save"
            onClick={handleSave}
            disabled={!result}
          >
            保存样本
          </button>
          <button
            type="button"
            className="s2-btn"
            data-testid="clear"
            onClick={handleClear}
            disabled={!result && lastKind === null && uiError === null}
          >
            清空
          </button>
        </div>

        <footer className="s2-hint">
          按住咕噜 0.4 秒开始、松开结束；或点「竖起耳朵」后说一句再点「说完了」。录音只留在内存。
        </footer>
      </div>
    </div>
  )
}
