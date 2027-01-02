import { describe, expect, it } from 'vitest'
import { loadConfig } from '../lib/env'
import { UpstreamError } from '../lib/errors'
import { loadPrompts } from '../lib/prompts'
import { createDashScopeAsr } from './asr'
import { filterBilibiliVideos } from './bilibili'
import { buildProviders } from './index'
import { createOpenAiCompatibleLlm } from './llm'
import { createDashScopeTts } from './tts'

interface Captured {
  url: string
  init: RequestInit | undefined
}

function fakeFetch(
  handler: (url: string, init: RequestInit | undefined) => Response | Promise<Response>,
  captured: Captured[] = [],
): typeof fetch {
  return ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    captured.push({ url, init })
    return Promise.resolve(handler(url, init))
  }) as typeof fetch
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const signal = (): AbortSignal => new AbortController().signal

describe('providers：OpenAI 兼容 LLM（DashScope / DeepSeek）', () => {
  it('请求体与 S3 实测一致（messages / temperature / max_tokens / json_object）；返回 content', async () => {
    const captured: Captured[] = []
    const llm = createOpenAiCompatibleLlm({
      id: 'dashscope:qwen-plus',
      baseUrl: 'https://dashscope.example/v1/',
      apiKey: 'test-key',
      model: 'qwen-plus',
      fetchImpl: fakeFetch(
        () => jsonResponse({ choices: [{ message: { content: '{"emotion":"calm"}' } }] }),
        captured,
      ),
    })
    const text = await llm.complete('SYS', 'USER', {
      signal: signal(),
      temperature: 0.7,
      maxTokens: 150,
    })
    expect(text).toBe('{"emotion":"calm"}')
    expect(captured[0]?.url).toBe('https://dashscope.example/v1/chat/completions')
    const headers = captured[0]?.init?.headers as Record<string, string>
    expect(headers['Authorization']).toBe('Bearer test-key')
    expect(JSON.parse(String(captured[0]?.init?.body))).toEqual({
      model: 'qwen-plus',
      messages: [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'USER' },
      ],
      temperature: 0.7,
      max_tokens: 150,
      response_format: { type: 'json_object' },
    })
  })

  it('非 2xx → UpstreamError(http)；缺 content → UpstreamError(shape)', async () => {
    const failing = createOpenAiCompatibleLlm({
      id: 'x',
      baseUrl: 'https://x.example',
      apiKey: 'k',
      model: 'm',
      fetchImpl: fakeFetch(() => jsonResponse({ error: 'boom' }, 500)),
    })
    await expect(
      failing.complete('s', 'u', { signal: signal(), temperature: 0.7, maxTokens: 150 }),
    ).rejects.toMatchObject({ kind: 'http' })

    const empty = createOpenAiCompatibleLlm({
      id: 'x',
      baseUrl: 'https://x.example',
      apiKey: 'k',
      model: 'm',
      fetchImpl: fakeFetch(() => jsonResponse({ choices: [] })),
    })
    await expect(
      empty.complete('s', 'u', { signal: signal(), temperature: 0.7, maxTokens: 150 }),
    ).rejects.toMatchObject({ kind: 'shape' })
  })

  it('注入 AbortSignal 超时：fetch 抛 TimeoutError → UpstreamError(timeout)', async () => {
    const timeoutFetch = (() => {
      const error = new Error('The operation was aborted due to timeout')
      error.name = 'TimeoutError'
      return Promise.reject(error)
    }) as unknown as typeof fetch
    const llm = createOpenAiCompatibleLlm({
      id: 'x',
      baseUrl: 'https://x.example',
      apiKey: 'k',
      model: 'm',
      fetchImpl: timeoutFetch,
    })
    await expect(
      llm.complete('s', 'u', { signal: signal(), temperature: 0.7, maxTokens: 150 }),
    ).rejects.toMatchObject({ kind: 'timeout' })
  })
})

describe('providers：DashScope ASR（qwen3-asr-flash input_audio）', () => {
  it('发送 data:audio/wav;base64 与 asr_options；返回 text，confidence/words 为 null', async () => {
    const captured: Captured[] = []
    const asr = createDashScopeAsr({
      id: 'dashscope:qwen3-asr-flash',
      baseUrl: 'https://dashscope.example/v1',
      apiKey: 'k',
      model: 'qwen3-asr-flash',
      fetchImpl: fakeFetch(
        () => jsonResponse({ choices: [{ message: { content: '今天好累' } }] }),
        captured,
      ),
    })
    const result = await asr.transcribe(new Uint8Array([1, 2, 3]), {
      signal: signal(),
      language: 'zh',
    })
    expect(result).toEqual({ text: '今天好累', confidence: null, words: null })
    const body = JSON.parse(String(captured[0]?.init?.body)) as {
      model: string
      stream: boolean
      messages: Array<{
        role: string
        content: Array<{ type: string; input_audio: { data: string } }>
      }>
      asr_options: { language: string; enable_itn: boolean }
    }
    expect(body.model).toBe('qwen3-asr-flash')
    expect(body.stream).toBe(false)
    expect(body.messages[0]?.content[0]?.type).toBe('input_audio')
    expect(body.messages[0]?.content[0]?.input_audio.data).toBe('data:audio/wav;base64,AQID')
    expect(body.asr_options).toEqual({ language: 'zh', enable_itn: false })
  })
})

describe('providers：DashScope TTS（cosyvoice 两步：合成 JSON → 下载音频）', () => {
  it('两步流程与请求体（model/input.voice/rate/format/sample_rate/pitch）', async () => {
    const captured: Captured[] = []
    const tts = createDashScopeTts({
      id: 'dashscope:cosyvoice-v3-flash',
      endpoint: 'https://dashscope.example/tts',
      apiKey: 'k',
      model: 'cosyvoice-v3-flash',
      voice: 'gulu10-voice-id',
      fetchImpl: fakeFetch((url) => {
        if (url === 'https://dashscope.example/tts') {
          return jsonResponse({ output: { audio: { url: 'https://audio.example/a.mp3' } } })
        }
        if (url === 'https://audio.example/a.mp3') {
          return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x07]), { status: 200 })
        }
        return jsonResponse({}, 404)
      }, captured),
    })
    const result = await tts.synthesize('咕噜咕噜…', { signal: signal(), rate: 0.9, format: 'mp3' })
    expect(result.contentType).toBe('audio/mpeg')
    expect(Array.from(result.audio)).toEqual([0x49, 0x44, 0x33, 0x07])
    expect(captured.map((item) => item.url)).toEqual([
      'https://dashscope.example/tts',
      'https://audio.example/a.mp3',
    ])
    expect(JSON.parse(String(captured[0]?.init?.body))).toEqual({
      model: 'cosyvoice-v3-flash',
      input: {
        text: '咕噜咕噜…',
        voice: 'gulu10-voice-id',
        format: 'mp3',
        sample_rate: 24000,
        rate: 0.9,
        pitch: 1.0,
      },
    })
  })

  it('缺少 output.audio.url → UpstreamError(shape)', async () => {
    const tts = createDashScopeTts({
      id: 'x',
      endpoint: 'https://dashscope.example/tts',
      apiKey: 'k',
      model: 'm',
      voice: 'v',
      fetchImpl: fakeFetch(() => jsonResponse({ output: {} })),
    })
    await expect(
      tts.synthesize('你好', { signal: signal(), rate: 0.9, format: 'mp3' }),
    ).rejects.toMatchObject({ kind: 'shape' })
  })
})

describe('providers：buildProviders 按配置选择（mock / 缺 key 降级）', () => {
  it('LLM/ASR/TTS=mock 时返回 mock provider，不触网', async () => {
    const config = loadConfig({
      LLM_PROVIDER: 'mock',
      ASR_PROVIDER: 'mock',
      TTS_PROVIDER: 'mock',
      WEATHER_PROVIDER: 'mock',
    })
    const providers = buildProviders(config)
    expect(providers.llm.id).toBe('mock')
    expect(providers.asr.id).toBe('mock')
    expect(providers.tts.id).toBe('mock')
    expect(providers.weather.id).toBe('mock')
    const text = await providers.llm.complete('s', JSON.stringify({ input: '今天好累' }), {
      signal: signal(),
      temperature: 0.7,
      maxTokens: 150,
    })
    expect(JSON.parse(text)).toMatchObject({ emotion: 'tired', confidence: 'high' })
  })

  it('dashscope 缺 key → 请求时抛 UpstreamError；有 key → 按模型构造 id', async () => {
    const noKey = buildProviders(
      loadConfig({
        LLM_PROVIDER: 'dashscope',
        ASR_PROVIDER: 'dashscope',
        TTS_PROVIDER: 'dashscope',
      }),
    )
    await expect(
      noKey.llm.complete('s', 'u', { signal: signal(), temperature: 0.7, maxTokens: 150 }),
    ).rejects.toBeInstanceOf(UpstreamError)
    await expect(
      noKey.asr.transcribe(new Uint8Array([1]), { signal: signal(), language: 'zh' }),
    ).rejects.toMatchObject({ kind: 'network' })
    await expect(
      noKey.tts.synthesize('hi', { signal: signal(), rate: 0.9, format: 'mp3' }),
    ).rejects.toMatchObject({ kind: 'network' })

    const withKey = buildProviders(
      loadConfig({
        DASHSCOPE_API_KEY: 'test-key',
        LLM_PROVIDER: 'dashscope',
        ASR_PROVIDER: 'dashscope',
        TTS_PROVIDER: 'dashscope',
      }),
      { fetchImpl: fakeFetch(() => jsonResponse({}, 500)) },
    )
    expect(withKey.llm.id).toBe('dashscope:qwen-plus')
    expect(withKey.asr.id).toBe('dashscope:qwen3-asr-flash')
    expect(withKey.tts.id).toBe('dashscope:cosyvoice-v3-flash')
  })
})

describe('providers：bilibili 过滤与 Prompt 加载', () => {
  it('过滤屏蔽词与不相关内容；保留安全分类/关键词', () => {
    const filtered = filterBilibiliVideos([
      { bvid: 'a', title: '猫猫搞笑合集', owner: 'o', tname: '动物圈', desc: '' },
      { bvid: 'b', title: '战争纪录片', owner: 'o', tname: '知识', desc: '' },
      { bvid: 'c', title: '随手拍的一段画面', owner: 'o', tname: '生活', desc: '' },
      { bvid: 'd', title: '三分钟学会做饭', owner: 'o', tname: '美食圈', desc: '美食教程' },
    ])
    expect(filtered.map((video) => video.bvid)).toEqual(['a', 'd'])
    expect(filtered[0]).toEqual({
      bvid: 'a',
      title: '猫猫搞笑合集',
      owner: 'o',
      tname: '动物圈',
      tag: '动物圈',
    })
  })

  it('loadPrompts 读取内容包中的 persona.v1 与 chat.v1（PROMPT_VERSION）', () => {
    const prompts = loadPrompts()
    expect(prompts.version).toBe('chat.v1')
    expect(prompts.persona).toContain('咕噜人设圣经')
    expect(prompts.chat).toContain('PROMPT_VERSION: chat.v1')
    expect(prompts.system).toContain('输出格式')
    expect(prompts.system).toContain('三不原则')
  })
})
