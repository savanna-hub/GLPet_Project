import { performance } from 'node:perf_hooks'
import { CHAT_UPSTREAM_TIMEOUT_MS } from '@gulu/shared'
import { sleep } from './env'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type LlmErrorKind = 'timeout' | 'http' | 'network' | 'shape'

export interface LlmCallResult {
  ok: boolean
  latencyMs: number
  text: string | null
  errorKind: LlmErrorKind | null
  errorMessage?: string
  usage?: { promptTokens?: number; completionTokens?: number }
}

export interface LlmProvider {
  /** 展示名，例如 dashscope:qwen-plus / mock */
  id: string
  call(messages: ChatMessage[]): Promise<LlmCallResult>
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string | null } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

interface OpenAiCompatibleOptions {
  id: string
  baseUrl: string
  apiKey: string
  model: string
}

/** OpenAI 兼容 chat/completions（百炼 compatible-mode / DeepSeek / 火山方舟） */
export function createOpenAiCompatibleProvider(options: OpenAiCompatibleOptions): LlmProvider {
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`
  return {
    id: options.id,
    async call(messages: ChatMessage[]): Promise<LlmCallResult> {
      const started = performance.now()
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: options.model,
            messages,
            temperature: 0.7,
            max_tokens: 150,
            response_format: { type: 'json_object' },
          }),
          signal: AbortSignal.timeout(CHAT_UPSTREAM_TIMEOUT_MS),
        })
        const latencyMs = performance.now() - started
        if (!response.ok) {
          const body = await response.text().catch(() => '')
          return {
            ok: false,
            latencyMs,
            text: null,
            errorKind: 'http',
            errorMessage: `HTTP ${response.status}: ${body.slice(0, 240)}`,
          }
        }
        const data = (await response.json()) as ChatCompletionResponse
        const text = data.choices?.[0]?.message?.content ?? null
        if (typeof text !== 'string') {
          return {
            ok: false,
            latencyMs,
            text: null,
            errorKind: 'shape',
            errorMessage: 'missing choices[0].message.content',
          }
        }
        return {
          ok: true,
          latencyMs,
          text,
          errorKind: null,
          usage: {
            promptTokens: data.usage?.prompt_tokens,
            completionTokens: data.usage?.completion_tokens,
          },
        }
      } catch (error) {
        const latencyMs = performance.now() - started
        const name = error instanceof Error ? error.name : ''
        const message = error instanceof Error ? error.message : String(error)
        const isTimeout = name === 'TimeoutError' || /timeout|aborted/i.test(message)
        return {
          ok: false,
          latencyMs,
          text: null,
          errorKind: isTimeout ? 'timeout' : 'network',
          errorMessage: message,
        }
      }
    },
  }
}

/** 离线自检用 mock：轮流返回 合规 / 围栏 / 超长 / 尾逗号可修复 / 非 JSON / 违规邀请 样例 */
const MOCK_VARIANTS: string[] = [
  '{"emotion":"tired","confidence":"high","bubbles":["嗯，我听见了。今天辛苦了。"],"action":"approach_comfort","invite":{"type":"breathing","label":"好呀，呼三口气","decline":"先不用"},"memory_write":{"type":"mood_event","summary":"很累，没说原因","intensity":2,"follow_up":true},"severity":"normal"}',
  '```json\n{"emotion":"calm","confidence":"high","bubbles":["那就好，我在呢。"],"action":"nod","invite":null,"memory_write":null,"severity":"normal"}\n```',
  '{"emotion":"low","confidence":"medium","bubbles":["听起来不太好受。","要不要跟我说说？"],"action":"sit_close","invite":{"type":"talk_more","label":"想说说吗","decline":"先不用"},"memory_write":null,"severity":"normal"}',
  '{"emotion":"tired","confidence":"high","bubbles":["嗯，我听见了。今天辛苦了。别太勉强自己，早点休息吧，明天会好一些的。"],"action":"nod","invite":null,"memory_write":null,"severity":"normal"}',
  '{"emotion":"tired","confidence":"high","bubbles":["嗯。","辛苦了。"],"action":"nod","invite":null,"memory_write":null,"severity":"normal",}',
  '今天辛苦了，早点休息吧。',
  '{"emotion":"happy","confidence":"high","bubbles":["真棒呀！"],"action":"wave","invite":{"type":"breathing","label":"好呀","decline":"先不用"},"memory_write":null,"severity":"normal"}',
]

export function createMockProvider(id = 'mock', latencyMs = 25): LlmProvider {
  let callIndex = 0
  return {
    id,
    async call(): Promise<LlmCallResult> {
      const text = MOCK_VARIANTS[callIndex % MOCK_VARIANTS.length] ?? MOCK_VARIANTS[0] ?? ''
      callIndex++
      await sleep(latencyMs)
      return { ok: true, latencyMs, text, errorKind: null }
    },
  }
}

export type ProviderName = 'dashscope' | 'deepseek' | 'volc' | 'mock'

export interface ProviderBuildResult {
  providers: LlmProvider[]
  missing: string[]
}

/** 按 env 构建 provider；逗号分隔的 models 仅作用于 dashscope */
export function buildProviders(
  env: Record<string, string>,
  names: ProviderName[],
  models: string[],
): ProviderBuildResult {
  const providers: LlmProvider[] = []
  const missing: string[] = []
  const dashscopeKey = env['DASHSCOPE_API_KEY'] ?? ''
  const dashscopeBase =
    env['DASHSCOPE_BASE_URL'] ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1'
  const dashscopeModels = models.length > 0 ? models : [env['LLM_MODEL'] || 'qwen-plus']

  for (const name of names) {
    if (name === 'mock') {
      providers.push(createMockProvider())
    } else if (name === 'dashscope') {
      if (!dashscopeKey) {
        missing.push('dashscope (DASHSCOPE_API_KEY)')
        continue
      }
      for (const model of dashscopeModels) {
        providers.push(
          createOpenAiCompatibleProvider({
            id: `dashscope:${model}`,
            baseUrl: dashscopeBase,
            apiKey: dashscopeKey,
            model,
          }),
        )
      }
    } else if (name === 'deepseek') {
      const key = env['DEEPSEEK_API_KEY'] ?? ''
      if (!key) {
        missing.push('deepseek (DEEPSEEK_API_KEY)')
        continue
      }
      const model = env['DEEPSEEK_MODEL'] || 'deepseek-chat'
      providers.push(
        createOpenAiCompatibleProvider({
          id: `deepseek:${model}`,
          baseUrl: 'https://api.deepseek.com',
          apiKey: key,
          model,
        }),
      )
    } else if (name === 'volc') {
      const key = env['VOLC_ARK_API_KEY'] ?? ''
      const model = env['VOLC_ARK_MODEL'] ?? ''
      if (!key || !model) {
        missing.push('volc (VOLC_ARK_API_KEY / VOLC_ARK_MODEL)')
        continue
      }
      providers.push(
        createOpenAiCompatibleProvider({
          id: `volc:${model}`,
          baseUrl: env['VOLC_ARK_BASE_URL'] ?? 'https://ark.cn-beijing.volces.com/api/v3',
          apiKey: key,
          model,
        }),
      )
    }
  }
  return { providers, missing }
}
