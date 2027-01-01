import type { HighFrequencyFile } from '@gulu/shared'
import { sha256Hex } from './sha256'

/**
 * CONTENT_VERSION = sha256(version + items) 前 8 位（实现方案 §3.12 / CLAUDE.md）。
 * 用于预设 TTS 缓存键（/api/tts/preset?v=<CONTENT_VERSION>）失效；
 * 变更 TTS_MODEL / TTS_VOICE 时必须递增 high-frequency.json 的 version。
 * 序列化口径固定为 `${version}|${JSON.stringify(items)}`（items 顺序敏感）。
 */
export function computeContentVersion(
  highFrequency: Pick<HighFrequencyFile, 'version' | 'items'>,
): string {
  const payload = `${highFrequency.version}|${JSON.stringify(highFrequency.items)}`
  return sha256Hex(payload).slice(0, 8)
}
