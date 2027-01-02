import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { TTS_PRESET_MEMORY_CACHE_MAX, WEATHER_CACHE_TTL_MS } from '@gulu/shared'
import { BriefingCache, TtsPresetCache, WeatherCache } from './cache/caches'
import type { AppContext, AppEnv } from './context'
import { createMemoryRateLimiter, type RateLimiter } from './guard/rateLimit'
import { handleAsr } from './handlers/asr'
import { handleBriefing } from './handlers/briefing'
import { handleChat } from './handlers/chat'
import { handleTts } from './handlers/tts'
import { handleTtsPreset } from './handlers/ttsPreset'
import { handleWeather } from './handlers/weather'
import { loadConfig, type ServerConfig } from './lib/env'
import { ApiError, errorBody } from './lib/errors'
import { createLogger, type Logger } from './lib/logger'
import { loadPrompts, type PromptBundle } from './lib/prompts'
import { buildProviders, type Providers } from './providers'

/**
 * 咕噜轻量代理服务（实现方案 §4）：
 * 路由：POST /api/chat、POST /api/asr、POST /api/tts、GET /api/tts/preset、GET /api/weather、
 *       GET /api/briefing、GET /api/health；统一错误体、X-Request-Id、白名单 CORS、分路由限流。
 * 无状态、不保存任何用户数据；API key 只存在服务端环境变量；日志只记白名单字段，不记原文。
 * 同一份 Hono 应用既跑本地 Node（dev.ts）也被阿里云 FC 适配器（fc.ts）调用。
 */

export const SERVER_VERSION = '0.2.0'

const HELLO_HTML = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>咕噜服务端 · 在线</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fff9f0; color: #4a3f35; font-family: 'Microsoft YaHei', system-ui, sans-serif; }
      main { max-width: 420px; padding: 32px; text-align: center; }
      h1 { margin: 0 0 8px; font-size: 24px; }
      p { margin: 6px 0; line-height: 1.7; color: #7a6b5c; }
      #status, #mic { margin-top: 12px; padding: 12px 16px; border-radius: 16px; background: #fffdf8; border: 1px solid #eadfcf; font-weight: 600; color: #4a3f35; }
      #mic { margin-top: 8px; font-weight: 500; font-size: 14px; }
      a { color: #9a5b4a; }
    </style>
  </head>
  <body>
    <main>
      <h1>咕噜（Gulu）服务端</h1>
      <p>这里只做 AI 能力转发，不保存任何对话或记忆。</p>
      <div id="status">正在检查状态…</div>
      <div id="mic">正在检查 HTTPS / 麦克风条件…</div>
      <p><a href="/api/health">/api/health</a></p>
    </main>
    <script>
      fetch('/api/health')
        .then((r) => r.json())
        .then((d) => { document.getElementById('status').textContent = '运行正常 · v' + d.version + ' · ' + d.runtime + (d.region ? ' · ' + d.region : ''); })
        .catch(() => { document.getElementById('status').textContent = '健康检查失败'; });
      var micOk = window.isSecureContext && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      document.getElementById('mic').textContent = 'Web 麦克风可用（HTTPS 安全上下文）：' + (micOk ? '是' : '否');
    </script>
  </body>
</html>
`

export interface CreateAppOptions {
  config?: ServerConfig
  providers?: Providers
  now?: () => number
  limiter?: RateLimiter
  logger?: Logger
  prompts?: PromptBundle
  weatherCache?: WeatherCache
  briefingCache?: BriefingCache
  ttsPresetCache?: TtsPresetCache
}

export function createApp(options: CreateAppOptions = {}): Hono<AppEnv> {
  const config = options.config ?? loadConfig()
  const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST !== undefined
  const logger =
    options.logger ?? createLogger(config.logLevel, isTest ? () => undefined : undefined)
  const now = options.now ?? (() => Date.now())
  const ctx: AppContext = {
    config,
    providers: options.providers ?? buildProviders(config),
    now,
    limiter: options.limiter ?? createMemoryRateLimiter(),
    logger,
    prompts: options.prompts ?? loadPrompts(),
    weatherCache: options.weatherCache ?? new WeatherCache(WEATHER_CACHE_TTL_MS),
    briefingCache: options.briefingCache ?? new BriefingCache(config.bilibili.cacheTtlMs),
    ttsPresetCache: options.ttsPresetCache ?? new TtsPresetCache(TTS_PRESET_MEMORY_CACHE_MAX),
  }

  const app = new Hono<AppEnv>()

  // CORS：仅放行白名单来源（实现方案 §3.11）
  app.use('*', async (c, next) => {
    const origin = c.req.header('origin')
    if (origin && config.allowedOrigins.includes(origin)) {
      c.header('Access-Control-Allow-Origin', origin)
      c.header('Vary', 'Origin')
      c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      c.header('Access-Control-Allow-Headers', 'content-type, x-gulu-client, x-gulu-session')
      c.header('Access-Control-Expose-Headers', 'x-request-id')
    }
    if (c.req.method === 'OPTIONS') {
      return c.body(null, 204)
    }
    await next()
  })

  // 统一请求 ID 与一行结构化日志（只记方法 / 路径 / 状态 / 耗时；不记请求体与查询参数）
  app.use('*', async (c, next) => {
    const requestId = randomUUID()
    c.set('requestId', requestId)
    const started = performance.now()
    try {
      await next()
    } finally {
      c.header('X-Request-Id', requestId)
      const path = new URL(c.req.url).pathname
      logger.info('request', {
        method: c.req.method,
        path,
        status: c.res?.status ?? 500,
        ms: Math.round(performance.now() - started),
        requestId: requestId.slice(0, 8),
      })
    }
  })

  app.get('/', (c) => c.html(HELLO_HTML))

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      service: 'gulu-server',
      version: SERVER_VERSION,
      runtime: process.env['FC_FUNCTION_NAME'] ? 'aliyun-fc' : 'node',
      region: process.env['FC_REGION'] ?? null,
      time: new Date(ctx.now()).toISOString(),
    }),
  )

  app.post('/api/chat', (c) => handleChat(c, ctx))
  app.post('/api/asr', (c) => handleAsr(c, ctx))
  app.post('/api/tts', (c) => handleTts(c, ctx))
  app.get('/api/tts/preset', (c) => handleTtsPreset(c, ctx))
  app.get('/api/weather', (c) => handleWeather(c, ctx))
  app.get('/api/briefing', (c) => handleBriefing(c, ctx))

  app.notFound((c) => {
    const requestId = c.get('requestId') ?? ''
    c.header('X-Request-Id', requestId)
    return c.json(errorBody('BAD_REQUEST', 'not found', requestId), 404)
  })

  app.onError((error, c) => {
    const requestId = c.get('requestId') ?? ''
    c.header('X-Request-Id', requestId)
    if (error instanceof ApiError) {
      for (const [key, value] of Object.entries(error.headers)) c.header(key, value)
      logger.warn('error', {
        requestId: requestId.slice(0, 8),
        code: error.code,
        status: error.status,
      })
      return c.json(
        errorBody(error.code, error.message, requestId),
        error.status as ContentfulStatusCode,
      )
    }
    logger.error('error', {
      requestId: requestId.slice(0, 8),
      name: error instanceof Error ? error.name : 'unknown',
    })
    return c.json(errorBody('INTERNAL', 'internal error', requestId), 500)
  })

  return app
}

/** 默认单例（dev.ts / fc.ts / 既有测试使用） */
export const app = createApp()
