import { describe, expect, it } from 'vitest'
import { requestS2Asr } from './s2-asr'

const WAV = new Uint8Array(64)

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-request-id': 'req-test', ...headers },
  })
}

function timeoutError(): Error {
  const error = new Error('timed out')
  error.name = 'TimeoutError'
  return error
}

describe('S2 主进程 ASR 上传（requestS2Asr）', () => {
  it('成功：带契约字段（multipart audio/language/duration_ms）并解析文本与时延', async () => {
    const seen: { url: string; body: FormData | null; client: string | null } = {
      url: '',
      body: null,
      client: null,
    }
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.url = String(input)
      seen.body = init?.body as FormData
      seen.client = new Headers(init?.headers).get('X-Gulu-Client')
      return jsonResponse({
        text: '今天真的好累啊',
        confidence: null,
        words: null,
        latency_ms: 610.4,
      })
    }) as typeof fetch

    const outcome = await requestS2Asr({
      apiBase: 'http://localhost:8787/',
      wav: WAV,
      durationMs: 2310,
      fetchImpl,
    })

    expect(seen.url).toBe('http://localhost:8787/api/asr')
    expect(seen.client).toBe('desktop')
    expect(seen.body?.get('language')).toBe('zh')
    expect(seen.body?.get('duration_ms')).toBe('2310')
    expect(seen.body?.get('audio')).toBeInstanceOf(Blob)
    expect(outcome).toMatchObject({
      ok: true,
      attempts: 1,
      upstreamMs: 610.4,
      text: '今天真的好累啊',
      errorCode: null,
      httpStatus: 200,
      requestId: 'req-test',
    })
    expect(outcome.totalMs).toBeGreaterThanOrEqual(0)
  })

  it('5xx 重试 1 次后成功', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      if (calls === 1) return jsonResponse({ error: { code: 'UPSTREAM_ERROR' } }, 502)
      return jsonResponse({ text: '好多了', confidence: null, latency_ms: 120 })
    }) as typeof fetch

    const outcome = await requestS2Asr({
      apiBase: 'http://x',
      wav: WAV,
      durationMs: 1000,
      fetchImpl,
    })
    expect(calls).toBe(2)
    expect(outcome.ok).toBe(true)
    expect(outcome.attempts).toBe(2)
    expect(outcome.text).toBe('好多了')
  })

  it('4xx 不重试', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      return jsonResponse({ error: { code: 'BAD_REQUEST' } }, 400)
    }) as typeof fetch

    const outcome = await requestS2Asr({
      apiBase: 'http://x',
      wav: WAV,
      durationMs: 1000,
      fetchImpl,
    })
    expect(calls).toBe(1)
    expect(outcome).toMatchObject({ ok: false, attempts: 1, errorCode: 'http', httpStatus: 400 })
  })

  it('网络错误重试 1 次后仍失败 → network', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      throw new TypeError('fetch failed')
    }) as typeof fetch

    const outcome = await requestS2Asr({
      apiBase: 'http://x',
      wav: WAV,
      durationMs: 1000,
      fetchImpl,
    })
    expect(calls).toBe(2)
    expect(outcome).toMatchObject({ ok: false, attempts: 2, errorCode: 'network' })
  })

  it('超时重试 1 次（TimeoutError → timeout，重试成功则 ok）', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      if (calls === 1) throw timeoutError()
      return jsonResponse({ text: '嗯', confidence: null, latency_ms: 50 })
    }) as typeof fetch

    const outcome = await requestS2Asr({
      apiBase: 'http://x',
      wav: WAV,
      durationMs: 1000,
      fetchImpl,
    })
    expect(calls).toBe(2)
    expect(outcome.ok).toBe(true)
    expect(outcome.attempts).toBe(2)
  })

  it('响应不符合契约 → invalid，不重试', async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls++
      return jsonResponse({ text: 123 })
    }) as typeof fetch

    const outcome = await requestS2Asr({
      apiBase: 'http://x',
      wav: WAV,
      durationMs: 1000,
      fetchImpl,
    })
    expect(calls).toBe(1)
    expect(outcome).toMatchObject({ ok: false, attempts: 1, errorCode: 'invalid', httpStatus: 200 })
  })
})
