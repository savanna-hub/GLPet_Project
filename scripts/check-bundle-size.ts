import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 体积预算检查（实现方案 §8.4 / §8.5；NFR-2 / NFR-10）：
 * - 桌面端构建产物 out/ ≤ 10MB（Electron 安装包 NSIS ≤ 150MB 的预算在 W3 打包后检查 release/*.exe）；
 * - Web 演示 dist/ ≤ 5MB（首屏 ≤ 3s 的配套约束）；
 * - 服务端 FC 包 dist/ ≤ 5MB（缺 key 的轻量代理）；
 * - 若存在 apps/desktop/release/*.exe（W3 之后），单个安装包 ≤ 150MB。
 * 用法：先 pnpm build，再 pnpm check:bundle-size（CI 必跑）。
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const KB = 1024
const MB = 1024 * 1024

interface Budget {
  label: string
  path: string
  maxBytes: number
  required: boolean
}

const budgets: Budget[] = [
  {
    label: '桌面端构建产物 apps/desktop/out',
    path: 'apps/desktop/out',
    maxBytes: 10 * MB,
    required: true,
  },
  {
    label: 'Web 演示构建产物 apps/web-demo/dist',
    path: 'apps/web-demo/dist',
    maxBytes: 5 * MB,
    required: true,
  },
  {
    label: '服务端 FC 包 apps/server/dist',
    path: 'apps/server/dist',
    maxBytes: 5 * MB,
    required: true,
  },
]

const INSTALLER_MAX_BYTES = 150 * MB
const INSTALLER_DIR = 'apps/desktop/release'

function measure(target: string): { bytes: number; files: number } {
  const info = statSync(target)
  if (info.isFile()) return { bytes: info.size, files: 1 }
  let bytes = 0
  let files = 0
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    const child = join(target, entry.name)
    if (entry.isDirectory()) {
      const nested = measure(child)
      bytes += nested.bytes
      files += nested.files
    } else if (entry.isFile()) {
      bytes += statSync(child).size
      files += 1
    }
  }
  return { bytes, files }
}

function formatBytes(bytes: number): string {
  if (bytes >= MB) return `${(bytes / MB).toFixed(2)}MB`
  return `${(bytes / KB).toFixed(1)}KB`
}

let failed = false
for (const budget of budgets) {
  const full = join(repoRoot, budget.path)
  if (!existsSync(full)) {
    if (budget.required) {
      console.error(`[bundle-size] FAIL ${budget.label}：目录不存在，请先运行 pnpm build`)
      failed = true
    }
    continue
  }
  const { bytes, files } = measure(full)
  const ok = bytes <= budget.maxBytes
  console.log(
    `[bundle-size] ${ok ? 'OK  ' : 'FAIL'} ${budget.label}：${formatBytes(bytes)} / 预算 ${formatBytes(budget.maxBytes)}（${files} 个文件）`,
  )
  if (!ok) failed = true
}

// W3 打包后：安装包（NSIS）≤ 150MB
const releaseDir = join(repoRoot, INSTALLER_DIR)
if (existsSync(releaseDir)) {
  for (const entry of readdirSync(releaseDir)) {
    if (!/\.(exe|zip)$/i.test(entry)) continue
    const file = join(releaseDir, entry)
    const info = statSync(file)
    if (!info.isFile()) continue
    const ok = info.size <= INSTALLER_MAX_BYTES
    console.log(
      `[bundle-size] ${ok ? 'OK  ' : 'FAIL'} 安装包 ${relative(repoRoot, file)}：${formatBytes(info.size)} / 预算 ${formatBytes(INSTALLER_MAX_BYTES)}`,
    )
    if (!ok) failed = true
  }
}

if (failed) {
  console.error('[bundle-size] 体积预算检查未通过')
  process.exit(1)
}
console.log('[bundle-size] 体积预算检查通过')
