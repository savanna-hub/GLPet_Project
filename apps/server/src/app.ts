import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { Hono } from 'hono'

/**
 * 咕噜轻量代理服务（W1 S5 预研最小版本；W2 扩展 /api/chat、/api/asr、/api/tts 等）。
 * 无状态、不保存任何用户数据；配合函数计算（阿里云 FC）HTTP 触发器或本地 Node 运行。
 */

export const SERVER_VERSION = '0.1.0'

/** CORS 白名单：逗号分隔（本地默认 http://localhost:5173） */
const ALLOWED_ORIGINS = (process.env['ALLOWED_ORIGINS'] ?? 'http://localhost:5173')
  .split(',')
  .map((item) => item.trim())
  .filter((item) => item.length > 0)

const isTest = process.env['NODE_ENV'] === 'test'

const HELLO_HTML = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>咕噜服务端 · 在线</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fff9f0; color: #4a3f35; font-family: 'Microsoft YaHei', system-ui, sans-serif; }
      main { max-width: 420px; padding: 32px; text-align: center; }
      h1 { margin: 0 0 8px; font-size: 24px; }
      p { margin: 6px 0; line-height: 1.7; color: #7a6b5c; }
      #status, #mic { margin-top: 12px; padding: 12px 16px; border-radius: 16px; background: #fffdf8; border: 1px solid #eadfcf; font-weight: 600; color: #4a3f35; }
      #mic { margin-top: 8px; font-weight: 500; font-size: 14px; }
      a { color: #9a5b4a; }
    </style>
  </head>
  <body>
    <main>
      <h1>咕噜（Gulu）服务端</h1>
      <p>这里只做 AI 能力转发，不保存任何对话或记忆。</p>
      <div id="status">正在检查状态…</div>
      <div id="mic">正在检查 HTTPS / 麦克风条件…</div>
      <p><a href="/api/health">/api/health</a></p>
    </main>
    <script>
      fetch('/api/health')
        .then((r) => r.json())
        .then((d) => { document.getElementById('status').textContent = '运行正常 · v' + d.version + ' · ' + d.runtime + (d.region ? ' · ' + d.region : ''); })
        .catch(() => { document.getElementById('status').textContent = '健康检查失败'; });
      var micOk = window.isSecureContext && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      document.getElementById('mic').textContent = 'Web 麦克风可用（HTTPS 安全上下文）：' + (micOk ? '是' : '否');
    </script>
  </body>
</html>
`

type AppEnv = { Variables: { requestId: string } }

export const app = new Hono<AppEnv>()

// CORS：仅放行白名单来源（实现方案 §3.11）
app.use('*', async (c, next) => {
  const origin = c.req.header('origin')
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Vary', 'Origin')
    c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    c.header('Access-Control-Allow-Headers', 'content-type, x-gulu-client, x-gulu-session')
    c.header('Access-Control-Expose-Headers', 'x-request-id')
  }
  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204)
  }
  await next()
})

// 统一请求 ID 与一行结构化日志（只记方法/路径/状态/耗时，不记请求体与查询参数）
app.use('*', async (c, next) => {
  const requestId = randomUUID()
  c.set('requestId', requestId)
  const started = performance.now()
  try {
    await next()
  } finally {
    c.header('X-Request-Id', requestId)
    if (!isTest) {
      const path = new URL(c.req.url).pathname
      console.info(
        `[gulu-server] ${c.req.method} ${path} ${c.res?.status ?? 500} ${(performance.now() - started).toFixed(1)}ms requestId=${requestId.slice(0, 8)}`,
      )
    }
  }
})

app.get('/', (c) => c.html(HELLO_HTML))

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'gulu-server',
    version: SERVER_VERSION,
    runtime: process.env['FC_FUNCTION_NAME'] ? 'aliyun-fc' : 'node',
    region: process.env['FC_REGION'] ?? null,
    time: new Date().toISOString(),
  }),
)

app.notFound((c) => {
  const requestId = c.get('requestId') ?? ''
  c.header('X-Request-Id', requestId)
  return c.json({ error: { code: 'BAD_REQUEST', message: 'not found', requestId } }, 404)
})

app.onError((error, c) => {
  const requestId = c.get('requestId') ?? ''
  if (!isTest) {
    console.error(`[gulu-server] error ${error.name} requestId=${requestId.slice(0, 8)}`)
  }
  c.header('X-Request-Id', requestId)
  return c.json({ error: { code: 'INTERNAL', message: 'internal error', requestId } }, 500)
})
