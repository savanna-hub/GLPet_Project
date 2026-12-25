import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { TTS_TEXT_MAX_CHARS, TTS_UPSTREAM_TIMEOUT_MS } from '@gulu/shared'
import { argString, loadEnv, parseArgs, round, splitList, summarizeLatency } from './env'
import { countChars } from './schema'

/**
 * S3 TTS 试听：Qwen-TTS（qwen3-tts-flash，多模态生成 HTTP 接口，偏二次元 / 萌系音色）。
 * 用法：pnpm exec tsx scripts/spike/s3/run-tts-qwen.ts [--model=qwen3-tts-flash] [--voices=Bella,Bunny,Nini] [--rate=..]
 * 输出到 scripts/spike/s3/.out/tts-qwen/<voice>__<n>.mp3
 */

const DEFAULT_MODEL = 'qwen3-tts-flash'
const DEFAULT_ENDPOINT =
  'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation'
const DEFAULT_VOICES = ['Bella', 'Bunny', 'Nini', 'Mia', 'Momo', 'Pip']
const PHRASES = [
  '咕噜咕噜…嗯，我听见了呀。今天辛苦了呀。',
  '要不要歇一会儿呀？',
  '好呀，回来啦。刚才那口气，算你照顾自己。',
  '这么晚还没睡呀。',
]

interface QwenTtsResponse {
  output?: { audio?: { url?: string } }
  code?: string
  message?: string
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const env = loadEnv()
  const key = env['DASHSCOPE_API_KEY'] ?? ''
  if (!key) {
    console.error('[tts-qwen] 缺少 DASHSCOPE_API_KEY')
    process.exitCode = 1
    return
  }
  const model = argString(args, 'model', DEFAULT_MODEL)
  const endpoint = env['DASHSCOPE_QWEN_TTS_URL'] || DEFAULT_ENDPOINT
  const voicesArg = splitList(argString(args, 'voices', ''))
  const voices = voicesArg.length > 0 ? voicesArg : DEFAULT_VOICES
  const outDir = resolve(process.cwd(), 'scripts/spike/s3/.out/tts-qwen')
  mkdirSync(outDir, { recursive: true })

  const rows: {
    voice: string
    idx: number
    chars: number
    latencyMs: number
    bytes: number
    file: string | null
    error?: string
  }[] = []

  for (const voice of voices) {
    for (let i = 0; i < PHRASES.length; i++) {
      const text = PHRASES[i] ?? ''
      const chars = countChars(text)
      if (chars > TTS_TEXT_MAX_CHARS) continue
      const file = resolve(outDir, `${model}__${voice}__${i + 1}.mp3`)
      const started = performance.now()
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            input: { text, voice, language_type: 'Chinese' },
          }),
          signal: AbortSignal.timeout(TTS_UPSTREAM_TIMEOUT_MS),
        })
        const synthMs = performance.now() - started
        const body = await response.text()
        if (!response.ok) {
          let msg = body.slice(0, 200)
          try {
            const parsed = JSON.parse(body) as { message?: string; error?: { message?: string } }
            msg = parsed.message ?? parsed.error?.message ?? msg
          } catch {
            /* keep raw */
          }
          console.warn(`[tts-qwen] ${voice} #${i + 1} 失败 HTTP ${response.status}: ${msg}`)
          rows.push({
            voice,
            idx: i + 1,
            chars,
            latencyMs: synthMs,
            bytes: 0,
            file: null,
            error: `HTTP ${response.status}: ${msg}`,
          })
          continue
        }
        const data = JSON.parse(body) as QwenTtsResponse
        const url = data.output?.audio?.url
        if (!url) {
          const error = `no audio.url: ${body.slice(0, 200)}`
          console.warn(`[tts-qwen] ${voice} #${i + 1} 失败 ${error}`)
          rows.push({ voice, idx: i + 1, chars, latencyMs: synthMs, bytes: 0, file: null, error })
          continue
        }
        const audioResponse = await fetch(url, {
          signal: AbortSignal.timeout(TTS_UPSTREAM_TIMEOUT_MS),
        })
        const buffer = Buffer.from(await audioResponse.arrayBuffer())
        writeFileSync(file, buffer)
        const totalMs = performance.now() - started
        rows.push({ voice, idx: i + 1, chars, latencyMs: totalMs, bytes: buffer.length, file })
        console.info(
          `[tts-qwen] ${voice} #${i + 1} chars=${chars} total=${round(totalMs)}ms bytes=${buffer.length} -> ${file}`,
        )
      } catch (error) {
        const latencyMs = performance.now() - started
        const message = error instanceof Error ? error.message : String(error)
        console.warn(`[tts-qwen] ${voice} #${i + 1} 异常: ${message}`)
        rows.push({ voice, idx: i + 1, chars, latencyMs, bytes: 0, file: null, error: message })
      }
    }
  }

  const okRows = rows.filter((r) => !r.error)
  console.info(`\n[tts-qwen] ===== SUMMARY (${model}) =====`)
  console.info(
    `[tts-qwen] calls=${rows.length} ok=${okRows.length} failed=${rows.length - okRows.length}`,
  )
  if (okRows.length > 0) {
    const stats = summarizeLatency(okRows.map((r) => r.latencyMs))
    console.info(
      `[tts-qwen] total latency ms: avg=${round(stats.avg)} p50=${round(stats.p50)} p95=${round(stats.p95)} max=${round(stats.max)}`,
    )
  }
  for (const voice of voices) {
    const vOk = okRows.filter((r) => r.voice === voice)
    const vFail = rows.filter((r) => r.voice === voice && r.error)
    console.info(
      `[tts-qwen] ${voice}: ok=${vOk.length} fail=${vFail.length}${vOk.length > 0 ? ` avg=${round(summarizeLatency(vOk.map((r) => r.latencyMs)).avg)}ms` : ''}`,
    )
  }
  console.info(`[tts-qwen] 试听目录：${outDir}`)

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const reportPath = resolve(
    process.cwd(),
    'scripts/spike/s3/.out',
    `tts-qwen-report-${stamp}.json`,
  )
  writeFileSync(
    reportPath,
    JSON.stringify({ time: new Date().toISOString(), model, rows }, null, 2),
    'utf8',
  )
  console.info(`[tts-qwen] 明细 JSON：${reportPath}`)
}

void main()
