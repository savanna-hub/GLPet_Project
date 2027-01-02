import { describe, expect, it } from 'vitest'
import {
  AsrResponseSchema,
  BriefingResponseSchema,
  ChatResponseSchema,
  WeatherResponseSchema,
  countChars,
} from '@gulu/shared'
import { highFrequency } from './lib/content'
import { UpstreamError } from './lib/errors'
import { createHarness, fakeWav, makeChatBody, postJson, wavForm } from './test-utils'

function errorCodeOf(body: unknown): string | undefined {
  return (body as { error?: { code?: string } }).error?.code
}

describe('POST /api/chat（契约 / 危机短路 / 兜底 / 日志）', () => {
  it('正常请求：200 + ChatResponse + no-store + X-Request-Id；日志不含原文与模型输出', async () => {
    const h = createHarness()
    const res = await postJson(h.app, '/api/chat', makeChatBody({ input: '今天好累啊' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
    const body = ChatResponseSchema.parse(await res.json())
    expect(body.meta).toEqual({ degraded: false, repaired: false })
    expect(body.emotion).toBe('calm')
    expect(h.calls.llm).toBe(1)
    expect(h.calls.llmSystem[0]).toBe('SYSTEM PROMPT (test)')
    const sent = JSON.parse(h.calls.llmUser[0] ?? '{}') as Record<string, unknown>
    expect(sent['input']).toBe('今天好累啊')
    expect(sent['scene']).toBe('emotion_reply')
    expect(sent['client_version']).toBe('0.1.0')
    // 日志只记字段，不记原文 / 模型输出
    const logged = h.logger.text()
    expect(logged).not.toContain('今天好累啊')
    expect(logged).not.toContain('嗯，我在听')
    expect(logged).toContain('degraded')
  })

  it('入参校验：缺 input / 非法枚举 / 非 JSON Content-Type → 4xx 统一错误体', async () => {
    const h = createHarness()
    const missing = await postJson(h.app, '/api/chat', { ...makeChatBody(), input: '' })
    expect(missing.status).toBe(400)
    expect(errorCodeOf(await missing.json())).toBe('BAD_REQUEST')

    const badEnum = await postJson(h.app, '/api/chat', {
      ...makeChatBody(),
      acoustic: { rate: 'superfast', volume: 'low', pitch_variance: 'low', pause: 'long' },
    })
    expect(badEnum.status).toBe(400)

    const wrongType = await h.app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify(makeChatBody()),
    })
    expect(wrongType.status).toBe(415)
    expect(errorCodeOf(await wrongType.json())).toBe('UNSUPPORTED_MEDIA')
    expect(h.calls.llm).toBe(0)
  })

  it('input 超过 2000 字截断而非报错', async () => {
    const h = createHarness()
    const longInput = '累'.repeat(2100)
    const res = await postJson(h.app, '/api/chat', makeChatBody({ input: longInput }))
    expect(res.status).toBe(200)
    const sent = JSON.parse(h.calls.llmUser[0] ?? '{}') as { input?: string }
    expect(countChars(sent.input ?? '')).toBe(2000)
  })

  it('服务端危机词短路：命中即 200 + severity=crisis（source=server_keyword），不调用模型', async () => {
    const h = createHarness()
    const res = await postJson(h.app, '/api/chat', makeChatBody({ input: '我不想活了' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = ChatResponseSchema.parse(await res.json())
    expect(body.severity).toBe('crisis')
    expect(body.bubbles).toEqual([])
    expect(body.emotion).toBe('unknown')
    expect(body.meta).toEqual({ degraded: false, repaired: false, source: 'server_keyword' })
    expect(h.calls.llm).toBe(0)
  })

  it('上游超时 / 异常 / 非法 JSON → 一律 HTTP 200 + 兜底 JSON + meta.degraded=true', async () => {
    const h = createHarness()
    h.state.llmImpl = () => Promise.reject(new UpstreamError('timeout', 'llm timeout'))
    const timeout = await postJson(
      h.app,
      '/api/chat',
      makeChatBody({ input: '今天好累', emotion_hint: 'tired' }),
    )
    expect(timeout.status).toBe(200)
    const body = ChatResponseSchema.parse(await timeout.json())
    expect(body.meta.degraded).toBe(true)
    expect(body.emotion).toBe('tired')
    expect(body.invite?.type).toBe('breathing')
    expect(h.logger.text()).toContain('"reason":"timeout"')

    const h2 = createHarness()
    h2.state.llmImpl = () => Promise.resolve('今天辛苦了，早点休息吧。')
    const invalid = await postJson(h2.app, '/api/chat', makeChatBody())
    expect(invalid.status).toBe(200)
    expect(ChatResponseSchema.parse(await invalid.json()).meta.degraded).toBe(true)
  })

  it('限流：超过每分钟次数 → 429 RATE_LIMITED + Retry-After；不同会话分桶独立', async () => {
    const h = createHarness({ limits: { chat: 2 } })
    const headers = { 'x-gulu-session': 'session-a', 'x-forwarded-for': '9.9.9.9' }
    expect((await postJson(h.app, '/api/chat', makeChatBody(), headers)).status).toBe(200)
    expect((await postJson(h.app, '/api/chat', makeChatBody(), headers)).status).toBe(200)
    const blocked = await postJson(h.app, '/api/chat', makeChatBody(), headers)
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toMatch(/^\d+$/)
    const body = (await blocked.json()) as { error: { code: string; requestId: string } }
    expect(body.error.code).toBe('RATE_LIMITED')
    expect(body.error.requestId).toBe(blocked.headers.get('x-request-id'))

    const otherSession = await postJson(h.app, '/api/chat', makeChatBody(), {
      'x-gulu-session': 'session-b',
      'x-forwarded-for': '9.9.9.9',
    })
    expect(otherSession.status).toBe(200)
  })
})

describe('POST /api/asr（multipart / WAV 校验 / 错误映射）', () => {
  it('合法 WAV + mock 识别 → 200 AsrResponse（confidence/words=null）+ no-store', async () => {
    const h = createHarness()
    const res = await h.app.request('/api/asr', {
      method: 'POST',
      body: wavForm(fakeWav(), { language: 'zh', duration_ms: '1200' }),
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = AsrResponseSchema.parse(await res.json())
    expect(body.text).toBe('今天真的好累啊')
    expect(body.confidence).toBeNull()
    expect(body.words).toBeNull()
    expect(body.latency_ms).toBeGreaterThanOrEqual(0)
    expect(h.calls.asr).toBe(1)
    // 日志不记录转写文本
    expect(h.logger.text()).not.toContain('今天真的好累啊')
  })

  it('缺少 audio / 非 multipart / 非 WAV / 超时长 → 4xx', async () => {
    const h = createHarness()
    const missing = new FormData()
    missing.set('language', 'zh')
    expect((await h.app.request('/api/asr', { method: 'POST', body: missing })).status).toBe(400)

    const json = await postJson(h.app, '/api/asr', { audio: 'x' })
    expect(json.status).toBe(415)

    const notWav = new FormData()
    notWav.set(
      'audio',
      new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], 'a.wav', {
        type: 'audio/wav',
      }),
    )
    const wrongBytes = await h.app.request('/api/asr', { method: 'POST', body: notWav })
    expect(wrongBytes.status).toBe(415)
    expect(errorCodeOf(await wrongBytes.json())).toBe('UNSUPPORTED_MEDIA')

    const tooLong = await h.app.request('/api/asr', {
      method: 'POST',
      body: wavForm(fakeWav(), { duration_ms: '31000' }),
    })
    expect(tooLong.status).toBe(400)
    expect(h.calls.asr).toBe(0)
  })

  it('音频超过 2MB → 413 PAYLOAD_TOO_LARGE', async () => {
    const h = createHarness()
    const big = new Uint8Array(2 * 1024 * 1024 + 16)
    big.set(new TextEncoder().encode('RIFF'), 0)
    big.set(new TextEncoder().encode('WAVE'), 8)
    const res = await h.app.request('/api/asr', { method: 'POST', body: wavForm(big) })
    expect(res.status).toBe(413)
    expect(errorCodeOf(await res.json())).toBe('PAYLOAD_TOO_LARGE')
  })

  it('上游超时 → 504 UPSTREAM_TIMEOUT；其他异常 → 502 UPSTREAM_ERROR', async () => {
    const h = createHarness()
    h.state.asrImpl = () => Promise.reject(new UpstreamError('timeout', 'asr timeout'))
    const timeout = await h.app.request('/api/asr', { method: 'POST', body: wavForm(fakeWav()) })
    expect(timeout.status).toBe(504)
    expect(errorCodeOf(await timeout.json())).toBe('UPSTREAM_TIMEOUT')

    h.state.asrImpl = () => Promise.reject(new UpstreamError('http', 'HTTP 500'))
    const failed = await h.app.request('/api/asr', { method: 'POST', body: wavForm(fakeWav()) })
    expect(failed.status).toBe(502)
    expect(errorCodeOf(await failed.json())).toBe('UPSTREAM_ERROR')
  })
})

describe('POST /api/tts（动态合成：≤60 字 / private no-store / 语速映射）', () => {
  it('合法文本 → 200 audio/mpeg + private, no-store；默认语速 0.9、rate 档位映射 0.9/1.0/1.1', async () => {
    const h = createHarness()
    const res = await postJson(h.app, '/api/tts', { text: '你好呀' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('audio/mpeg')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(new Uint8Array(await res.arrayBuffer()).byteLength).toBe(4)
    expect(h.calls.tts[0]).toEqual({ text: '你好呀', rate: 0.9 })

    await postJson(h.app, '/api/tts', { text: '慢一点', rate: 'slow' })
    await postJson(h.app, '/api/tts', { text: '标准点', rate: 'normal' })
    await postJson(h.app, '/api/tts', { text: '快一点', rate: 'fast' })
    expect(h.calls.tts.slice(1).map((call) => call.rate)).toEqual([0.9, 1.0, 1.1])
    expect(h.logger.text()).not.toContain('你好呀')
  })

  it('超 60 字 / 空文本 / 非法 rate → 400', async () => {
    const h = createHarness()
    expect((await postJson(h.app, '/api/tts', { text: '好'.repeat(61) })).status).toBe(400)
    expect((await postJson(h.app, '/api/tts', { text: '   ' })).status).toBe(400)
    expect((await postJson(h.app, '/api/tts', { text: '你好', rate: 'turbo' })).status).toBe(400)
    expect(h.calls.tts).toHaveLength(0)
  })

  it('上游超时 → 504；其他异常 → 502', async () => {
    const h = createHarness()
    h.state.ttsImpl = () => Promise.reject(new UpstreamError('timeout', 'tts timeout'))
    expect((await postJson(h.app, '/api/tts', { text: '你好' })).status).toBe(504)
    h.state.ttsImpl = () => Promise.reject(new UpstreamError('http', 'HTTP 500'))
    const res = await postJson(h.app, '/api/tts', { text: '你好' })
    expect(res.status).toBe(502)
    expect(errorCodeOf(await res.json())).toBe('UPSTREAM_ERROR')
  })
})

describe('GET /api/tts/preset（白名单 / 不接受 text / CDN 缓存头 / 实例缓存）', () => {
  it('白名单 presetId + v → 200 audio/mpeg + public, s-maxage=2592000, immutable；按内容表取文案', async () => {
    const h = createHarness()
    const item = highFrequency.items.find((entry) => entry.id === 'pet-hello')
    expect(item).toBeTruthy()
    const res = await h.app.request('/api/tts/preset?presetId=pet-hello&rate=slow&v=abc123')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('audio/mpeg')
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=2592000, immutable')
    expect(h.calls.tts[0]).toEqual({ text: item?.text, rate: 0.9 })

    // 再次请求命中实例内存缓存（provider 不再被调用）；缺 v → private, no-store
    const cached = await h.app.request('/api/tts/preset?presetId=pet-hello&rate=slow')
    expect(cached.status).toBe(200)
    expect(cached.headers.get('cache-control')).toBe('private, no-store')
    expect(h.calls.tts).toHaveLength(1)
  })

  it('白名单外 presetId / 缺 presetId / 携带 text / 非法 rate → 400', async () => {
    const h = createHarness()
    expect((await h.app.request('/api/tts/preset?presetId=not-in-whitelist')).status).toBe(400)
    expect((await h.app.request('/api/tts/preset')).status).toBe(400)
    expect((await h.app.request('/api/tts/preset?presetId=pet-hello&text=任意文本')).status).toBe(
      400,
    )
    expect((await h.app.request('/api/tts/preset?presetId=pet-hello&rate=warp')).status).toBe(400)
    expect(h.calls.tts).toHaveLength(0)
  })

  it('条目自带 rate（breath-in=slow）且未传 rate 时按条目语速合成', async () => {
    const h = createHarness()
    const res = await h.app.request('/api/tts/preset?presetId=breath-in&v=1')
    expect(res.status).toBe(200)
    expect(h.calls.tts[0]?.rate).toBe(0.9)
  })
})

describe('GET /api/weather（城市缓存 10 分钟 / private no-store / 失败返回 null）', () => {
  it('按城市返回天气；10 分钟内命中缓存；过期后重新拉取；响应 private, no-store', async () => {
    const h = createHarness()
    const first = await h.app.request('/api/weather?city=杭州')
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('private, no-store')
    const body = WeatherResponseSchema.parse(await first.json())
    expect(body.weather).toEqual({ city: '杭州', temp_c: 21.5, desc: '晴' })
    expect(h.calls.weather).toHaveLength(1)

    h.clock.advance(5 * 60 * 1000)
    const cached = await h.app.request('/api/weather?city=杭州')
    expect(WeatherResponseSchema.parse(await cached.json()).weather?.city).toBe('杭州')
    expect(h.calls.weather).toHaveLength(1)

    h.clock.advance(5 * 60 * 1000 + 1)
    await h.app.request('/api/weather?city=杭州')
    expect(h.calls.weather).toHaveLength(2)
  })

  it('自动定位：无 city 时把请求 IP 交给 provider 并按 IP 分桶缓存', async () => {
    const h = createHarness()
    const res = await h.app.request('/api/weather', {
      headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' },
    })
    expect(res.status).toBe(200)
    expect(h.calls.weather[0]).toEqual({ city: null, ip: '1.2.3.4' })
  })

  it('上游失败或返回 null → HTTP 200 + { weather: null }；city 超 20 字 → 400', async () => {
    const h = createHarness()
    h.state.weatherImpl = () => Promise.reject(new UpstreamError('timeout', 'weather timeout'))
    const failed = await h.app.request('/api/weather?city=杭州')
    expect(failed.status).toBe(200)
    expect(WeatherResponseSchema.parse(await failed.json()).weather).toBeNull()

    h.state.weatherImpl = () => Promise.resolve(null)
    const none = await h.app.request('/api/weather?city=不存在的地方')
    expect(none.status).toBe(200)
    expect(WeatherResponseSchema.parse(await none.json()).weather).toBeNull()

    const tooLong = await h.app.request(`/api/weather?city=${encodeURIComponent('城'.repeat(21))}`)
    expect(tooLong.status).toBe(400)
  })
})

describe('GET /api/briefing（过滤 / CDN 缓存头 / 15 分钟实例缓存 / 失败降级）', () => {
  it('返回过滤后的候选池（剔除屏蔽词与不相关条目）+ public, s-maxage=900；15 分钟内命中缓存', async () => {
    const h = createHarness()
    const res = await h.app.request('/api/briefing')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=900')
    const body = BriefingResponseSchema.parse(await res.json())
    expect(body.videos.map((video) => video.bvid)).toEqual(['BVallowed'])
    expect(body.videos[0]).toMatchObject({
      title: '一只越狱失败的猫猫搞笑合集',
      tname: '动物圈',
      tag: '动物圈',
    })
    expect(h.calls.bilibili).toBe(1)

    h.clock.advance(15 * 60 * 1000 - 1)
    await h.app.request('/api/briefing')
    expect(h.calls.bilibili).toBe(1)

    h.clock.advance(1)
    await h.app.request('/api/briefing')
    expect(h.calls.bilibili).toBe(2)
  })

  it('上游失败 → 200 + videos: [] 且不写入缓存（下次重新尝试）', async () => {
    const h = createHarness()
    let fail = true
    h.state.bilibiliImpl = () => {
      if (fail) return Promise.reject(new UpstreamError('timeout', 'bilibili timeout'))
      return Promise.resolve([
        { bvid: 'BVok', title: '萌宠猫猫日常', owner: 'a', tname: '动物圈', desc: '' },
      ])
    }
    const failed = await h.app.request('/api/briefing')
    expect(failed.status).toBe(200)
    expect(BriefingResponseSchema.parse(await failed.json()).videos).toEqual([])
    fail = false
    const recovered = await h.app.request('/api/briefing')
    expect(BriefingResponseSchema.parse(await recovered.json()).videos).toHaveLength(1)
    expect(h.calls.bilibili).toBe(2)
  })

  it('限流按路由独立：briefing 超过配置次数 → 429', async () => {
    const h = createHarness({ limits: { briefing: 1 } })
    expect((await h.app.request('/api/briefing')).status).toBe(200)
    const blocked = await h.app.request('/api/briefing')
    expect(blocked.status).toBe(429)
    expect(errorCodeOf(await blocked.json())).toBe('RATE_LIMITED')
  })
})
