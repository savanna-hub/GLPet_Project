import {
  TTS_PRESET_MEMORY_CACHE_MAX,
  WEATHER_CACHE_TTL_MS,
  type BriefingVideo,
  type WeatherData,
} from '@gulu/shared'

/**
 * 服务端实例内存缓存（实现方案 §4.2）：
 * - 天气：按城市缓存 10 分钟（响应仍 private, no-store，不走 CDN 公共缓存）；
 * - 热门：15 分钟（响应带 s-maxage=900 走 CDN 边缘缓存，实例内存作兜底）；
 * - 预设 TTS：按 presetId + 语速缓存，最多 64 条（热缓存）。
 * 时钟由外部传入（便于测试假时钟推进）。
 */
export class WeatherCache {
  private readonly entries = new Map<string, { value: WeatherData; expiresAt: number }>()

  constructor(private readonly ttlMs: number = WEATHER_CACHE_TTL_MS) {}

  get(key: string, now: number): WeatherData | null {
    const entry = this.entries.get(key)
    if (!entry) return null
    if (entry.expiresAt <= now) {
      this.entries.delete(key)
      return null
    }
    return entry.value
  }

  set(key: string, value: WeatherData, now: number): void {
    this.entries.set(key, { value, expiresAt: now + this.ttlMs })
  }

  clear(): void {
    this.entries.clear()
  }
}

export class BriefingCache {
  private entry: { value: BriefingVideo[]; expiresAt: number } | null = null

  constructor(private readonly ttlMs: number) {}

  get(now: number): BriefingVideo[] | null {
    if (!this.entry) return null
    if (this.entry.expiresAt <= now) {
      this.entry = null
      return null
    }
    return this.entry.value
  }

  set(value: BriefingVideo[], now: number): void {
    this.entry = { value, expiresAt: now + this.ttlMs }
  }

  clear(): void {
    this.entry = null
  }
}

export interface CachedAudio {
  audio: Uint8Array
  contentType: string
}

export class TtsPresetCache {
  private readonly entries = new Map<string, CachedAudio>()

  constructor(private readonly maxEntries: number = TTS_PRESET_MEMORY_CACHE_MAX) {}

  get(key: string): CachedAudio | null {
    return this.entries.get(key) ?? null
  }

  set(key: string, value: CachedAudio): void {
    if (this.entries.has(key)) this.entries.delete(key)
    this.entries.set(key, value)
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
  }

  clear(): void {
    this.entries.clear()
  }
}
