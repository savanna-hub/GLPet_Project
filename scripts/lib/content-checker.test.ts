import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { formatReport, runContentChecks } from './content-checker'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const tempDirs: string[] = []

function copyContent(): string {
  const root = mkdtempSync(join(tmpdir(), 'gulu-content-'))
  tempDirs.push(root)
  cpSync(join(repoRoot, 'packages', 'content'), join(root, 'packages', 'content'), {
    recursive: true,
  })
  return root
}

function editJson(root: string, rel: string, edit: (data: Record<string, unknown>) => void): void {
  const file = join(root, 'packages', 'content', rel)
  const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  edit(data)
  writeFileSync(file, JSON.stringify(data), 'utf8')
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('check-content：仓库内容包', () => {
  it('通过全部校验（8 类兜底 ≥3 条、字数、禁忌词、动作、枚举、Prompt、规则数值）', () => {
    const report = runContentChecks(repoRoot)
    expect(report.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.stats.fallbackCategories).toBe(8)
    expect(report.stats.fallbackEntries).toBeGreaterThanOrEqual(24)
    expect(report.stats.highFrequencyItems).toBeGreaterThanOrEqual(15)
    expect(report.stats.hotlineCount).toBeGreaterThanOrEqual(1)
    // 热线未人工核实：给出 warning 提醒（不是错误）
    expect(report.issues.some((i) => i.level === 'warning' && i.message.includes('人工核实'))).toBe(
      true,
    )
    expect(formatReport(report)).toContain('内容校验通过')
  })

  it('兜底类别每类 ≥3 条且动作在 actions.json 中', () => {
    const report = runContentChecks(repoRoot)
    const json = JSON.parse(
      readFileSync(join(repoRoot, 'packages/content/lines/fallbacks.zh-CN.json'), 'utf8'),
    ) as { items: Record<string, unknown[]> }
    for (const entries of Object.values(json.items))
      expect(entries.length).toBeGreaterThanOrEqual(3)
    expect(report.ok).toBe(true)
  })
})

describe('check-content：负例（应报错）', () => {
  it('兜底类别少于 3 条 → 报错', () => {
    const root = copyContent()
    editJson(root, 'lines/fallbacks.zh-CN.json', (data) => {
      const items = data['items'] as Record<string, unknown[]>
      items['tired'] = items['tired']?.slice(0, 2) ?? []
    })
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => i.message.includes('少于 3 条'))).toBe(true)
  })

  it('兜底气泡超 20 字 → 报错', () => {
    const root = copyContent()
    editJson(root, 'lines/fallbacks.zh-CN.json', (data) => {
      const items = data['items'] as Record<string, Array<{ bubbles: string[] }>>
      const first = items['calm']?.[0]
      if (first) first.bubbles = ['这是一句明显超过二十个字上限的情绪回应台词呀']
    })
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => i.message.includes('超过情绪回应上限 20 字'))).toBe(true)
  })

  it('台词命中禁忌词 → 报错', () => {
    const root = copyContent()
    editJson(root, 'lines/fallbacks.zh-CN.json', (data) => {
      const items = data['items'] as Record<string, Array<{ bubbles: string[] }>>
      const first = items['calm']?.[0]
      if (first) first.bubbles = ['你应该振作起来。']
    })
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => i.message.includes('命中禁忌词'))).toBe(true)
  })

  it('high-frequency 文本不在台词库 → 报错', () => {
    const root = copyContent()
    editJson(root, 'lines/high-frequency.json', (data) => {
      const items = data['items'] as Array<{ id: string; text: string }>
      const first = items[0]
      if (first) first.text = '这句台词不存在于台词库里。'
    })
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => i.message.includes('不在台词库中'))).toBe(true)
  })

  it('枚举映射缺 code / 热线 tel 非 tel: / Prompt 版本缺失 → 报错', () => {
    const root = copyContent()
    editJson(root, 'rules/enums.zh-CN.json', (data) => {
      const enums = data['enums'] as Record<string, Record<string, string>>
      const emotion = enums['emotion']
      if (emotion) delete emotion['calm']
    })
    editJson(root, 'rules/hotlines.json', (data) => {
      const items = data['items'] as Array<{ tel: string }>
      if (items[0]) items[0].tel = '12356'
    })
    const promptFile = join(root, 'packages/content/prompts/chat.v1.md')
    writeFileSync(promptFile, '# 无版本号\n', 'utf8')
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    const messages = report.issues.map((i) => i.message).join('\n')
    expect(messages).toContain('缺少中文映射：calm')
    expect(messages).toContain('tel 必须以 tel: 开头')
    expect(messages).toContain('PROMPT_VERSION: chat.v1')
  })

  it('proactive-rules 与 shared constants 不一致 → 报错', () => {
    const root = copyContent()
    editJson(root, 'rules/proactive-rules.json', (data) => {
      const followUp = data['followUp'] as Record<string, unknown>
      followUp['delayHours'] = 24
    })
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => i.message.includes('followUp.delayHours'))).toBe(true)
  })

  it('危机词表缺少必要词条 → 正向样例未命中报错', () => {
    const root = copyContent()
    editJson(root, 'rules/crisis-keywords.json', (data) => {
      data['items'] = [
        {
          id: 'only_one',
          label: '仅一条',
          patterns: [{ type: 'keyword', value: '不想活' }],
          allowlist: [],
        },
      ]
    })
    const report = runContentChecks(root)
    expect(report.ok).toBe(false)
    expect(report.issues.some((i) => i.message.includes('未命中正向样例'))).toBe(true)
  })
})
