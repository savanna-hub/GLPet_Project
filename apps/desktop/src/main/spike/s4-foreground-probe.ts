import { app, powerMonitor } from 'electron'
import { performance } from 'node:perf_hooks'

/**
 * S4 桌面感知预研探针（GULU_S4_PROBE=1 时运行，不创建桌宠窗口）：
 * - 每 5s 调用一次 active-win（外部 ESM 依赖，动态 import），记录时延 / 失败 / 前台进程名
 * - 每 5s 调用一次 powerMonitor.getSystemIdleTime()，记录耗时与空闲秒数
 * - 统计采样窗口内的进程 CPU / 内存变化
 * 隐私：只打印进程名与标题长度，不打印窗口标题原文。
 */

const SAMPLE_INTERVAL_MS = 5000

interface ActiveWinResult {
  owner?: { name?: string }
  title?: string
}

type ActiveWinFn = () => Promise<ActiveWinResult | undefined>

interface ActiveWindowSample {
  latencyMs: number
  ok: boolean
  owner: string | null
  titleLength: number
}

interface IdleSample {
  latencyMs: number
  idleSeconds: number
}

interface LatencyStats {
  min: number
  avg: number
  p50: number
  p95: number
  max: number
}

export function summarizeLatency(values: number[]): LatencyStats {
  if (values.length === 0) return { min: 0, avg: 0, p50: 0, p95: 0, max: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const at = (p: number): number =>
    sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] ?? 0
  const sum = sorted.reduce((acc, value) => acc + value, 0)
  return {
    min: sorted[0] ?? 0,
    avg: sum / sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted[sorted.length - 1] ?? 0,
  }
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export async function runS4Probe(durationMs: number): Promise<void> {
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, ms)
    })

  console.info(
    `[gulu][s4] probe start duration=${durationMs / 1000}s interval=${SAMPLE_INTERVAL_MS / 1000}s`,
  )

  powerMonitor.on('resume', () => console.info('[gulu][s4] event: resume'))
  powerMonitor.on('lock-screen', () => console.info('[gulu][s4] event: lock-screen'))
  powerMonitor.on('unlock-screen', () => console.info('[gulu][s4] event: unlock-screen'))

  const cpuStart = process.cpuUsage()
  const rssStart = process.memoryUsage().rss
  const wallStart = performance.now()

  let activeWin: ActiveWinFn | null = null
  let coldImportMs: number | null = null
  try {
    const importStart = performance.now()
    const mod = (await import('active-win')) as unknown as { activeWindow: ActiveWinFn }
    coldImportMs = performance.now() - importStart
    activeWin = mod.activeWindow
  } catch (error) {
    console.error(
      '[gulu][s4] active-win import failed:',
      error instanceof Error ? error.message : error,
    )
  }

  const activeSamples: ActiveWindowSample[] = []
  const idleSamples: IdleSample[] = []
  const sampleCount = Math.max(1, Math.floor(durationMs / SAMPLE_INTERVAL_MS))
  const loopStart = performance.now()

  for (let i = 0; i < sampleCount; i++) {
    const dueAt = loopStart + i * SAMPLE_INTERVAL_MS
    const wait = dueAt - performance.now()
    if (wait > 0) await sleep(wait)

    const idleStart = performance.now()
    const idleSeconds = powerMonitor.getSystemIdleTime()
    const idleLatencyMs = performance.now() - idleStart
    idleSamples.push({ latencyMs: idleLatencyMs, idleSeconds })

    let sample: ActiveWindowSample
    if (activeWin) {
      const callStart = performance.now()
      try {
        const win = await activeWin()
        sample = {
          latencyMs: performance.now() - callStart,
          ok: true,
          owner: win?.owner?.name ?? null,
          titleLength: win?.title?.length ?? 0,
        }
      } catch (error) {
        sample = {
          latencyMs: performance.now() - callStart,
          ok: false,
          owner: null,
          titleLength: 0,
        }
        console.warn('[gulu][s4] active-win error:', error instanceof Error ? error.message : error)
      }
    } else {
      sample = { latencyMs: 0, ok: false, owner: null, titleLength: 0 }
    }
    activeSamples.push(sample)

    console.info(
      `[gulu][s4] #${i + 1} active-win=${round(sample.latencyMs)}ms ok=${sample.ok} owner=${sample.owner ?? '-'} titleLen=${sample.titleLength} | idle=${idleSeconds}s (${round(idleLatencyMs, 3)}ms)`,
    )
  }

  const wallMs = performance.now() - wallStart
  const cpu = process.cpuUsage(cpuStart)
  const rssEnd = process.memoryUsage().rss
  const cpuMs = (cpu.user + cpu.system) / 1000

  const okLatencies = activeSamples.filter((s) => s.ok).map((s) => s.latencyMs)
  const okCount = okLatencies.length
  const failCount = activeSamples.length - okCount
  const stats = summarizeLatency(okLatencies)
  const idleLatencyStats = summarizeLatency(idleSamples.map((s) => s.latencyMs))
  const idleValues = idleSamples.map((s) => s.idleSeconds)

  console.info('[gulu][s4] ===== SUMMARY =====')
  console.info(`[gulu][s4] samples=${activeSamples.length} ok=${okCount} fail=${failCount}`)
  console.info(
    `[gulu][s4] coldImport=${coldImportMs === null ? 'failed' : `${round(coldImportMs)}ms`}`,
  )
  console.info(
    `[gulu][s4] active-win latency ms: min=${round(stats.min)} avg=${round(stats.avg)} p50=${round(stats.p50)} p95=${round(stats.p95)} max=${round(stats.max)}`,
  )
  console.info(
    `[gulu][s4] getSystemIdleTime latency ms: avg=${round(idleLatencyStats.avg, 3)} max=${round(idleLatencyStats.max, 3)}`,
  )
  console.info(`[gulu][s4] idle seconds: ${idleValues.join(', ')}`)
  console.info(
    `[gulu][s4] wall=${round(wallMs / 1000, 1)}s cpu=${round(cpuMs)}ms (${round((cpuMs / wallMs) * 100, 3)}% of main process) rss=${round(rssStart / 1048576, 1)}MB -> ${round(rssEnd / 1048576, 1)}MB`,
  )

  app.exit(okCount > 0 ? 0 : 1)
}
