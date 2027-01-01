import { serve } from '@hono/node-server'
import { app } from './app'

/** 本地开发服务器（默认 http://127.0.0.1:8787，与实现方案本地代理端口一致） */
const port = Number(process.env['PORT'] ?? 8787)
const hostname = process.env['HOST'] ?? '127.0.0.1'

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.info(`[gulu-server] local dev server: http://${hostname}:${info.port}`)
})
