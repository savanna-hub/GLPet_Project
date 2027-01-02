import {
  ASR_UPSTREAM_TIMEOUT_MS,
  BILIBILI_CACHE_TTL_MS,
  BRIEFING_UPSTREAM_TIMEOUT_MS,
  CHAT_UPSTREAM_TIMEOUT_MS,
  RATE_LIMIT_PER_MIN,
  TTS_UPSTREAM_TIMEOUT_MS,
} from '@gulu/shared'

/**
 * 服务端配置（实现方案 §6.1）：全部从环境变量读取并校验；key 只存在服务端环境变量。
 * 默认值与 S3 定稿 / .env.example 一致：qwen-plus / qwen3-asr-flash / cosyvoice-v3-flash + gulu10。
 */
export const DEFAULT_DASHSCOPE_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1'
export const DEFAULT_TTS_ENDPOINT =
  'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer'
export const DEFAULT_LLM_MODEL = 'qwen-plus'
export const DEFAULT_ASR_MODEL = 'qwen3-asr-flash'
export const DEFAULT_TTS_MODEL = 'cosyvoice-v3-flash'
export const DEFAULT_TTS_VOICE = 'cosyvoice-v3-flash-vd-gulu10-be536148d48f4f58a5914927171d2141'
export const DEFAULT_TTS_RATE = 0.9

export type LlmProviderName = 'dashscope' | 'deepseek' | 'mock'
export type AsrProviderName = 'dashscope' | 'mock'
export type TtsProviderName = 'dashscope' | 'mock'
export type WeatherProviderName = 'open-meteo' | 'qweather' | 'mock'

export interface ServerConfig {
  llm: {
    provider: LlmProviderName
    apiKey: string
    model: string
    temperature: number
    maxTokens: number
    timeoutMs: number
    baseUrl: string
  }
  deepseek: { apiKey: string; model: string; baseUrl: string }
  asr: {
    provider: AsrProviderName
    apiKey: string
    model: string
    timeoutMs: number
    baseUrl: string
  }
  tts: {
    provider: TtsProviderName
    apiKey: string
    model: string
    voice: string
    defaultRate: number
    timeoutMs: number
    endpoint: string
  }
  weather: { provider: WeatherProviderName; apiKey: string }
  bilibili: { cacheTtlMs: number; timeoutMs: number }
  limits: Record<'chat' | 'asr' | 'tts' | 'ttsPreset' | 'weather' | 'briefing', number>
  allowedOrigins: string[]
  logLevel: 'info' | 'warn' | 'error'
}

function str(env: Record<string, string | undefined>, key: string, fallback = ''): string {
  const value = env[key]
  return value === undefined || value.trim() === '' ? fallback : value.trim()
}

function num(env: Record<string, string | undefined>, key: string, fallback: number): number {
  const raw = env[key]
  if (raw === undefined || raw.trim() === '') return fallback
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function pick<T extends string>(
  env: Record<string, string | undefined>,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = str(env, key, fallback).toLowerCase()
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const dashscopeKey = str(env, 'DASHSCOPE_API_KEY')
  const dashscopeBaseUrl = str(env, 'DASHSCOPE_BASE_URL', DEFAULT_DASHSCOPE_BASE_URL)
  const logLevel = pick(env, 'LOG_LEVEL', ['info', 'warn', 'error'] as const, 'info')
  return {
    llm: {
      provider: pick(env, 'LLM_PROVIDER', ['dashscope', 'deepseek', 'mock'] as const, 'dashscope'),
      apiKey: dashscopeKey,
      model: str(env, 'LLM_MODEL', DEFAULT_LLM_MODEL),
      temperature: num(env, 'LLM_TEMPERATURE', 0.7),
      maxTokens: Math.round(num(env, 'LLM_MAX_TOKENS', 150)),
      timeoutMs: num(env, 'LLM_TIMEOUT_MS', CHAT_UPSTREAM_TIMEOUT_MS),
      baseUrl: dashscopeBaseUrl,
    },
    deepseek: {
      apiKey: str(env, 'DEEPSEEK_API_KEY'),
      model: str(env, 'DEEPSEEK_MODEL', 'deepseek-chat'),
      baseUrl: str(env, 'DEEPSEEK_BASE_URL', DEFAULT_DEEPSEEK_BASE_URL),
    },
    asr: {
      provider: pick(env, 'ASR_PROVIDER', ['dashscope', 'mock'] as const, 'dashscope'),
      apiKey: dashscopeKey,
      model: str(env, 'ASR_MODEL', DEFAULT_ASR_MODEL),
      timeoutMs: num(env, 'ASR_TIMEOUT_MS', ASR_UPSTREAM_TIMEOUT_MS),
      baseUrl: dashscopeBaseUrl,
    },
    tts: {
      provider: pick(env, 'TTS_PROVIDER', ['dashscope', 'mock'] as const, 'dashscope'),
      apiKey: dashscopeKey,
      model: str(env, 'TTS_MODEL', DEFAULT_TTS_MODEL),
      voice: str(env, 'TTS_VOICE', DEFAULT_TTS_VOICE),
      defaultRate: num(env, 'TTS_DEFAULT_RATE', DEFAULT_TTS_RATE),
      timeoutMs: num(env, 'TTS_TIMEOUT_MS', TTS_UPSTREAM_TIMEOUT_MS),
      endpoint: str(env, 'DASHSCOPE_TTS_URL', DEFAULT_TTS_ENDPOINT),
    },
    weather: {
      provider: pick(
        env,
        'WEATHER_PROVIDER',
        ['open-meteo', 'qweather', 'mock'] as const,
        'open-meteo',
      ),
      apiKey: str(env, 'WEATHER_API_KEY'),
    },
    bilibili: {
      cacheTtlMs: num(env, 'BILIBILI_CACHE_TTL_MS', BILIBILI_CACHE_TTL_MS),
      timeoutMs: BRIEFING_UPSTREAM_TIMEOUT_MS,
    },
    limits: {
      chat: Math.round(num(env, 'RATE_LIMIT_CHAT_PER_MIN', RATE_LIMIT_PER_MIN.chat)),
      asr: Math.round(num(env, 'RATE_LIMIT_ASR_PER_MIN', RATE_LIMIT_PER_MIN.asr)),
      tts: Math.round(num(env, 'RATE_LIMIT_TTS_PER_MIN', RATE_LIMIT_PER_MIN.tts)),
      ttsPreset: Math.round(
        num(env, 'RATE_LIMIT_TTS_PRESET_PER_MIN', RATE_LIMIT_PER_MIN.ttsPreset),
      ),
      weather: Math.round(num(env, 'RATE_LIMIT_WEATHER_PER_MIN', RATE_LIMIT_PER_MIN.weather)),
      briefing: Math.round(num(env, 'RATE_LIMIT_BRIEFING_PER_MIN', RATE_LIMIT_PER_MIN.briefing)),
    },
    allowedOrigins: str(env, 'ALLOWED_ORIGINS', 'http://localhost:5173')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
    logLevel,
  }
}

/** 语速档位 → 倍率（实现方案 §4.2：slow=0.9 / normal=1.0 / fast=1.1） */
export function ttsRateMultiplier(
  rate: 'slow' | 'normal' | 'fast' | undefined,
  defaultRate: number,
): number {
  if (rate === 'slow') return 0.9
  if (rate === 'normal') return 1.0
  if (rate === 'fast') return 1.1
  return defaultRate
}
