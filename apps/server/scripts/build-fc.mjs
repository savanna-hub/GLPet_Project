import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

// 打包阿里云函数计算上传包：dist/index.js（CJS，入口 index.handler）+ dist/gulu-server-fc.zip（index.js 在 zip 根）
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = resolve(root, 'dist')
mkdirSync(distDir, { recursive: true })
const outfile = resolve(distDir, 'index.js')

await build({
  entryPoints: [resolve(root, 'src/fc.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  minify: false,
  sourcemap: false,
  logLevel: 'warning',
})

const size = readFileSync(outfile).byteLength
console.log(`[build-fc] dist/index.js ${(size / 1024).toFixed(1)} KB`)

// 把 Prompt（纯文本）随包放到 dist/prompts/，供 index.js 在 FC 运行时读取（与源码同源）
const promptsDir = resolve(distDir, 'prompts')
if (existsSync(promptsDir)) rmSync(promptsDir, { recursive: true, force: true })
cpSync(resolve(root, '../../packages/content/prompts'), promptsDir, { recursive: true })
console.log('[build-fc] dist/prompts copied')

const zipPath = resolve(distDir, 'gulu-server-fc.zip')
if (existsSync(zipPath)) rmSync(zipPath)

let zipped
if (process.platform === 'win32') {
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${outfile}','${promptsDir}' -DestinationPath '${zipPath}' -Force`,
    ],
    { stdio: 'inherit' },
  )
  zipped = result.status === 0
} else {
  const result = spawnSync('zip', ['-r', zipPath, 'index.js', 'prompts'], {
    cwd: distDir,
    stdio: 'inherit',
  })
  zipped = result.status === 0
}
if (zipped) {
  console.log(
    `[build-fc] dist/gulu-server-fc.zip ${(readFileSync(zipPath).byteLength / 1024).toFixed(1)} KB`,
  )
} else {
  console.warn(
    '[build-fc] 自动压缩失败：可手动把 dist/index.js 压缩成 zip（index.js 在压缩包根目录）',
  )
}
