import type {
  AcousticFeatures,
  AsrResponse,
  BriefingResponse,
  ChatRequest,
  ChatResponse,
  Emotion,
  ForegroundCategory,
  Scene,
  TelemetryEvent,
  WeatherResponse,
} from '@gulu/shared'

/**
 * 平台能力端口（实现方案 §3.1 / §3.13）。
 * packages/core 零平台依赖：时间 / 随机 / 网络 / 存储 / 系统能力全部经这些接口注入。
 */

export interface Disposable {
  dispose(): void
}

export interface ClockPort {
  /** 当前时间（epoch ms） */
  now(): number
  setTimeout(fn: () => void, ms: number): Disposable
}

export interface StoragePort {
  /** 读取 data/<name>.json；不存在返回 null */
  read<T = unknown>(name: string): Promise<T | null>
  /** 原子写入 data/<name>.json */
  write<T = unknown>(name: string, data: T): Promise<void>
  /** 追加本地埋点（events/events-YYYY-MM.jsonl） */
  appendEvent(event: TelemetryEvent): Promise<void>
}

export interface RandomPort {
  /** [0, 1) 均匀分布 */
  next(): number
}

/** 前台窗口快照（只含类别，不含标题原文；实现方案 §3.9） */
export interface ForegroundSnapshot {
  category: ForegroundCategory
  sampledAt: number
}

export interface ForegroundPort {
  start(onChange: (snapshot: ForegroundSnapshot) => void): void
  stop(): void
}

/** 系统能力（仅白名单外链，实现方案 §3.11） */
export interface SystemPort {
  openExternal(url: string): Promise<void>
}

/** 音频副作用由 renderer 执行（TTS 播放 / 停止）；core 只发 effect */
export interface AudioPort {
  speak(text: string, priority: 'normal' | 'soft'): Promise<void>
  stop(): void
}

export interface TtsRequest {
  text: string
  rate?: 'slow' | 'normal' | 'fast'
}

/** 代理 API 端口（实现方案 §3.1；W2 接入 ApiClient 实现） */
export interface ApiPort {
  chat(req: ChatRequest, signal: AbortSignal): Promise<ChatResponse>
  asr(audio: ArrayBuffer, signal: AbortSignal): Promise<AsrResponse>
  tts(req: TtsRequest, signal: AbortSignal): Promise<ArrayBuffer>
  weather(city: string | null, signal?: AbortSignal): Promise<WeatherResponse>
  briefing(signal?: AbortSignal): Promise<BriefingResponse>
}

export type { AcousticFeatures, Emotion, Scene }
