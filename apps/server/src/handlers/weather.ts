import type { Context } from 'hono'
import { WEATHER_CITY_MAX_CHARS, WEATHER_UPSTREAM_TIMEOUT_MS, countChars } from '@gulu/shared'
import type { AppContext, AppEnv } from '../context'
import { ApiError } from '../lib/errors'
import { clientIp, enforceRateLimit } from '../lib/request'

/**
 * GET /api/weather?city=（实现方案 §4.2）：
 * - ?city= 优先；为空时按请求 IP 定位（城市级，代理侧完成）；
 * - 天气按城市缓存 10 分钟；任何失败一律 HTTP 200 + { weather: null, fetched_at }；
 * - 响应 `Cache-Control: private, no-store`（按 IP 定位的结果绝不能走 CDN 公共缓存）；
 * - 上游超时 1s（服务端总预算 1.2s）。
 */
export async function handleWeather(c: Context<AppEnv>, ctx: AppContext): Promise<Response> {
  const requestId = c.get('requestId')
  enforceRateLimit(c, ctx.limiter, 'weather', ctx.config.limits.weather, ctx.now())

  const cityRaw = c.req.query('city')
  const city = cityRaw === undefined ? '' : cityRaw.trim()
  if (countChars(city) > WEATHER_CITY_MAX_CHARS) {
    throw new ApiError('BAD_REQUEST', 'city too long')
  }

  const ip = clientIp(c)
  const cacheKey = city.length > 0 ? `city:${city}` : `auto:${ip}`
  const now = ctx.now()
  let weather = ctx.weatherCache.get(cacheKey, now)

  if (!weather) {
    try {
      weather = await ctx.providers.weather.fetchWeather(city.length > 0 ? city : null, {
        signal: AbortSignal.timeout(WEATHER_UPSTREAM_TIMEOUT_MS),
        clientIp: ip,
      })
      if (weather) ctx.weatherCache.set(cacheKey, weather, now)
    } catch {
      weather = null
    }
    ctx.logger.info('weather', {
      requestId: requestId.slice(0, 8),
      ok: weather !== null,
      cached: false,
    })
  }

  c.header('Cache-Control', 'private, no-store')
  return c.json({
    weather: weather ?? null,
    fetched_at: new Date(now).toISOString(),
  })
}
