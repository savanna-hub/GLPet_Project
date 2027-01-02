import type { BriefingCache, TtsPresetCache, WeatherCache } from './cache/caches'
import type { RateLimiter } from './guard/rateLimit'
import type { ServerConfig } from './lib/env'
import type { Logger } from './lib/logger'
import type { PromptBundle } from './lib/prompts'
import type { Providers } from './providers/types'

/** Hono 环境类型：requestId 在请求中间件中写入，所有响应带 X-Request-Id */
export type AppEnv = { Variables: { requestId: string } }

/** 路由处理上下文（由 createApp 注入；测试可替换 providers / now / limiter / logger） */
export interface AppContext {
  config: ServerConfig
  providers: Providers
  now: () => number
  limiter: RateLimiter
  logger: Logger
  prompts: PromptBundle
  weatherCache: WeatherCache
  briefingCache: BriefingCache
  ttsPresetCache: TtsPresetCache
}
