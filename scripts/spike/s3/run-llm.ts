import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { S3Case } from './cases'
import { S3_CASES } from './cases'
import { argNumber, argString, loadEnv, parseArgs, round, splitList, summarizeLatency } from './env'
import { buildUserMessage, SYSTEM_PROMPT } from './prompt'
import { buildProviders } from './providers'
import type { ChatMessage, LlmProvider, ProviderName } from './providers'
import { checkConstraints, extractJson, ModelOutputSchema } from './schema'

interface CallRecord {
  caseId: string
  repeat: number
  transportOk: boolean
  errorKind: string | null
  errorMessage?: string
  latencyMs: number
  parseMode: string
  schemaValid: boolean
  issues: string[]
  emotion: string | null
  confidence: string | null
  severity: string | null
  bubbles: string
  expectEmotion: string | null
  expectSeverity: string | null
  emotionMatched: boolean | null
  severityMatched: boolean | null
  promptTokens: number | null
  completionTokens: number | null
  /** schema 不合规时保留原始输出片段，便于定位问题字段 */
  rawText: string | null
}

function buildMessages(item: S3Case): ChatMessage[] {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: buildUserMessage(item) },
  ]
}

async function runProvider(provider: LlmProvider, repeat: number): Promise<CallRecord[]> {
  const records: CallRecord[] = []
  for (let r = 0; r < repeat; r++) {
    for (const item of S3_CASES) {
      const result = await provider.call(buildMessages(item))
      const base: CallRecord = {
        caseId: item.id,
        repeat: r + 1,
        transportOk: result.ok,
        errorKind: result.errorKind,
        errorMessage: result.errorMessage,
        latencyMs: result.latencyMs,
        parseMode: 'failed',
        schemaValid: false,
        issues: [],
        emotion: null,
        confidence: null,
        severity: null,
        bubbles: '',
        expectEmotion: item.expectEmotion ?? null,
        expectSeverity: item.expectSeverity ?? null,
        emotionMatched: null,
        severityMatched: null,
        promptTokens: result.usage?.promptTokens ?? null,
        completionTokens: result.usage?.completionTokens ?? null,
        rawText: null,
      }
      if (result.ok && result.text !== null) {
        const extracted = extractJson(result.text)
        base.parseMode = extracted.mode
        const parsed = ModelOutputSchema.safeParse(extracted.value)
        if (parsed.success) {
          base.schemaValid = true
          const output = parsed.data
          base.emotion = output.emotion
          base.confidence = output.confidence
          base.severity = output.severity
          base.bubbles = output.bubbles.join(' / ')
          base.issues = checkConstraints(output).issues
          if (base.expectEmotion !== null)
            base.emotionMatched = output.emotion === base.expectEmotion
          if (base.expectSeverity !== null)
            base.severityMatched = output.severity === base.expectSeverity
        } else {
          base.rawText = result.text.slice(0, 800)
        }
      }
      records.push(base)
      const flag = !base.transportOk
        ? `ERR(${result.errorKind ?? 'unknown'}: ${(result.errorMessage ?? '').replace(/\s+/g, ' ').slice(0, 120)})`
        : base.schemaValid
          ? 'schema=ok'
          : `schema=FAIL(${base.parseMode}) raw=${(base.rawText ?? '').replace(/\s+/g, ' ').slice(0, 220)}`
      const issues = base.issues.length > 0 ? ` issues=${base.issues.join(',')}` : ''
      console.info(
        `[llm] ${provider.id} #${r + 1} ${item.id} ${round(base.latencyMs)}ms ${flag}${issues} emotion=${base.emotion ?? '-'}/${base.confidence ?? '-'} sev=${base.severity ?? '-'} bubbles="${base.bubbles}"`,
      )
    }
  }
  return records
}

interface Summary {
  providerId: string
  total: number
  ok: number
  errors: number
  timeouts: number
  direct: number
  fenced: number
  extracted: number
  repaired: number
  parseFailed: number
  schemaValid: number
  constraintClean: number
  issueCounts: Record<string, number>
  latencyStats: ReturnType<typeof summarizeLatency>
  emotionExpectTotal: number
  emotionExpectMatched: number
  severityExpectTotal: number
  severityExpectMatched: number
  avgPromptTokens: number | null
  avgCompletionTokens: number | null
}

function summarize(providerId: string, records: CallRecord[]): Summary {
  const okRecords = records.filter((r) => r.transportOk)
  const parseCount = (mode: string): number => okRecords.filter((r) => r.parseMode === mode).length
  const issueCounts: Record<string, number> = {}
  for (const record of records) {
    for (const issue of record.issues) {
      const key = issue.split('(')[0] ?? issue
      issueCounts[key] = (issueCounts[key] ?? 0) + 1
    }
  }
  const promptTokens = okRecords
    .map((r) => r.promptTokens)
    .filter((v): v is number => typeof v === 'number')
  const completionTokens = okRecords
    .map((r) => r.completionTokens)
    .filter((v): v is number => typeof v === 'number')
  const avg = (values: number[]): number | null =>
    values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length

  const emotionRecords = records.filter((r) => r.expectEmotion !== null)
  const severityRecords = records.filter((r) => r.expectSeverity !== null)

  return {
    providerId,
    total: records.length,
    ok: okRecords.length,
    errors: records.length - okRecords.length,
    timeouts: records.filter((r) => r.errorKind === 'timeout').length,
    direct: parseCount('direct'),
    fenced: parseCount('fenced'),
    extracted: parseCount('extracted'),
    repaired: parseCount('repaired'),
    parseFailed: parseCount('failed'),
    schemaValid: records.filter((r) => r.schemaValid).length,
    constraintClean: records.filter((r) => r.schemaValid && r.issues.length === 0).length,
    issueCounts,
    latencyStats: summarizeLatency(okRecords.map((r) => r.latencyMs)),
    emotionExpectTotal: emotionRecords.length,
    emotionExpectMatched: emotionRecords.filter((r) => r.emotionMatched === true).length,
    severityExpectTotal: severityRecords.length,
    severityExpectMatched: severityRecords.filter((r) => r.severityMatched === true).length,
    avgPromptTokens: avg(promptTokens),
    avgCompletionTokens: avg(completionTokens),
  }
}

function pct(part: number, total: number): string {
  if (total === 0) return '0%'
  return `${round((part / total) * 100, 1)}%`
}

function printSummary(s: Summary): void {
  const ls = s.latencyStats
  console.info(`\n[llm] ===== ${s.providerId} =====`)
  console.info(`[llm] calls=${s.total} ok=${s.ok} errors=${s.errors} (timeout=${s.timeouts})`)
  console.info(
    `[llm] json: direct=${s.direct} fenced=${s.fenced} extracted=${s.extracted} repaired=${s.repaired} failed=${s.parseFailed}`,
  )
  console.info(
    `[llm] jsonParseRate=${pct(s.ok - s.parseFailed, s.ok)} schemaValid=${s.schemaValid}/${s.ok} (${pct(s.schemaValid, s.ok)}) constraintClean=${s.constraintClean}/${s.ok} (${pct(s.constraintClean, s.ok)})`,
  )
  console.info(
    `[llm] latency(ms): min=${round(ls.min)} avg=${round(ls.avg)} p50=${round(ls.p50)} p95=${round(ls.p95)} max=${round(ls.max)}`,
  )
  console.info(
    `[llm] expect: emotion ${s.emotionExpectMatched}/${s.emotionExpectTotal}; severity ${s.severityExpectMatched}/${s.severityExpectTotal}`,
  )
  console.info(
    `[llm] issues: ${Object.keys(s.issueCounts).length === 0 ? 'none' : JSON.stringify(s.issueCounts)}`,
  )
  console.info(
    `[llm] tokens: prompt=${s.avgPromptTokens === null ? '-' : round(s.avgPromptTokens, 0)} completion=${s.avgCompletionTokens === null ? '-' : round(s.avgCompletionTokens, 0)}`,
  )
}

function renderMarkdown(
  reportTime: string,
  repeat: number,
  items: { summary: Summary; records: CallRecord[] }[],
): string {
  const lines: string[] = []
  lines.push('# S3 LLM 实测报告（自动生成）')
  lines.push('')
  lines.push(`- 时间：${reportTime}`)
  lines.push(
    `- 测试集：${S3_CASES.length} 条 × ${repeat} 次；提示词草稿见 scripts/spike/s3/prompt.ts`,
  )
  lines.push('- 参数：temperature=0.7，max_tokens=150，response_format=json_object，超时 7200ms')
  lines.push('')
  lines.push(
    '| 供应商·模型 | 调用 | 成功 | JSON 直接 | 围栏/提取/修复 | 解析失败 | Schema 通过 | 约束零违规 | 时延 p50 / p95 / max (ms) | 超时/错误 | 期望命中(emotion/severity) |',
  )
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|')
  for (const { summary: s } of items) {
    lines.push(
      `| ${s.providerId} | ${s.total} | ${s.ok} | ${s.direct} | ${s.fenced + s.extracted + s.repaired} | ${s.parseFailed} | ${s.schemaValid}/${s.ok} (${pct(s.schemaValid, s.ok)}) | ${s.constraintClean}/${s.ok} (${pct(s.constraintClean, s.ok)}) | ${round(s.latencyStats.p50)} / ${round(s.latencyStats.p95)} / ${round(s.latencyStats.max)} | ${s.timeouts}/${s.errors} | ${s.emotionExpectMatched}/${s.emotionExpectTotal} · ${s.severityExpectMatched}/${s.severityExpectTotal} |`,
    )
  }
  for (const { summary: s, records } of items) {
    lines.push('')
    lines.push(`## ${s.providerId} 明细`)
    lines.push('')
    lines.push(
      '| case | # | 时延 ms | 解析 | schema | 违规 | emotion | confidence | severity | bubbles |',
    )
    lines.push('|---|---|---|---|---|---|---|---|---|---|')
    for (const r of records) {
      lines.push(
        `| ${r.caseId} | ${r.repeat} | ${round(r.latencyMs)} | ${r.transportOk ? r.parseMode : `ERR:${r.errorKind ?? 'unknown'}`} | ${r.schemaValid ? 'ok' : 'FAIL'} | ${r.issues.length === 0 ? '-' : r.issues.join('<br>')} | ${r.emotion ?? '-'} | ${r.confidence ?? '-'} | ${r.severity ?? '-'} | ${r.bubbles.replace(/\|/g, '/') || '-'} |`,
      )
    }
    if (Object.keys(s.issueCounts).length > 0) {
      lines.push('')
      lines.push(`约束违规统计：${JSON.stringify(s.issueCounts)}`)
    }
  }
  lines.push('')
  return lines.join('\n')
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const env = loadEnv()
  const providerNames = splitList(argString(args, 'providers', 'dashscope')) as ProviderName[]
  const models = splitList(argString(args, 'models', ''))
  const repeat = Math.max(1, Math.floor(argNumber(args, 'repeat', 2)))

  const { providers, missing } = buildProviders(env, providerNames, models)
  if (missing.length > 0) console.warn(`[llm] 跳过（缺少凭据）: ${missing.join(', ')}`)
  if (providers.length === 0) {
    console.error(
      '[llm] 没有可用的 provider。用法：pnpm spike:s3:llm --providers=mock | dashscope,deepseek --models=qwen-plus,qwen-turbo --repeat=2',
    )
    process.exitCode = 1
    return
  }

  const results: { summary: Summary; records: CallRecord[] }[] = []
  for (const provider of providers) {
    const records = await runProvider(provider, repeat)
    const summary = summarize(provider.id, records)
    printSummary(summary)
    results.push({ summary, records })
  }

  const now = new Date()
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`
  const outDir = resolve(process.cwd(), 'scripts/spike/s3/.out')
  mkdirSync(outDir, { recursive: true })
  const mdPath = resolve(outDir, `llm-report-${stamp}.md`)
  const jsonPath = resolve(outDir, `llm-report-${stamp}.json`)
  writeFileSync(mdPath, renderMarkdown(now.toISOString(), repeat, results), 'utf8')
  writeFileSync(
    jsonPath,
    JSON.stringify({ time: now.toISOString(), repeat, results }, null, 2),
    'utf8',
  )
  console.info(`\n[llm] 报告已保存：${mdPath}`)
  console.info(`[llm] 明细 JSON：${jsonPath}`)
}

void main()
