import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatReport, runContentChecks } from './lib/content-checker'

/**
 * 内容校验 CLI（实现方案 §3.12 / §7.7）：pnpm check:content（CI 必跑）。
 * 校验 packages/content 下全部 JSON Schema、兜底数量、字数三档、禁忌词、动作映射、枚举覆盖、
 * 热线字段、Prompt 版本号与规则数值一致性；有错误时以非零退出码结束。
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const report = runContentChecks(repoRoot)
console.log(formatReport(report))
if (!report.ok) process.exit(1)
