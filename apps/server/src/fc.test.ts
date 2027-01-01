import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { app } from './app'
import { createFcHandler } from './fc'

describe('阿里云 FC HTTP 触发器适配器', () => {
  it('FC GET 事件 → Hono → statusCode/headers/body', async () => {
    const handler = createFcHandler(app)
    const res = await handler(
      {
        version: 'v1',
        rawPath: '/api/health',
        httpMethod: 'GET',
        headers: { 'User-Agent': 'fc-test' },
        queryParameters: {},
        requestContext: {
          requestId: 'fc-req-1',
          domainName: 'demo.cn-hangzhou.fcapp.run',
          http: { method: 'GET', path: '/api/health', sourceIp: '1.2.3.4' },
        },
      },
      {},
    )
    expect(res.statusCode).toBe(200)
    expect(res.isBase64Encoded).toBe(false)
    expect(res.headers['content-type']).toContain('application/json')
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
    const body = JSON.parse(res.body) as { ok: boolean; service: string }
    expect(body.ok).toBe(true)
    expect(body.service).toBe('gulu-server')
  })

  it('兼容经典事件格式（顶层 path / httpMethod）', async () => {
    const res = await createFcHandler(app)(
      {
        path: '/api/health',
        httpMethod: 'GET',
        headers: {},
        queryParameters: {},
        body: '',
        isBase64Encoded: false,
      },
      {},
    )
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('application/json')
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, service: 'gulu-server' })
  })

  it('透传 method / query / header / base64 body 给 Hono', async () => {
    const echo = new Hono()
    echo.post('/echo', async (c) =>
      c.json({
        path: new URL(c.req.url).pathname,
        q: c.req.query('q'),
        text: await c.req.text(),
        header: c.req.header('x-demo') ?? null,
      }),
    )
    const res = await createFcHandler(echo)(
      {
        rawPath: '/echo',
        httpMethod: 'POST',
        headers: { 'Content-Type': 'text/plain', 'x-demo': 'yes' },
        queryParameters: { q: '你好' },
        body: Buffer.from('你好世界', 'utf8').toString('base64'),
        isBase64Encoded: true,
        requestContext: { http: { method: 'POST', path: '/echo' } },
      },
      {},
    )
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toEqual({
      path: '/echo',
      q: '你好',
      text: '你好世界',
      header: 'yes',
    })
  })

  it('event 为 Buffer（Node.js 运行时实际传入形式）也能正确解析', async () => {
    const eventObject = {
      version: 'v1',
      rawPath: '/api/health',
      queryParameters: {},
      body: '',
      isBase64Encoded: true,
      requestContext: {
        domainName: 'demo.cn-shenzhen.fcapp.run',
        http: { method: 'GET', path: '/api/health', sourceIp: '1.2.3.4' },
      },
    }
    const bufferEvent = Buffer.from(JSON.stringify(eventObject), 'utf8')
    const res = await createFcHandler(app)(bufferEvent, {})
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('application/json')
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, service: 'gulu-server' })
  })

  it('event 为 JSON 字符串也能正确解析', async () => {
    const res = await createFcHandler(app)(
      JSON.stringify({ path: '/api/health', httpMethod: 'GET', headers: {} }),
      {},
    )
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toMatchObject({ ok: true })
  })

  it('非法 FC 事件返回 400 统一错误体', async () => {
    const res = await createFcHandler(app)(null, {})
    expect(res.statusCode).toBe(400)
    expect(JSON.parse(res.body)).toMatchObject({ error: { code: 'BAD_REQUEST' } })
  })

  it('二进制响应自动 base64 编码', async () => {
    const binaryApp = new Hono()
    binaryApp.get(
      '/bin',
      () =>
        new Response(new Uint8Array([0, 1, 2, 255]), {
          headers: { 'content-type': 'application/octet-stream' },
        }),
    )
    const res = await createFcHandler(binaryApp)(
      { rawPath: '/bin', httpMethod: 'GET', headers: {} },
      {},
    )
    expect(res.isBase64Encoded).toBe(true)
    expect(Buffer.from(res.body, 'base64')).toEqual(Buffer.from([0, 1, 2, 255]))
  })
})
