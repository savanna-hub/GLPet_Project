import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 密钥泄露检查（实现方案 §6.2 / §8.5 / CLAUDE.md 安全红线；CI 必跑）：
 * - 扫描全部被 Git 跟踪的文件：不得出现 API key 形态（`sk-...`）或非空的密钥赋值；
 * - 不得跟踪 `.env`（只允许 `.env.example`）；
 * - 扫描前端/桌面/服务端构建产物目录：key 不得进入 bundle / 安装包。
 * 输出只显示匹配前缀（不打印完整密钥）。
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'API key (sk-…)', regex: /sk-[A-Za-z0-9]{20,}/g },
  { name: 'DASHSCOPE_API_KEY 赋值', regex: /DASHSCOPE_API_KEY\s*=\s*["']?[A-Za-z0-9_-]{8,}/g },
  { name: 'DEEPSEEK_API_KEY 赋值', regex: /DEEPSEEK_API_KEY\s*=\s*["']?[A-Za-z0-9_-]{8,}/g },
  { name: 'VOLC 凭证赋值', regex: /VOLC_(?:ACCESS|SECRET)_KEY\s*=\s*["']?[A-Za-z0-9_-]{8,}/g },
]

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonl',
  '.md',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.nsh',
  '.example',
  '.txt',
  '',
])

const BUILD_DIRS = ['apps/desktop/out', 'apps/web-demo/dist', 'apps/server/dist']
const MAX_SCAN_BYTES = 4 * 1024 * 1024

interface Finding {
  file: string
  line: number
  name: string
  preview: string
}

const findings: Finding[] = []

function scanText(file: string, displayName: string): void {
  let text: string
  try {
    if (statSync(file).size > MAX_SCAN_BYTES) return
    text = readFileSync(file, 'utf8')
  } catch {
    return
  }
  if (text.includes('\u0000')) return
  const lines = text.split('\n')
  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? ''
      regex.lastIndex = 0
      let match = regex.exec(line)
      while (match !== null) {
        findings.push({
          file: displayName,
          line: index + 1,
          name,
          preview: `${match[0].slice(0, 8)}…`,
        })
        match = regex.exec(line)
      }
    }
  }
}

function listTrackedFiles(): string[] {
  const output = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  return output.split('\u0000').filter((file) => file.length > 0)
}

let tracked: string[]
try {
  tracked = listTrackedFiles()
} catch (error) {
  console.error(
    '[secrets] 无法读取 Git 跟踪文件列表（请在仓库根目录运行）：',
    error instanceof Error ? error.message : String(error),
  )
  process.exit(1)
}

for (const rel of tracked) {
  const name = basename(rel)
  if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) {
    findings.push({ file: rel, line: 0, name: '.env 被 Git 跟踪', preview: rel })
    continue
  }
  const ext = extname(rel).toLowerCase()
  if (!TEXT_EXTENSIONS.has(ext)) continue
  scanText(join(repoRoot, rel), rel)
}

function walk(dir: string, onFile: (file: string) => void): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const child = join(dir, entry.name)
    if (entry.isDirectory()) walk(child, onFile)
    else if (entry.isFile()) onFile(child)
  }
}

for (const rel of BUILD_DIRS) {
  const full = join(repoRoot, rel)
  if (!existsSync(full)) continue
  walk(full, (file) => {
    if (
      file.endsWith('.png') ||
      file.endsWith('.jpg') ||
      file.endsWith('.woff2') ||
      file.endsWith('.mp3')
    )
      return
    scanText(file, `${rel}/${file.slice(full.length + 1)}`)
  })
}

if (findings.length > 0) {
  for (const finding of findings) {
    const where = finding.line > 0 ? `${finding.file}:${finding.line}` : finding.file
    console.error(`[secrets] FAIL ${where} [${finding.name}] ${finding.preview}`)
  }
  console.error(`[secrets] 发现 ${findings.length} 处疑似泄露（只显示前缀）；请移除非空密钥后重试`)
  process.exit(1)
}

console.log(
  `[secrets] 检查通过：已扫描 ${tracked.length} 个跟踪文件与构建产物（apps/desktop/out、apps/web-demo/dist、apps/server/dist），未发现密钥泄露`,
)
