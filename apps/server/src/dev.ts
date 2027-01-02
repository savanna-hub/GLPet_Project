import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'

/**
 * 本地开发服务器（默认 http://127.0.0.1:8787，与实现方案本地代理端口一致）。
 * 自动加载 apps/server/.env（gitignored）到 process.env；已存在的环境变量优先。
 */

function loadDotEnv(): void {
  const here = dirname(fileURLToPath(import.meta.url))
  const file = resolve(here, '../.env')
  if (!existsSync(file)) return
  const text = readFileSync(file, 'utf8')
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.length === 0 || line.startsWith('#')) continue
    const index = line.indexOf('=')
    if (index <= 0) continue
    const key = line.slice(0, index).trim()
    let value = line.slice(index + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

loadDotEnv()

const { app } = await import('./app')

const port = Number(process.env['PORT'] ?? 8787)
const hostname = process.env['HOST'] ?? '127.0.0.1'

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.info(`[gulu-server] local dev server: http://${hostname}:${info.port}`)
})
