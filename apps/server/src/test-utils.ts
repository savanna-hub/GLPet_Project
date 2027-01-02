import type { WeatherData } from '@gulu/shared'
import { createApp } from './app'
import { loadConfig, type ServerConfig } from './lib/env'
import type { LogValue, Logger } from './lib/logger'
import type { Providers } from './providers/types'
import type { AsrResult, BilibiliRawVideo } from './providers/types'

/** 测试用日志捕获（断言日志不含原文/模型输出） */
export class SpyLogger implements Logger {
  lines: Array<{ level: string; event: string; fields: Record<string, LogValue | undefined> }> = []

  info(event: string, fields?: Record<string, LogValue>): void {
    this.lines.push({ level: 'info', event, fields: fields ?? {} })
  }

  warn(event: string, fields?: Record<string, LogValue>): void {
    this.lines.push({ level: 'warn', event, fields: fields ?? {} })
  }

  error(event: string, fields?: Record<string, LogValue>): void {
    this.lines.push({ level: 'error', event, fields: fields ?? {} })
  }

  text(): string {
    return JSON.stringify(this.lines)
  }
}

export interface HarnessCalls {
  llm: number
  asr: number
  tts: Array<{ text: string; rate: number }>
  weather: Array<{ city: string | null; ip: string | undefined }>
  bilibili: number
  llmSystem: string[]
  llmUser: string[]
}

export interface HarnessState {
  llmImpl: (system: string, user: string) => Promise<string>
  asrImpl: () => Promise<AsrResult>
  ttsImpl: (text: string, rate: number) => Promise<{ audio: Uint8Array; contentType: string }>
  weatherImpl: (city: string | null, ip: string | undefined) => Promise<WeatherData | null>
  bilibiliImpl: () => Promise<BilibiliRawVideo[]>
}

export interface Harness {
  app: ReturnType<typeof createApp>
  config: ServerConfig
  providers: Providers
  logger: SpyLogger
  calls: HarnessCalls
  state: HarnessState
  clock: { now(): number; advance(ms: number): void }
}

export const VALID_MODEL_OUTPUT = JSON.stringify({
  emotion: 'calm',
  confidence: 'high',
  bubbles: ['嗯，我在听。'],
  action: 'head_tilt',
  invite: null,
  memory_write: null,
  severity: 'normal',
})

export const MOCK_SYSTEM_PROMPT = 'SYSTEM PROMPT (test)'

export function createHarness(
  options: { limits?: Partial<ServerConfig['limits']>; startAt?: number } = {},
): Harness {
  let current = options.startAt ?? new Date(2027, 0, 2, 12, 0, 0).getTime()
  const clock = {
    now: () => current,
    advance(ms: number) {
      current += ms
    },
  }

  const calls: HarnessCalls = {
    llm: 0,
    asr: 0,
    tts: [],
    weather: [],
    bilibili: 0,
    llmSystem: [],
    llmUser: [],
  }

  const state: HarnessState = {
    llmImpl: () => Promise.resolve(VALID_MODEL_OUTPUT),
    asrImpl: () => Promise.resolve({ text: '今天真的好累啊', confidence: null, words: null }),
    ttsImpl: () =>
      Promise.resolve({
        audio: new Uint8Array([0x49, 0x44, 0x33, 0x01]),
        contentType: 'audio/mpeg',
      }),
    weatherImpl: (city) => Promise.resolve({ city: city ?? '杭州', temp_c: 21.5, desc: '晴' }),
    bilibiliImpl: () =>
      Promise.resolve([
        {
          bvid: 'BVallowed',
          title: '一只越狱失败的猫猫搞笑合集',
          owner: '咕噜',
          tname: '动物圈',
          desc: '萌宠日常',
        },
        { bvid: 'BVblocked', title: '战争历史纪录片', owner: '某人', tname: '知识', desc: '战争' },
        { bvid: 'BVneutral', title: '随手拍的一段画面', owner: '某人', tname: '生活', desc: '' },
      ]),
  }

  const providers: Providers = {
    llm: {
      id: 'fake-llm',
      complete(system, user) {
        calls.llm += 1
        calls.llmSystem.push(system)
        calls.llmUser.push(user)
        return state.llmImpl(system, user)
      },
    },
    asr: {
      id: 'fake-asr',
      transcribe() {
        calls.asr += 1
        return state.asrImpl()
      },
    },
    tts: {
      id: 'fake-tts',
      synthesize(text, opts) {
        calls.tts.push({ text, rate: opts.rate })
        return state.ttsImpl(text, opts.rate)
      },
    },
    weather: {
      id: 'fake-weather',
      fetchWeather(city, opts) {
        calls.weather.push({ city, ip: opts.clientIp })
        return state.weatherImpl(city, opts.clientIp)
      },
    },
    bilibili: {
      id: 'fake-bilibili',
      fetchPopular() {
        calls.bilibili += 1
        return state.bilibiliImpl()
      },
    },
  }

  const config = loadConfig({
    ALLOWED_ORIGINS: 'http://localhost:5173',
    LLM_PROVIDER: 'mock',
    ASR_PROVIDER: 'mock',
    TTS_PROVIDER: 'mock',
  })
  config.limits = { ...config.limits, ...options.limits }

  const logger = new SpyLogger()
  const app = createApp({
    config,
    providers,
    now: clock.now,
    logger,
    prompts: { version: 'chat.v1', persona: 'persona', chat: 'chat', system: MOCK_SYSTEM_PROMPT },
  })
  return { app, config, providers, logger, calls, state, clock }
}

export function makeChatBody(
  overrides: { input?: string; emotion_hint?: string | null; scene?: string } = {},
): Record<string, unknown> {
  return {
    input: overrides.input ?? '今天有点累',
    acoustic: { rate: 'slow', volume: 'low', pitch_variance: 'low', pause: 'long' },
    emotion_hint: overrides.emotion_hint ?? null,
    scene: overrides.scene ?? 'emotion_reply',
    client_version: '0.1.0',
    context: {
      time: '23:12',
      weekday: '周五',
      foreground_category: 'work',
      relationship_days: 3,
      nickname: '',
      memories: [],
      recent_turns: [],
    },
  }
}

export function postJson(
  app: Harness['app'],
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return Promise.resolve(
    app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  )
}

/** 构造一个带合法 RIFF/WAVE 头的假 WAV 字节 */
export function fakeWav(payload = 'mock-audio'): Uint8Array {
  const body = new TextEncoder().encode(payload)
  const out = new Uint8Array(44 + body.byteLength)
  out.set(new TextEncoder().encode('RIFF'), 0)
  out.set(new TextEncoder().encode('WAVE'), 8)
  out.set(body, 44)
  return out
}

export function wavForm(wav: Uint8Array, fields: Record<string, string> = {}): FormData {
  const form = new FormData()
  form.set('audio', new File([new Uint8Array(wav)], 'voice.wav', { type: 'audio/wav' }))
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  return form
}
