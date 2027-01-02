import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROMPT_VERSION } from '@gulu/content'

/**
 * 加载人设与对话 Prompt（packages/content/prompts 为唯一来源，版本化 PROMPT_VERSION）。
 * - 源码运行（tsx dev / vitest）：从仓库 packages/content/prompts 读取；
 * - FC 打包产物（dist/index.js）：build-fc 会把 prompts/ 拷到 dist/prompts 并打进 zip。
 */
export interface PromptBundle {
  version: string
  persona: string
  chat: string
  /** 系统提示词 = persona + chat 输出契约 */
  system: string
}

const PERSONA_VERSION = 'persona.v1'

function candidateDirs(): string[] {
  const dirs: string[] = []
  if (typeof __dirname !== 'undefined') {
    // FC 打包产物（CJS）：dist/prompts
    dirs.push(join(__dirname, 'prompts'))
  }
  try {
    const here = dirname(fileURLToPath(import.meta.url))
    dirs.push(join(here, 'prompts'))
    // 源码运行：apps/server/src/lib → 仓库根
    dirs.push(resolve(here, '../../../../packages/content/prompts'))
  } catch {
    // import.meta.url 在 CJS 产物中不可用：忽略
  }
  return dirs
}

function readPrompt(version: string, explicitDir?: string): string {
  const dirs = explicitDir ? [explicitDir, ...candidateDirs()] : candidateDirs()
  for (const dir of dirs) {
    const file = join(dir, `${version}.md`)
    if (existsSync(file)) return readFileSync(file, 'utf8')
  }
  throw new Error(`prompt not found: ${version}.md`)
}

let cached: PromptBundle | null = null

export function loadPrompts(
  options: { version?: string; personaVersion?: string; dir?: string } = {},
): PromptBundle {
  if (cached && !options.version && !options.personaVersion && !options.dir) return cached
  const version = options.version ?? PROMPT_VERSION
  const personaVersion = options.personaVersion ?? PERSONA_VERSION
  const persona = readPrompt(personaVersion, options.dir)
  const chat = readPrompt(version, options.dir)
  const bundle: PromptBundle = {
    version,
    persona,
    chat,
    system: `${persona.trim()}\n\n---\n\n${chat.trim()}`,
  }
  if (!options.version && !options.personaVersion && !options.dir) cached = bundle
  return bundle
}
