import { UpstreamError, toUpstreamError } from '../lib/errors'
import type { TtsProvider } from './types'

/**
 * TTS Provider（S3 定稿：cosyvoice-v3-flash + 音色设计 gulu10；DashScope HTTP 非流式两步）。
 * 1) POST SpeechSynthesizer → output.audio.url；2) 下载音频字节。
 * 语速 rate 为倍率数字（slow=0.9 / normal=1.0 / fast=1.1），pitch=1.0，无 instruction（gulu10 原版默认参数）。
 */
export function createDashScopeTts(options: {
  id: string
  endpoint: string
  apiKey: string
  model: string
  voice: string
  fetchImpl?: typeof fetch
}): TtsProvider {
  const fetchImpl = options.fetchImpl ?? fetch
  return {
    id: options.id,
    async synthesize(text, { signal, rate, format }) {
      let response: Response
      try {
        response = await fetchImpl(options.endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: options.model,
            input: {
              text,
              voice: options.voice,
              format,
              sample_rate: 24000,
              rate,
              pitch: 1.0,
            },
          }),
          signal,
        })
      } catch (error) {
        throw toUpstreamError(error)
      }
      if (!response.ok) throw new UpstreamError('http', `HTTP ${response.status}`)
      let data: { output?: { audio?: { url?: string } } }
      try {
        data = (await response.json()) as typeof data
      } catch {
        throw new UpstreamError('shape', 'invalid json response')
      }
      const url = data.output?.audio?.url
      if (typeof url !== 'string' || url.length === 0) {
        throw new UpstreamError('shape', 'missing audio url')
      }
      let audioResponse: Response
      try {
        audioResponse = await fetchImpl(url, { signal })
      } catch (error) {
        throw toUpstreamError(error)
      }
      if (!audioResponse.ok) throw new UpstreamError('http', `audio HTTP ${audioResponse.status}`)
      const audio = new Uint8Array(await audioResponse.arrayBuffer())
      if (audio.byteLength === 0) throw new UpstreamError('shape', 'empty audio')
      return { audio, contentType: 'audio/mpeg' }
    },
  }
}

export function createUnavailableTts(id: string, reason: string): TtsProvider {
  return {
    id,
    synthesize(): Promise<{ audio: Uint8Array; contentType: string }> {
      return Promise.reject(new UpstreamError('network', reason))
    },
  }
}

/** 离线 / 测试用 TTS：返回固定字节的占位 mp3（不含真实音频内容） */
export function createMockTts(): TtsProvider {
  const payload = new TextEncoder().encode('ID3mock-mp3-audio')
  return {
    id: 'mock',
    synthesize(): Promise<{ audio: Uint8Array; contentType: string }> {
      return Promise.resolve({ audio: payload, contentType: 'audio/mpeg' })
    },
  }
}
