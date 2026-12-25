import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { TTS_TEXT_MAX_CHARS, TTS_UPSTREAM_TIMEOUT_MS } from '@gulu/shared'
import {
  argNumber,
  argString,
  loadEnv,
  parseArgs,
  round,
  sleep,
  splitList,
  summarizeLatency,
} from './env'
import { countChars } from './schema'

/**
 * S3 TTS 试听与实测（DashScope CosyVoice HTTP API 非流式）：
 * - 每个音色合成若干句短台词（≤60 字），保存到 scripts/spike/s3/.out/tts/ 供试听
 * - 记录提交耗时 / 下载耗时 / 总耗时 / 文件大小
 * 用法：pnpm spike:s3:tts --model=cosyvoice-v3-flash [--voices=longwan_v3,longyingtao_v3] [--format=mp3] [--mock]
 */

const DEFAULT_MODEL = 'cosyvoice-v3-flash'
const DEFAULT_ENDPOINT =
  'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer'
const DEFAULT_RATE = 0.9

const DEFAULT_VOICES: Record<string, string[]> = {
  'cosyvoice-v3-flash': ['longwan_v3', 'longyingtao_v3', 'longxiaochun_v3', 'longanhuan_v3'],
  'cosyvoice-v2': ['longanrou', 'longyingtian', 'longyingtao', 'longwanjun'],
}

const TTS_PHRASES = [
  '嗯，我听见了。今天辛苦了。',
  '咕噜咕噜…',
  '好，回来啦。刚才那口气，算你照顾自己。',
  '这么晚还没睡呀。',
]

interface TtsResponse {
  output?: { audio?: { url?: string } }
  code?: string
  message?: string
}

interface TtsRow {
  model: string
  voice: string
  phraseIndex: number
  chars: number
  synthMs: number
  downloadMs: number
  totalMs: number
  bytes: number
  file: string | null
  error?: string
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const env = loadEnv()
  const mock = args['mock'] === true || argString(args, 'provider', '') === 'mock'
  const model = argString(args, 'model', DEFAULT_MODEL)
  const format = argString(args, 'format', 'mp3')
  const rate = argNumber(args, 'rate', DEFAULT_RATE)
  const pitch = argNumber(args, 'pitch', 1.0)
  const tag = argString(args, 'tag', '')
  const instruction = argString(args, 'instruction', '')
  const voicesArg = splitList(argString(args, 'voices', ''))
  const voices =
    voicesArg.length > 0
      ? voicesArg
      : (DEFAULT_VOICES[model] ?? DEFAULT_VOICES[DEFAULT_MODEL] ?? [])

  const key = env['DASHSCOPE_API_KEY'] ?? ''
  if (!mock && !key) {
    console.error(
      '[tts] 缺少 DASHSCOPE_API_KEY（写入 apps/server/.env）。离线自检：pnpm spike:s3:tts --mock',
    )
    process.exitCode = 1
    return
  }
  const endpoint = env['DASHSCOPE_TTS_URL'] || DEFAULT_ENDPOINT
  const outDir = resolve(process.cwd(), 'scripts/spike/s3/.out/tts')
  mkdirSync(outDir, { recursive: true })

  const rows: TtsRow[] = []

  for (const voice of voices) {
    for (let i = 0; i < TTS_PHRASES.length; i++) {
      const text = TTS_PHRASES[i] ?? ''
      const chars = countChars(text)
      if (chars > TTS_TEXT_MAX_CHARS) {
        console.warn(`[tts] 跳过超过 ${TTS_TEXT_MAX_CHARS} 字的文本: ${text}`)
        continue
      }
      const fileName = `${model}__${voice}__${i + 1}${tag ? `__${tag}` : ''}.${format}`
      const filePath = resolve(outDir, fileName)

      if (mock) {
        await sleep(30)
        const fake = `mock audio (${format}) for ${voice}: ${text}`
        writeFileSync(filePath, fake, 'utf8')
        rows.push({
          model,
          voice,
          phraseIndex: i + 1,
          chars,
          synthMs: 20,
          downloadMs: 10,
          totalMs: 30,
          bytes: Buffer.byteLength(fake),
          file: filePath,
        })
        console.info(`[tts] mock ${voice} #${i + 1} "${text}" -> ${fileName}`)
        continue
      }

      const started = performance.now()
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            input: {
              text,
              voice,
              format,
              sample_rate: 24000,
              rate,
              pitch,
              ...(instruction ? { instruction } : {}),
            },
          }),
          signal: AbortSignal.timeout(TTS_UPSTREAM_TIMEOUT_MS),
        })
        const synthMs = performance.now() - started
        if (!response.ok) {
          const body = await response.text().catch(() => '')
          const error = `HTTP ${response.status}: ${body.slice(0, 240)}`
          console.warn(`[tts] ${voice} #${i + 1} 失败 ${error}`)
          rows.push({
            model,
            voice,
            phraseIndex: i + 1,
            chars,
            synthMs,
            downloadMs: 0,
            totalMs: synthMs,
            bytes: 0,
            file: null,
            error,
          })
          continue
        }
        const data = (await response.json()) as TtsResponse
        const url = data.output?.audio?.url
        if (!url) {
          const error = `no output.audio.url: ${JSON.stringify(data).slice(0, 240)}`
          console.warn(`[tts] ${voice} #${i + 1} 失败 ${error}`)
          rows.push({
            model,
            voice,
            phraseIndex: i + 1,
            chars,
            synthMs,
            downloadMs: 0,
            totalMs: synthMs,
            bytes: 0,
            file: null,
            error,
          })
          continue
        }
        const downloadStart = performance.now()
        const audioResponse = await fetch(url, {
          signal: AbortSignal.timeout(TTS_UPSTREAM_TIMEOUT_MS),
        })
        if (!audioResponse.ok) throw new Error(`audio download HTTP ${audioResponse.status}`)
        const buffer = Buffer.from(await audioResponse.arrayBuffer())
        const downloadMs = performance.now() - downloadStart
        writeFileSync(filePath, buffer)
        const totalMs = synthMs + downloadMs
        rows.push({
          model,
          voice,
          phraseIndex: i + 1,
          chars,
          synthMs,
          downloadMs,
          totalMs,
          bytes: buffer.length,
          file: filePath,
        })
        console.info(
          `[tts] ${voice} #${i + 1} chars=${chars} synth=${round(synthMs)}ms download=${round(downloadMs)}ms total=${round(totalMs)}ms bytes=${buffer.length} -> ${fileName}`,
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.warn(`[tts] ${voice} #${i + 1} 异常: ${message}`)
        const latency = performance.now() - started
        rows.push({
          model,
          voice,
          phraseIndex: i + 1,
          chars,
          synthMs: latency,
          downloadMs: 0,
          totalMs: latency,
          bytes: 0,
          file: null,
          error: message,
        })
      }
    }
  }

  const okRows = rows.filter((row) => !row.error)
  console.info(`\n[tts] ===== SUMMARY (${model}, ${mock ? 'mock' : 'dashscope'}) =====`)
  console.info(
    `[tts] calls=${rows.length} ok=${okRows.length} failed=${rows.length - okRows.length}`,
  )
  const latency = summarizeLatency(okRows.map((row) => row.totalMs))
  console.info(
    `[tts] total latency ms: min=${round(latency.min)} avg=${round(latency.avg)} p50=${round(latency.p50)} p95=${round(latency.p95)} max=${round(latency.max)}`,
  )
  for (const voice of voices) {
    const voiceOk = okRows.filter((row) => row.voice === voice)
    if (voiceOk.length > 0) {
      const voiceLatency = summarizeLatency(voiceOk.map((row) => row.totalMs))
      console.info(
        `[tts] ${voice}: avg=${round(voiceLatency.avg)}ms p95=${round(voiceLatency.p95)}ms avgBytes=${round(voiceOk.reduce((s, r) => s + r.bytes, 0) / voiceOk.length, 0)}`,
      )
    }
  }
  console.info(`[tts] 试听文件目录：${outDir}`)

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const reportPath = resolve(process.cwd(), 'scripts/spike/s3/.out', `tts-report-${stamp}.json`)
  writeFileSync(
    reportPath,
    JSON.stringify({ time: new Date().toISOString(), model, mock, rows }, null, 2),
    'utf8',
  )
  console.info(`[tts] 明细 JSON：${reportPath}`)
}

void main()
