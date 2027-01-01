import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { app } from './app'

/**
 * 阿里云函数计算（FC 3.0 事件函数 + HTTP 触发器）适配器。
 * FC 把 HTTP 请求映射成 event，实际存在两种字段布局：
 * - 新版：version / rawPath / requestContext.http.{method,path,sourceIp}（内置运行时 HTTP 触发器）
 * - 经典：path / httpMethod / headers / queryParameters / body / isBase64Encoded
 * 注意：Node.js 运行时实际传入的 event 可能是 Buffer / JSON 字符串，需要先归一化成对象。
 * 这里统一转成标准 Web Request 交给 Hono，
 * 再把 Hono 的 Response 转回 FC 要求的 { statusCode, headers, body, isBase64Encoded }。
 * 参考：阿里云帮助中心《HTTP 触发器调用函数》。
 */

const StringOrListSchema = z.union([z.string(), z.array(z.string())])

const FcHttpEventSchema = z.object({
  version: z.string().optional(),
  rawPath: z.string().optional(),
  path: z.string().optional(),
  httpMethod: z.string().optional(),
  method: z.string().optional(),
  headers: z.record(z.string(), StringOrListSchema).optional(),
  queryParameters: z.record(z.string(), StringOrListSchema).optional(),
  body: z.string().nullable().optional(),
  isBase64Encoded: z.boolean().optional(),
  requestContext: z
    .object({
      requestId: z.string().optional(),
      domainName: z.string().optional(),
      http: z
        .object({
          method: z.string().optional(),
          path: z.string().optional(),
          sourceIp: z.string().optional(),
          protocol: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
})

export interface FcResponse {
  statusCode: number
  headers: Record<string, string>
  body: string
  isBase64Encoded: boolean
}

export type FcHandler = (event: unknown, context: unknown) => Promise<FcResponse>

/** 只要能 fetch(Request) → Response 即可（Hono 应用或任意同签名对象） */
export interface FetchableApp {
  fetch(request: Request): Response | Promise<Response>
}

const TEXT_LIKE_CONTENT_TYPE =
  /^(text\/|application\/(json|javascript|xml|x-www-form-urlencoded)|image\/svg\+xml)/i

function errorResponse(
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
): FcResponse {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'x-request-id': requestId },
    body: JSON.stringify({ error: { code, message, requestId } }),
    isBase64Encoded: false,
  }
}

function joinHeaderValue(value: string | string[]): string {
  return Array.isArray(value) ? value.join(', ') : value
}

/** 取第一个非空字符串（兼容新版/经典两种 FC 事件字段） */
function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  return values.find((value) => typeof value === 'string' && value.length > 0)
}

/** FC Node.js 运行时的 event 可能是 Buffer / Uint8Array / JSON 字符串 → 统一解析成对象 */
export function normalizeFcEvent(raw: unknown): unknown {
  let text: string | null = null
  if (typeof raw === 'string') {
    text = raw
  } else if (raw instanceof Uint8Array) {
    text = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8')
  } else if (raw instanceof ArrayBuffer) {
    text = Buffer.from(raw).toString('utf8')
  }
  if (text === null) return raw
  try {
    return JSON.parse(text) as unknown
  } catch {
    return raw
  }
}

export function createFcHandler(honoApp: FetchableApp): FcHandler {
  return async (rawEvent: unknown): Promise<FcResponse> => {
    const parsed = FcHttpEventSchema.safeParse(normalizeFcEvent(rawEvent))
    if (!parsed.success) {
      return errorResponse(400, 'BAD_REQUEST', 'invalid fc event', randomUUID())
    }
    const ev = parsed.data
    const method = (
      firstNonEmpty(ev.requestContext?.http?.method, ev.httpMethod, ev.method) ?? 'GET'
    ).toUpperCase()
    const path = firstNonEmpty(ev.requestContext?.http?.path, ev.rawPath, ev.path) ?? '/'
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(ev.queryParameters ?? {})) {
      if (Array.isArray(value)) {
        for (const item of value) search.append(key, item)
      } else {
        search.append(key, value)
      }
    }
    const host = ev.requestContext?.domainName ?? 'fc.local'
    const normalizedPath = path.startsWith('/') ? path : `/${path}`
    const queryString = search.toString()
    const url = `https://${host}${normalizedPath}${queryString ? `?${queryString}` : ''}`

    const headers = new Headers()
    for (const [key, value] of Object.entries(ev.headers ?? {})) {
      headers.set(key, joinHeaderValue(value))
    }
    const sourceIp = ev.requestContext?.http?.sourceIp
    if (sourceIp && !headers.has('x-forwarded-for')) headers.set('x-forwarded-for', sourceIp)

    let body: string | Uint8Array | undefined
    if (method !== 'GET' && method !== 'HEAD' && ev.body !== null && ev.body !== undefined) {
      if (ev.isBase64Encoded) {
        body = new Uint8Array(Buffer.from(ev.body, 'base64'))
      } else {
        body = ev.body
      }
    }

    let response: Response
    try {
      response = await honoApp.fetch(new Request(url, { method, headers, body }))
    } catch (error) {
      const requestId = randomUUID()
      console.error(
        `[gulu-server] fc adapter error ${error instanceof Error ? error.name : 'unknown'}`,
      )
      return errorResponse(500, 'INTERNAL', 'internal error', requestId)
    }

    const responseHeaders: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })
    const contentType = response.headers.get('content-type') ?? ''
    const bytes = new Uint8Array(await response.arrayBuffer())
    const isBinary = bytes.byteLength > 0 && !TEXT_LIKE_CONTENT_TYPE.test(contentType)
    return {
      statusCode: response.status,
      headers: responseHeaders,
      body: isBinary ? Buffer.from(bytes).toString('base64') : new TextDecoder().decode(bytes),
      isBase64Encoded: isBinary,
    }
  }
}

/** FC 事件函数入口：请求处理程序填 index.handler */
export const handler: FcHandler = createFcHandler(app)
