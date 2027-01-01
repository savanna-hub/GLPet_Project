import { describe, expect, it } from 'vitest'
import { SERVER_VERSION, app } from './app'

describe('gulu server app（S5 最小 hello）', () => {
  it('GET /api/health 返回健康检查 JSON 与 X-Request-Id', async () => {
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
    const body = (await res.json()) as {
      ok: boolean
      service: string
      version: string
      runtime: string
      region: string | null
      time: string
    }
    expect(body.ok).toBe(true)
    expect(body.service).toBe('gulu-server')
    expect(body.version).toBe(SERVER_VERSION)
    expect(['node', 'aliyun-fc']).toContain(body.runtime)
    expect(body.region).toBeNull()
    expect(Number.isNaN(Date.parse(body.time))).toBe(false)
  })

  it('GET / 返回 hello 页面', async () => {
    const res = await app.request('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    expect(html).toContain('咕噜（Gulu）服务端')
    expect(html).toContain('/api/health')
  })

  it('未知路由返回统一错误体 404', async () => {
    const res = await app.request('/api/nope')
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: { code: string; requestId: string } }
    expect(body.error.code).toBe('BAD_REQUEST')
    expect(body.error.requestId).toBe(res.headers.get('x-request-id'))
  })

  it('CORS 仅放行白名单来源，OPTIONS 预检返回 204', async () => {
    const allowed = await app.request('/api/health', {
      headers: { origin: 'http://localhost:5173' },
    })
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    expect(allowed.headers.get('access-control-allow-headers')).toContain('x-gulu-client')

    const denied = await app.request('/api/health', {
      headers: { origin: 'https://evil.example' },
    })
    expect(denied.headers.get('access-control-allow-origin')).toBeNull()

    const preflight = await app.request('/api/health', {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    })
    expect(preflight.status).toBe(204)
  })
})
