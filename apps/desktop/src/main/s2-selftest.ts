import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { app } from 'electron'
import type { BrowserWindow } from 'electron'

/**
 * S2 技术预研自检（GULU_S2_SELFTEST=1 时运行）：
 * 主进程打开 S2 预研页（合成音源）→ 驱动页面按钮 → 读取页面状态：
 * 录音 → 16k WAV → 声学四元组 → 涟漪电平 → 取消 → 过短误触 → 自动结束 → 错分支 →（可选）上传测速。
 * 真实麦克风与真实 ASR 时延仍需人工按 docs/w1-技术预研-S2-录音与声学记录.md 实测。
 */

interface SelfTestStep {
  name: string
  ok: boolean
  detail?: string
}

interface S2State {
  phase: string
  level: number
  levelPeak: number
  lastKind: 'ok' | 'too_short' | null
  shortDurationMs: number | null
  savedPath: string | null
  asr: {
    status: string
    ok?: boolean
    text?: string | null
    totalMs?: number
    upstreamMs?: number | null
    attempts?: number
    errorCode?: string | null
  }
  recording: {
    kind: 'ok'
    durationMs: number
    sampleRate: number
    wavBytes: number
    header: {
      ok: boolean
      audioFormat: number
      channels: number
      sampleRate: number
      bitsPerSample: number
      dataBytes: number
      totalBytes: number
    }
    features: { rate: string; volume: string; pitch_variance: string; pause: string }
    metrics: {
      durationMs: number
      rmsDbfs: number
      activeRatio: number
      pitchMeanHz: number
      pitchCv: number
      voicedFrames: number
      silenceRatio: number
      longestSilenceMs: number
      burstRatePerSec: number
      totalFrames: number
    }
  } | null
}

interface AutoStopCheckResult {
  ok: boolean
  durationMs: number
  detail: string
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function evalScript<T>(win: BrowserWindow, script: string): Promise<T> {
  return (await win.webContents.executeJavaScript(script, true)) as T
}

async function readState(win: BrowserWindow): Promise<S2State | null> {
  return evalScript<S2State | null>(
    win,
    '(() => (window.__guluS2Test ? window.__guluS2Test.getState() : null))()',
  )
}

async function clickTestId(win: BrowserWindow, testId: string): Promise<boolean> {
  const selector = JSON.stringify(`[data-testid="${testId}"]`)
  return evalScript<boolean>(
    win,
    `(() => { const el = document.querySelector(${selector}); if (!el) return false; el.click(); return true })()`,
  )
}

async function waitForState(
  win: BrowserWindow,
  predicate: (state: S2State) => boolean,
  timeoutMs: number,
): Promise<S2State | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const state = await readState(win)
    if (state && predicate(state)) return state
    await sleep(80)
  }
  return null
}

async function readText(win: BrowserWindow, selector: string): Promise<string> {
  return evalScript<string>(
    win,
    `(() => document.querySelector(${JSON.stringify(selector)})?.textContent ?? '')()`,
  )
}

export async function runS2SelfTest(
  win: BrowserWindow,
  options: { testAsr: boolean },
): Promise<void> {
  const steps: SelfTestStep[] = []
  const record = (name: string, ok: boolean, detail?: string): void => {
    steps.push({ name, ok, detail })
  }
  const finish = (): void => {
    const failed = steps.filter((s) => !s.ok)
    console.info(
      `[gulu][selftest] S2 self-test: ${steps.length - failed.length}/${steps.length} passed`,
    )
    for (const step of steps) {
      console.info(
        `[gulu][selftest] ${step.ok ? 'PASS' : 'FAIL'} ${step.name}${step.detail ? ` (${step.detail})` : ''}`,
      )
    }
    app.exit(failed.length === 0 ? 0 : 1)
  }
  const guard = setTimeout(() => {
    console.error('[gulu][selftest] S2 timeout')
    app.exit(1)
  }, 45000)

  try {
    await sleep(600)
    let state = await readState(win)
    const title = await readText(win, '.s2-title')
    const badge = await readText(win, '.s2-badge')
    record(
      'S2 预研页渲染（合成音源模式）',
      state !== null && state.phase === 'idle' && title.includes('S2') && badge.includes('合成'),
      `phase=${state?.phase ?? 'null'}`,
    )

    // 1) 正常录音 ~1.3s（合成 220Hz 正弦，幅度 0.12 → 音量 normal / 音高平 / 停顿短）
    const clicked = await clickTestId(win, 'toggle')
    const recordingState = await waitForState(win, (s) => s.phase === 'recording', 4000)
    record(
      '「竖起耳朵」→ 进入录音态',
      clicked && recordingState !== null,
      recordingState ? `phase=${recordingState.phase}` : 'timeout',
    )
    await sleep(1300)
    state = await readState(win)
    const midLevel = state?.level ?? 0
    const statusText = await readText(win, '[data-testid="status"]')
    record(
      '录音中电平驱动涟漪（data-level）',
      midLevel > 0.25,
      `level=${midLevel.toFixed(2)} status="${statusText}"`,
    )
    await clickTestId(win, 'toggle')
    state = await waitForState(
      win,
      (s) => s.lastKind === 'ok' && s.recording !== null && s.phase === 'done',
      4000,
    )
    const rec = state?.recording ?? null
    record(
      '停止 → 16kHz 单声道 16bit WAV（RIFF 头与 data 长度一致）',
      rec !== null &&
        rec.sampleRate === 16000 &&
        rec.header.ok &&
        rec.header.audioFormat === 1 &&
        rec.header.channels === 1 &&
        rec.header.bitsPerSample === 16 &&
        rec.header.sampleRate === 16000 &&
        rec.header.dataBytes === rec.wavBytes - 44,
      rec ? `${rec.wavBytes}B headerOk=${rec.header.ok}` : 'null',
    )
    record(
      '录音时长合理（约 1.1–2.0s）',
      rec !== null && rec.durationMs >= 1100 && rec.durationMs <= 2000,
      rec ? `${rec.durationMs}ms` : 'null',
    )
    record(
      '声学四元组：音量 normal / 音高起伏 low / 停顿 short',
      rec !== null &&
        rec.features.volume === 'normal' &&
        rec.features.pitch_variance === 'low' &&
        rec.features.pause === 'short' &&
        ['slow', 'normal', 'fast'].includes(rec.features.rate),
      rec ? JSON.stringify(rec.features) : 'null',
    )
    const resultText = await readText(win, '[data-testid="result"]')
    record(
      '结果面板展示格式与四元组中文映射',
      resultText.includes('16kHz') &&
        resultText.includes('语速：') &&
        resultText.includes('音量：'),
    )

    // 2) 保存样本（IPC → 主进程写 .out/s2，验证后删除）
    await clickTestId(win, 'save')
    const savedState = await waitForState(win, (s) => s.savedPath !== null, 2000)
    const savedPath = savedState?.savedPath ?? null
    const savedOk = savedPath !== null && existsSync(savedPath)
    record('「保存样本」→ 主进程写入 .out/s2', savedOk, savedPath ?? 'null')
    if (savedOk && savedPath) rmSync(savedPath, { force: true })

    // 3) 上传测速闭环（可选：本地 asr-dev-server 运行，可用 --mock）
    if (options.testAsr) {
      await clickTestId(win, 'upload')
      const asrState = await waitForState(win, (s) => s.asr.status === 'done', 8000)
      record(
        '上传识别：renderer → main → POST /api/asr → effect 闭环',
        asrState !== null &&
          asrState.asr.ok === true &&
          typeof asrState.asr.text === 'string' &&
          (asrState.asr.totalMs ?? -1) >= 0,
        asrState
          ? `total=${asrState.asr.totalMs}ms upstream=${asrState.asr.upstreamMs}ms attempts=${asrState.asr.attempts}`
          : 'timeout',
      )
      await sleep(150)
    }

    const shotPath = process.env['GULU_SPIKE_SCREENSHOT']
    if (shotPath) {
      const image = await win.webContents.capturePage()
      writeFileSync(shotPath, image.toPNG())
      console.info(`[gulu][selftest] screenshot saved: ${shotPath}`)
    }

    // 4) 自动结束路径（可配置上限 1.2s 代理 30s 上限）
    const autoStop = await evalScript<AutoStopCheckResult>(
      win,
      'window.__guluS2Test.runAutoStopCheck()',
    )
    record('到达上限自动结束（1.2s 可配置上限）', autoStop?.ok === true, JSON.stringify(autoStop))

    // 5) 取消：丢弃内容，不产出录音
    await clickTestId(win, 'clear')
    await sleep(120)
    await clickTestId(win, 'toggle')
    const cancelRecording = await waitForState(win, (s) => s.phase === 'recording', 4000)
    await sleep(200)
    await clickTestId(win, 'cancel')
    const cancelState = await waitForState(win, (s) => s.phase === 'idle', 3000)
    record(
      '取消：回到待机且不产出录音',
      cancelRecording !== null &&
        cancelState !== null &&
        cancelState.recording === null &&
        cancelState.lastKind === null,
      cancelState ? `phase=${cancelState.phase}` : 'timeout',
    )

    // 6) 过短 <0.8s 判误触
    await clickTestId(win, 'toggle')
    const shortRec = await waitForState(win, (s) => s.phase === 'recording', 4000)
    await sleep(120)
    await clickTestId(win, 'toggle')
    const shortState = await waitForState(win, (s) => s.lastKind === 'too_short', 3000)
    const shortText = await readText(win, '[data-testid="too-short"]')
    record(
      '<0.8s 判误触：不产出录音，提示「没听清」',
      shortRec !== null &&
        shortState !== null &&
        shortState.recording === null &&
        shortText.includes('没听清'),
      shortState ? `duration=${shortState.shortDurationMs}ms` : 'timeout',
    )

    // 7) 无权限分支（强制 NotAllowedError）
    await evalScript<boolean>(
      win,
      "(() => { window.__guluS2Test.setForcedError('NotAllowedError'); return true })()",
    )
    await clickTestId(win, 'toggle')
    const deniedState = await waitForState(win, (s) => s.phase === 'error', 3000)
    const errorText = await readText(win, '[data-testid="error"]')
    const hasSettingsButton = await evalScript<boolean>(
      win,
      '!!document.querySelector(\'[data-testid="open-mic-settings"]\')',
    )
    const bodyText = await readText(win, 'body')
    record(
      '无权限：人设化文案 + 打开麦克风设置入口（无英文报错外露）',
      deniedState !== null &&
        errorText.includes('耳朵打不开') &&
        hasSettingsButton &&
        !bodyText.includes('NotAllowedError'),
      errorText.slice(0, 30),
    )

    // 8) 设备占用分支（强制 NotReadableError）
    await evalScript<boolean>(
      win,
      "(() => { window.__guluS2Test.setForcedError('NotReadableError'); return true })()",
    )
    await sleep(80)
    await clickTestId(win, 'toggle')
    let busyText = ''
    const busyDeadline = Date.now() + 3000
    while (Date.now() < busyDeadline) {
      busyText = await readText(win, '[data-testid="error"]')
      const current = await readState(win)
      if (busyText.includes('占用了') && current?.phase === 'error') break
      await sleep(60)
    }
    record('设备占用：人设化文案（建议先打字）', busyText.includes('占用了'), busyText.slice(0, 30))
    await evalScript<boolean>(
      win,
      '(() => { window.__guluS2Test.setForcedError(null); return true })()',
    )

    clearTimeout(guard)
    finish()
  } catch (error) {
    clearTimeout(guard)
    console.error('[gulu][selftest] failed:', error instanceof Error ? error.message : error)
    app.exit(1)
  }
}
