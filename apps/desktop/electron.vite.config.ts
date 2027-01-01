import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// 生产 CSP（实现方案 §3.11）
const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

// 开发态放宽 Vite HMR 的 ws://localhost:* 与 http://localhost:*（实现方案 §3.11）
const DEV_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' ws://localhost:* http://localhost:*; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

/** 按 dev / prod 向 index.html 注入 CSP 的 meta 标签（占位符 <!-- csp -->） */
function cspPlugin(): Plugin {
  return {
    name: 'gulu:csp',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const csp = ctx.server ? DEV_CSP : PROD_CSP
        return html.replace(
          '<!-- csp -->',
          `<meta http-equiv="Content-Security-Policy" content="${csp}" />`,
        )
      },
    },
  }
}

export default defineConfig({
  main: {
    // @gulu/shared 是 TS 源码包（无构建产物），必须打进 bundle 而不是外部化
    plugins: [externalizeDepsPlugin({ exclude: ['@gulu/shared', '@gulu/content', '@gulu/core'] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@gulu/shared'] })],
  },
  renderer: {
    plugins: [react(), cspPlugin()],
  },
})
