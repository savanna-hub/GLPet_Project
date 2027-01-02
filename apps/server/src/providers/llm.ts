import { UpstreamError, toUpstreamError } from '../lib/errors'
import { fallbacks, petLines } from '../lib/content'
import type { LlmCompletionOptions, LlmProvider } from './types'

/**
 * LLM Provider：
 * - DashScope / DeepSeek 走 OpenAI 兼容 chat/completions（实现方案 §2.3 / S3 实测）；
 * - Mock 供测试 / 离线开发（LLM_PROVIDER=mock），确定性返回合法 JSON；
 * - 缺 key 时返回 Unavailable（请求时抛错 → /api/chat 统一 200 兜底 + degraded）。
 */

export function createOpenAiCompatibleLlm(options: {
  id: string
  baseUrl: string
  apiKey: string
  model: string
  fetchImpl?: typeof fetch
}): LlmProvider {
  const fetchImpl = options.fetchImpl ?? fetch
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`
  return {
    id: options.id,
    async complete(system: string, user: string, opts: LlmCompletionOptions): Promise<string> {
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
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            temperature: opts.temperature,
            max_tokens: opts.maxTokens,
            response_format: { type: 'json_object' },
          }),
          signal: opts.signal,
        })
      } catch (error) {
        throw toUpstreamError(error)
      }
      if (!response.ok) {
        throw new UpstreamError('http', `HTTP ${response.status}`)
      }
      let data: { choices?: Array<{ message?: { content?: string | null } }> }
      try {
        data = (await response.json()) as typeof data
      } catch {
        throw new UpstreamError('shape', 'invalid json response')
      }
      const text = data.choices?.[0]?.message?.content
      if (typeof text !== 'string' || text.trim().length === 0) {
        throw new UpstreamError('shape', 'missing message content')
      }
      return text
    },
  }
}

export function createUnavailableLlm(id: string, reason: string): LlmProvider {
  return {
    id,
    complete(): Promise<string> {
      return Promise.reject(new UpstreamError('network', reason))
    },
  }
}

/** 离线 / 测试用确定性 LLM：按输入关键词映射到固定合法输出（不含 meta，由 guard 产出） */
export function createMockLlm(): LlmProvider {
  const defaults = petLines.inviteDefaults
  return {
    id: 'mock',
    complete(_system: string, user: string): Promise<string> {
      let input = user
      try {
        const parsed = JSON.parse(user) as { input?: string }
        if (typeof parsed.input === 'string') input = parsed.input
      } catch {
        // 非 JSON 输入直接按原文匹配
      }
      const reply = (
        emotion: string,
        confidence: string,
        bubbles: string[],
        action: string,
        invite: { type: 'breathing' | 'talk_more'; label: string; decline: string } | null,
        memoryWrite: unknown,
        severity = 'normal',
      ): string =>
        JSON.stringify({
          emotion,
          confidence,
          bubbles,
          action,
          invite,
          memory_write: memoryWrite,
          severity,
        })

      if (/危机|不想活|自杀/.test(input)) {
        return Promise.resolve(reply('unknown', 'low', [], 'none', null, null, 'crisis'))
      }
      if (/累|疲/.test(input)) {
        const entry = fallbacks.items.tired[0]
        return Promise.resolve(
          reply(
            'tired',
            'high',
            entry ? [...entry.bubbles] : ['嗯，我听见了。今天辛苦了。'],
            'approach_comfort',
            { type: 'breathing', label: defaults.defaultLabel, decline: defaults.defaultDecline },
            { type: 'mood_event', summary: '有点累，需要休息', intensity: 2, follow_up: true },
          ),
        )
      }
      if (/难过|低落|伤心/.test(input)) {
        const entry = fallbacks.items.low[0]
        return Promise.resolve(
          reply(
            'low',
            'high',
            entry ? [...entry.bubbles] : ['不用马上好起来，我陪你待一会儿。'],
            'sit_close',
            { type: 'talk_more', label: '想说说吗', decline: '先不用' },
            null,
          ),
        )
      }
      if (/嗯|还行|不知道/.test(input)) {
        return Promise.resolve(
          reply('unknown', 'low', [petLines.reply.lowConfidence], 'head_tilt', null, null),
        )
      }
      const calm = fallbacks.items.calm[0]
      return Promise.resolve(
        reply(
          'calm',
          'high',
          calm ? [...calm.bubbles] : ['嗯，我在听。'],
          calm?.action ?? 'head_tilt',
          null,
          null,
        ),
      )
    },
  }
}
