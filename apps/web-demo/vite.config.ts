import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Web 演示版（PRD F13；实现方案 §8.3）：静态站，构建产物到 dist/
// 本地开发：pnpm dev:web → http://localhost:5173（与代理 ALLOWED_ORIGINS 默认值一致）
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
