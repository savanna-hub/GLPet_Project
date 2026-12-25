import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { ASR_MAX_AUDIO_BYTES, ASR_UPSTREAM_TIMEOUT_MS } from '@gulu/shared'
import { argString, loadEnv, parseArgs, round, sleep, splitList } from './env'

/**
 * S3 ASR 实测（DashScope qwen3-asr-flash，OpenAI 兼容 chat/completions + input_audio Data URI）：
 * 用法：pnpm spike:s3:asr [--files=a.wav,b.mp3] [--model=qwen3-asr-flash] [--mock]
 * 不传 --files 时扫描 scripts/spike/s3/fixtures/ 下的 wav/mp3/m4a/ogg/webm/flac。
 * 仅报告本地文件大小、耗时与识别文本；不写任何日志文件之外的内容。
 */

const DEFAULT_MODEL = 'qwen3-asr-flash'
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
const MIME_BY_EXT: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
  '.flac': 'audio/flac',
}

interface AsrResponse {
  choices?: {
    message?: {
      content?: string | null
      annotations?: unknown
    }
  }[]
  error?: { message?: string }
}

interface AsrRow {
  file: string
  bytes: number
  latencyMs: number
  text: string | null
  annotations?: unknown
  error?: string
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const env = loadEnv()
  const mock = args['mock'] === true
  const model = argString(args, 'model', DEFAULT_MODEL)
  const filesArg = splitList(argString(args, 'files', ''))
  const fixturesDir = resolve(process.cwd(), 'scripts/spike/s3/fixtures')

  let files = filesArg
  if (files.length === 0 && existsSync(fixturesDir)) {
    files = readdirSync(fixturesDir)
      .filter((name) => extname(name).toLowerCase() in MIME_BY_EXT && !name.startsWith('.'))
      .map((name) => resolve(fixturesDir, name))
  }
  if (files.length === 0) {
    console.info(
      '[asr] 没有音频样本。把 16k 单声道 WAV（≤30s、≤2MB）放到 scripts/spike/s3/fixtures/，或用 --files=路径1,路径2 指定（mp3/wav 均可；可先用 pnpm spike:s3:tts 生成的 mp3）。离线自检：pnpm spike:s3:asr --mock --files=任意文件。',
    )
    return
  }

  const key = env['DASHSCOPE_API_KEY'] ?? ''
  if (!mock && !key) {
    console.error(
      '[asr] 缺少 DASHSCOPE_API_KEY（写入 apps/server/.env）。离线自检：pnpm spike:s3:asr --mock --files=...',
    )
    process.exitCode = 1
    return
  }
  const baseUrl = env['DASHSCOPE_BASE_URL'] || DEFAULT_BASE_URL
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
  const rows: AsrRow[] = []

  for (const file of files) {
    const resolved = resolve(process.cwd(), file)
    const ext = extname(resolved).toLowerCase()
    const mime = MIME_BY_EXT[ext]
    if (!existsSync(resolved) || !mime) {
      console.warn(`[asr] 跳过（不存在或格式不支持）: ${file}`)
      continue
    }
    const bytes = statSync(resolved).size
    if (bytes > ASR_MAX_AUDIO_BYTES) {
      console.warn(`[asr] 跳过（${bytes} 字节 > 上限 ${ASR_MAX_AUDIO_BYTES}）: ${file}`)
      continue
    }

    if (mock) {
      await sleep(40)
      const text = `mock-asr: 今天真的好累啊（${basename(resolved)}）`
      rows.push({ file: resolved, bytes, latencyMs: 40, text })
      console.info(`[asr] mock ${basename(resolved)} ${bytes}B 40ms -> "${text}"`)
      continue
    }

    const dataUri = `data:${mime};base64,${readFileSync(resolved).toString('base64')}`
    const started = performance.now()
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            {
              role: 'user',
              content: [{ type: 'input_audio', input_audio: { data: dataUri } }],
            },
          ],
          asr_options: { language: 'zh', enable_itn: false },
        }),
        signal: AbortSignal.timeout(ASR_UPSTREAM_TIMEOUT_MS),
      })
      const latencyMs = performance.now() - started
      if (!response.ok) {
        const body = await response.text().catch(() => '')
        const error = `HTTP ${response.status}: ${body.slice(0, 240)}`
        rows.push({ file: resolved, bytes, latencyMs, text: null, error })
        console.warn(`[asr] ${basename(resolved)} 失败 ${error}`)
        continue
      }
      const data = (await response.json()) as AsrResponse
      const message = data.choices?.[0]?.message
      const text = typeof message?.content === 'string' ? message.content : null
      if (text === null) {
        const error = `no content: ${JSON.stringify(data).slice(0, 240)}`
        rows.push({ file: resolved, bytes, latencyMs, text: null, error })
        console.warn(`[asr] ${basename(resolved)} 失败 ${error}`)
        continue
      }
      rows.push({ file: resolved, bytes, latencyMs, text, annotations: message?.annotations })
      console.info(
        `[asr] ${basename(resolved)} ${bytes}B ${round(latencyMs)}ms -> "${text}" annotations=${JSON.stringify(message?.annotations ?? null).slice(0, 200)}`,
      )
    } catch (error) {
      const latencyMs = performance.now() - started
      const message = error instanceof Error ? error.message : String(error)
      rows.push({ file: resolved, bytes, latencyMs, text: null, error: message })
      console.warn(`[asr] ${basename(resolved)} 异常: ${message}`)
    }
  }

  const okRows = rows.filter((row) => !row.error && row.text !== null)
  console.info(`\n[asr] ===== SUMMARY (${model}, ${mock ? 'mock' : 'dashscope'}) =====`)
  console.info(
    `[asr] files=${rows.length} ok=${okRows.length} failed=${rows.length - okRows.length}`,
  )
  if (okRows.length > 0) {
    const latencies = okRows.map((row) => row.latencyMs)
    console.info(
      `[asr] latency ms: min=${round(Math.min(...latencies))} avg=${round(latencies.reduce((a, b) => a + b, 0) / latencies.length)} max=${round(Math.max(...latencies))}`,
    )
  }
  const outDir = resolve(process.cwd(), 'scripts/spike/s3/.out')
  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const reportPath = resolve(outDir, `asr-report-${stamp}.json`)
  writeFileSync(
    reportPath,
    JSON.stringify({ time: new Date().toISOString(), model, mock, rows }, null, 2),
    'utf8',
  )
  console.info(`[asr] 明细 JSON：${reportPath}`)
}

void main()
