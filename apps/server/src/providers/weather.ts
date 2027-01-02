import type { WeatherData } from '@gulu/shared'
import { UpstreamError, toUpstreamError } from '../lib/errors'
import type { WeatherProvider } from './types'

/**
 * 天气 Provider（实现方案 §2.3 / §4.2）：Open-Meteo（免 key）+ IP 定位（城市自动）。
 * - ?city= 优先；为空时按请求 IP 定位（代理侧完成，仅返回城市级）；
 * - 上游全部受 AbortSignal 控制；任何失败由 handler 映射为 { weather: null }。
 */
function describeWeatherCode(code: number): string {
  if (code === 0) return '晴'
  if (code === 1 || code === 2) return '多云'
  if (code === 3) return '阴'
  if (code === 45 || code === 48) return '雾'
  if (code >= 51 && code <= 57) return '毛毛雨'
  if (code >= 61 && code <= 67) return '雨'
  if (code >= 71 && code <= 77) return '雪'
  if (code >= 80 && code <= 82) return '阵雨'
  if (code >= 85 && code <= 86) return '阵雪'
  if (code === 95 || code === 96 || code === 99) return '雷阵雨'
  return '多云'
}

function isPrivateIp(ip: string | undefined): boolean {
  if (!ip) return true
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|unknown$)/.test(ip)
}

async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
  signal: AbortSignal,
): Promise<unknown> {
  let response: Response
  try {
    response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } })
  } catch (error) {
    throw toUpstreamError(error)
  }
  if (!response.ok) throw new UpstreamError('http', `HTTP ${response.status}`)
  try {
    return (await response.json()) as unknown
  } catch {
    throw new UpstreamError('shape', 'invalid json')
  }
}

export function createOpenMeteoWeather(
  options: { fetchImpl?: typeof fetch } = {},
): WeatherProvider {
  const fetchImpl = options.fetchImpl ?? fetch
  return {
    id: 'open-meteo',
    async fetchWeather(city: string | null, { signal, clientIp }): Promise<WeatherData | null> {
      let resolvedCity = city?.trim() ?? ''
      let latitude: number | null = null
      let longitude: number | null = null

      if (resolvedCity.length === 0) {
        // IP 定位（仅城市级；私网 / 未知 IP 直接省略天气）
        if (isPrivateIp(clientIp)) return null
        const geo = (await fetchJson(
          fetchImpl,
          `https://ipwho.is/${encodeURIComponent(clientIp ?? '')}?fields=success,city,latitude,longitude`,
          signal,
        )) as { success?: boolean; city?: string; latitude?: number; longitude?: number }
        if (!geo.success || typeof geo.city !== 'string' || geo.city.length === 0) return null
        resolvedCity = geo.city
        if (typeof geo.latitude === 'number' && typeof geo.longitude === 'number') {
          latitude = geo.latitude
          longitude = geo.longitude
        }
      }

      if (latitude === null || longitude === null) {
        const geocode = (await fetchJson(
          fetchImpl,
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(resolvedCity)}&count=1&language=zh&format=json`,
          signal,
        )) as {
          results?: Array<{ name?: string; latitude?: number; longitude?: number }>
        }
        const first = geocode.results?.[0]
        if (!first || typeof first.latitude !== 'number' || typeof first.longitude !== 'number') {
          return null
        }
        if (typeof first.name === 'string' && first.name.length > 0) resolvedCity = first.name
        latitude = first.latitude
        longitude = first.longitude
      }

      const forecast = (await fetchJson(
        fetchImpl,
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=auto`,
        signal,
      )) as { current?: { temperature_2m?: number; weather_code?: number } }
      const temp = forecast.current?.temperature_2m
      const code = forecast.current?.weather_code
      if (typeof temp !== 'number' || typeof code !== 'number') {
        throw new UpstreamError('shape', 'missing current weather')
      }
      return {
        city: resolvedCity,
        temp_c: Math.round(temp * 10) / 10,
        desc: describeWeatherCode(code),
      }
    },
  }
}

export function createMockWeather(): WeatherProvider {
  return {
    id: 'mock',
    fetchWeather(city: string | null): Promise<WeatherData | null> {
      return Promise.resolve({ city: city ?? '杭州', temp_c: 22, desc: '多云' })
    },
  }
}
