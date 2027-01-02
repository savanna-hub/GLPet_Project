import type { ServerConfig } from '../lib/env'
import { createDashScopeAsr, createMockAsr, createUnavailableAsr } from './asr'
import { createBilibiliPopular } from './bilibili'
import { createMockLlm, createOpenAiCompatibleLlm, createUnavailableLlm } from './llm'
import { createDashScopeTts, createMockTts, createUnavailableTts } from './tts'
import { createMockWeather, createOpenMeteoWeather } from './weather'
import type { Providers } from './types'

/**
 * 按配置组装 Provider（环境变量决定主选/备选/Mock；所有 key 仅存在于服务端）。
 * 缺 key 时不崩溃：对应 Provider 请求时抛错，由路由降级（/api/chat 统一 200 兜底；
 * /api/asr、/api/tts 返回 502；/api/weather、/api/briefing 返回空数据）。
 */
export function buildProviders(
  config: ServerConfig,
  options: { fetchImpl?: typeof fetch } = {},
): Providers {
  const fetchImpl = options.fetchImpl
  const llm =
    config.llm.provider === 'mock'
      ? createMockLlm()
      : config.llm.provider === 'deepseek'
        ? config.deepseek.apiKey
          ? createOpenAiCompatibleLlm({
              id: `deepseek:${config.deepseek.model}`,
              baseUrl: config.deepseek.baseUrl,
              apiKey: config.deepseek.apiKey,
              model: config.deepseek.model,
              fetchImpl,
            })
          : createUnavailableLlm('deepseek', 'missing DEEPSEEK_API_KEY')
        : config.llm.apiKey
          ? createOpenAiCompatibleLlm({
              id: `dashscope:${config.llm.model}`,
              baseUrl: config.llm.baseUrl,
              apiKey: config.llm.apiKey,
              model: config.llm.model,
              fetchImpl,
            })
          : createUnavailableLlm('dashscope', 'missing DASHSCOPE_API_KEY')

  const asr =
    config.asr.provider === 'mock'
      ? createMockAsr()
      : config.asr.apiKey
        ? createDashScopeAsr({
            id: `dashscope:${config.asr.model}`,
            baseUrl: config.asr.baseUrl,
            apiKey: config.asr.apiKey,
            model: config.asr.model,
            fetchImpl,
          })
        : createUnavailableAsr('dashscope', 'missing DASHSCOPE_API_KEY')

  const tts =
    config.tts.provider === 'mock'
      ? createMockTts()
      : config.tts.apiKey
        ? createDashScopeTts({
            id: `dashscope:${config.tts.model}`,
            endpoint: config.tts.endpoint,
            apiKey: config.tts.apiKey,
            model: config.tts.model,
            voice: config.tts.voice,
            fetchImpl,
          })
        : createUnavailableTts('dashscope', 'missing DASHSCOPE_API_KEY')

  // QWeather 为备选未实现（MVP 以免 key 的 Open-Meteo 为主），配置 qweather 时回落 Open-Meteo
  const weather =
    config.weather.provider === 'mock' ? createMockWeather() : createOpenMeteoWeather({ fetchImpl })

  const bilibili = createBilibiliPopular({ fetchImpl })

  return { llm, asr, tts, weather, bilibili }
}

export type {
  AsrProvider,
  BilibiliProvider,
  BilibiliRawVideo,
  LlmProvider,
  Providers,
  TtsProvider,
  WeatherProvider,
} from './types'
