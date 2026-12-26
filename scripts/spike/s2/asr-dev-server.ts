import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { performance } from 'node:perf_hooks'
import { ASR_MAX_AUDIO_BYTES, ASR_UPSTREAM_TIMEOUT_MS } from '@gulu/shared'
import { loadEnv } from '../s3/env'

/**
 * S2 预研用本地 ASR 开发服务器（迷你版 /api/asr，正式版在 W2 的 apps/server）。
 * 用法：pnpm spike:s2:asr-server [--mock] [--port=8787]
 * - 读取 apps/server/.env 的 DASHSCOPE_API_KEY（key 不进客户端）
 * - POST /api/asr：multipart/form-data（audio=WAV ≤2MB、language=zh、duration_ms），
 *   上游 qwen3-asr-flash（OpenAI 兼容 + input_audio data URI，4.5s 超时），
 *   返回 { text, confidence: null, words: null, latency_ms }（上游不返回置信度/词级时间戳）
 * - GET /api/health
 * - 日志只写字段白名单（requestId/路由/状态/耗时/字节数），不记录音频与转写文本
 * - CORS 放开 *（仅开发用；正式代理按 ALLOWED_ORIGINS 白名单）
 */

const DEFAULT_PORT = 8787
const DEFAULT_MODEL = 'qwen3-asr-flash'
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
/** multipart 边界与字段开销余量 */
const MAX_BODY_BYTES = ASR_MAX_AUDIO_BYTES + 128 * 1024

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const round = (value: number): number => Math.round(value * 10) / 10

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let text = ''
  for (let i = 0; i < length; i++) text += String.fromCharCode(bytes[offset + i] ?? 0)
  return text
}

function looksLikeWav(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 44) return false
  return asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WAVE'
}

function corsHeaders(requestId: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-gulu-client, x-gulu-session',
    'X-Request-Id': requestId,
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  requestId: string,
  extraHeaders: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    ...corsHeaders(requestId),
    ...extraHeaders,
  })
  res.end(payload)
}

function sendError(
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
  requestId: string,
): void {
  sendJson(res, status, { error: { code, message, requestId } }, requestId)
}

type ReadBodyResult = { ok: true; body: Buffer } | { ok: false; reason: 'too-large' }

function readBody(req: IncomingMessage, limit: number): Promise<ReadBodyResult> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    req.on('data', (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > limit) {
        settled = true
        resolve({ ok: false, reason: 'too-large' })
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!settled) {
        settled = true
        resolve({ ok: true, body: Buffer.concat(chunks) })
      }
    })
    req.on('error', (error) => {
      if (!settled) {
        settled = true
        reject(error)
      }
    })
  })
}

interface TranscribeOk {
  text: string
  upstreamMs: number
}
interface TranscribeErr {
  errorCode: 'UPSTREAM_TIMEOUT' | 'UPSTREAM_ERROR'
  detail: string
}

async function transcribeWithDashscope(
  bytes: Uint8Array,
  apiKey: string,
  baseUrl: string,
  model: string,
  language: string,
): Promise<TranscribeOk | TranscribeErr> {
  const dataUri = `data:audio/wav;base64,${Buffer.from(bytes).toString('base64')}`
  const started = performance.now()
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: 'user',
            content: [{ type: 'input_audio', input_audio: { data: dataUri } }],
          },
        ],
        asr_options: { language, enable_itn: false },
      }),
      signal: AbortSignal.timeout(ASR_UPSTREAM_TIMEOUT_MS),
    })
    const upstreamMs = round(performance.now() - started)
    if (!response.ok) {
      return { errorCode: 'UPSTREAM_ERROR', detail: `HTTP ${response.status}` }
    }
    const data = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[]
    }
    const content = data.choices?.[0]?.message?.content
    if (typeof content !== 'string') {
      return { errorCode: 'UPSTREAM_ERROR', detail: 'no content' }
    }
    return { text: content, upstreamMs }
  } catch (error) {
    const upstreamMs = round(performance.now() - started)
    const name = error instanceof Error ? error.name : ''
    if (name === 'TimeoutError' || name === 'AbortError') {
      return { errorCode: 'UPSTREAM_TIMEOUT', detail: `timeout ${upstreamMs}ms` }
    }
    return { errorCode: 'UPSTREAM_ERROR', detail: 'network error' }
  }
}

interface ServerConfig {
  env: Record<string, string>
  mock: boolean
  model: string
  baseUrl: string
}

async function handleAsr(
  req: IncomingMessage,
  res: ServerResponse,
  requestId: string,
  config: ServerConfig,
  log: (status: number, extra?: string) => void,
): Promise<void> {
  const contentType = req.headers['content-type'] ?? ''
  if (!contentType.startsWith('multipart/form-data')) {
    sendError(res, 415, 'UNSUPPORTED_MEDIA', 'expected multipart/form-data', requestId)
    log(415)
    return
  }
  const read = await readBody(req, MAX_BODY_BYTES)
  if (!read.ok) {
    sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'request body too large', requestId)
    log(413)
    return
  }
  let form: FormData
  try {
    form = await new Response(new Uint8Array(read.body), {
      headers: { 'content-type': contentType },
    }).formData()
  } catch {
    sendError(res, 400, 'BAD_REQUEST', 'invalid multipart body', requestId)
    log(400)
    return
  }
  const audio = form.get('audio')
  if (audio === null || typeof audio === 'string') {
    sendError(res, 400, 'BAD_REQUEST', 'missing audio field', requestId)
    log(400)
    return
  }
  const bytes = new Uint8Array(await audio.arrayBuffer())
  if (bytes.byteLength === 0) {
    sendError(res, 400, 'BAD_REQUEST', 'empty audio', requestId)
    log(400)
    return
  }
  if (bytes.byteLength > ASR_MAX_AUDIO_BYTES) {
    sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'audio exceeds 2MB', requestId)
    log(413)
    return
  }
  if (!looksLikeWav(bytes)) {
    sendError(res, 415, 'UNSUPPORTED_MEDIA', 'audio must be WAV', requestId)
    log(415)
    return
  }
  const languageRaw = form.get('language')
  const language = typeof languageRaw === 'string' && languageRaw.length > 0 ? languageRaw : 'zh'

  if (config.mock) {
    await sleep(80)
    sendJson(
      res,
      200,
      { text: '今天真的好累啊（mock）', confidence: null, words: null, latency_ms: 80 },
      requestId,
    )
    log(200, ` bytes=${bytes.byteLength} upstream=80ms attempts=1`)
    return
  }

  const apiKey = config.env['DASHSCOPE_API_KEY'] ?? ''
  if (!apiKey) {
    sendError(res, 500, 'INTERNAL', 'server missing DASHSCOPE_API_KEY', requestId)
    log(500)
    return
  }

  const started = performance.now()
  const result = await transcribeWithDashscope(
    bytes,
    apiKey,
    config.baseUrl,
    config.model,
    language,
  )
  if ('errorCode' in result) {
    const status = result.errorCode === 'UPSTREAM_TIMEOUT' ? 504 : 502
    sendError(res, status, result.errorCode, result.detail, requestId)
    log(status, ` bytes=${bytes.byteLength} upstream=${result.detail}`)
    return
  }
  sendJson(
    res,
    200,
    { text: result.text, confidence: null, words: null, latency_ms: result.upstreamMs },
    requestId,
  )
  log(
    200,
    ` bytes=${bytes.byteLength} upstream=${result.upstreamMs}ms total=${round(performance.now() - started)}ms`,
  )
}

function main(): void {
  const env = loadEnv()
  const mock = process.argv.includes('--mock') || env['GULU_S2_ASR_MOCK'] === '1'
  const portArg = process.argv.find((arg) => arg.startsWith('--port='))
  const portFromArg = portArg ? Number(portArg.slice('--port='.length)) : Number.NaN
  const portFromEnv = Number(env['PORT'] ?? Number.NaN)
  const port = Number.isFinite(portFromArg)
    ? portFromArg
    : Number.isFinite(portFromEnv)
      ? portFromEnv
      : DEFAULT_PORT
  const model = env['ASR_MODEL'] || DEFAULT_MODEL
  const baseUrl = env['DASHSCOPE_BASE_URL'] || DEFAULT_BASE_URL
  const config: ServerConfig = { env, mock, model, baseUrl }

  if (!mock && !(env['DASHSCOPE_API_KEY'] ?? '')) {
    console.warn('[s2-asr] 缺少 DASHSCOPE_API_KEY（写入 apps/server/.env），或加 --mock 离线自检')
  }

  const server = createServer((req, res) => {
    const requestId = randomUUID()
    const started = performance.now()
    const method = req.method ?? 'GET'
    const url = new URL(req.url ?? '/', 'http://localhost')
    const log = (status: number, extra = ''): void => {
      console.info(
        `[s2-asr] ${requestId.slice(0, 8)} ${method} ${url.pathname} ${status} ${round(performance.now() - started)}ms${extra}`,
      )
    }
    if (method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(requestId))
      res.end()
      return
    }
    if (method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, mode: mock ? 'mock' : 'dashscope', model }, requestId)
      log(200)
      return
    }
    if (method === 'POST' && url.pathname === '/api/asr') {
      void handleAsr(req, res, requestId, config, log).catch((error: unknown) => {
        console.warn(`[s2-asr] handler error: ${error instanceof Error ? error.name : 'unknown'}`)
        if (!res.headersSent) sendError(res, 500, 'INTERNAL', 'internal error', requestId)
        log(500)
      })
      return
    }
    sendError(res, 404, 'BAD_REQUEST', 'not found', requestId)
    log(404)
  })

  server.listen(port, '127.0.0.1', () => {
    console.info(
      `[s2-asr] listening http://127.0.0.1:${port} mode=${mock ? 'mock' : 'dashscope'} model=${model}`,
    )
  })
}

main()
