import { UpstreamError, toUpstreamError } from '../lib/errors'
import type { AsrProvider, AsrResult } from './types'

/**
 * ASR Provider（S3 定稿：qwen3-asr-flash，OpenAI 兼容 chat/completions + input_audio data URI）。
 * 注意：qwen3-asr-flash 不返回 confidence 与词级时间戳 → 契约 confidence/words 固定为 null（实现方案 §4.2）。
 */
export function createDashScopeAsr(options: {
  id: string
  baseUrl: string
  apiKey: string
  model: string
  fetchImpl?: typeof fetch
}): AsrProvider {
  const fetchImpl = options.fetchImpl ?? fetch
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`
  return {
    id: options.id,
    async transcribe(wav, { signal, language }): Promise<AsrResult> {
      const dataUri = `data:audio/wav;base64,${Buffer.from(wav).toString('base64')}`
      let response: Response
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: options.model,
            stream: false,
            messages: [
              {
                role: 'user',
                content: [{ type: 'input_audio', input_audio: { data: dataUri } }],
              },
            ],
            asr_options: { language, enable_itn: false },
          }),
          signal,
        })
      } catch (error) {
        throw toUpstreamError(error)
      }
      if (!response.ok) throw new UpstreamError('http', `HTTP ${response.status}`)
      let data: { choices?: Array<{ message?: { content?: string | null } }> }
      try {
        data = (await response.json()) as typeof data
      } catch {
        throw new UpstreamError('shape', 'invalid json response')
      }
      const text = data.choices?.[0]?.message?.content
      if (typeof text !== 'string') throw new UpstreamError('shape', 'missing transcription')
      return { text, confidence: null, words: null }
    },
  }
}

export function createUnavailableAsr(id: string, reason: string): AsrProvider {
  return {
    id,
    transcribe(): Promise<AsrResult> {
      return Promise.reject(new UpstreamError('network', reason))
    },
  }
}

export function createMockAsr(): AsrProvider {
  return {
    id: 'mock',
    transcribe(): Promise<AsrResult> {
      return Promise.resolve({ text: '今天真的好累啊', confidence: null, words: null })
    },
  }
}
