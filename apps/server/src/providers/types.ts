import type { BriefingVideo, WeatherData } from '@gulu/shared'

/** Provider 适配层接口（实现方案 §5 providers/types.ts；主选百炼，可切 DeepSeek / Mock） */
export interface LlmCompletionOptions {
  signal: AbortSignal
  temperature: number
  maxTokens: number
}

export interface LlmProvider {
  readonly id: string
  /** 返回模型原始文本（期望为 JSON 字符串；解析/校验由 guard 流水线负责） */
  complete(system: string, user: string, options: LlmCompletionOptions): Promise<string>
}

export interface AsrResult {
  text: string
  confidence: number | null
  words: null
}

export interface AsrProvider {
  readonly id: string
  transcribe(
    wav: Uint8Array,
    options: { signal: AbortSignal; language: string },
  ): Promise<AsrResult>
}

export interface TtsProvider {
  readonly id: string
  synthesize(
    text: string,
    options: { signal: AbortSignal; rate: number; format: 'mp3' },
  ): Promise<{ audio: Uint8Array; contentType: string }>
}

export interface WeatherProvider {
  readonly id: string
  fetchWeather(
    city: string | null,
    options: { signal: AbortSignal; clientIp?: string },
  ): Promise<WeatherData | null>
}

export interface BilibiliRawVideo {
  bvid: string
  title: string
  owner: string
  tname: string
  desc?: string
}

export interface BilibiliProvider {
  readonly id: string
  fetchPopular(signal: AbortSignal): Promise<BilibiliRawVideo[]>
}

export interface Providers {
  llm: LlmProvider
  asr: AsrProvider
  tts: TtsProvider
  weather: WeatherProvider
  bilibili: BilibiliProvider
}

export type { BriefingVideo, WeatherData }
