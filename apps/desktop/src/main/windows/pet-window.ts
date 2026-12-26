import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, screen, shell } from 'electron'
import type { MediaAccessPermissionRequest } from 'electron'
import {
  ASR_MAX_AUDIO_BYTES,
  IPC_CHANNELS,
  PET_WINDOW_HEIGHT,
  PET_WINDOW_WIDTH,
  UiIntentSchema,
} from '@gulu/shared'
import type { DesktopEffect, DragEndedReason, SavedWindowState, UiIntent } from '@gulu/shared'
import { clampToWorkArea, defaultWindowPosition } from './bounds'
import type { Point, Size } from './bounds'
import { runS1SelfTest } from '../selftest'
import { runS2SelfTest } from '../s2-selftest'
import { requestS2Asr } from '../spike/s2-asr'
import type { S2AsrOutcome } from '../spike/s2-asr'
import { readWindowState, writeWindowState } from './window-state'

/** 约 60Hz 光标跟随循环（实现方案 §3.8 第 6 步） */
const DRAG_TICK_MS = 16
/** 2s 内光标无位移自动结束拖拽兜底（实现方案 §3.8 第 6 步） */
const DRAG_IDLE_END_MS = 2000
/** S2 预研页窗口尺寸（仅预研页使用，产品主窗仍为 PRD 固定 360×420） */
const S2_WINDOW_SIZE: Size = { width: 420, height: 580 }

export interface PetWindowOptions {
  preloadPath: string
  indexHtmlPath: string
  /** 开发态 electron-vite 注入；生产为 undefined（走 loadFile） */
  rendererUrl: string | undefined
  /** FF_RECT_FALLBACK：透明窗降级为不透明矩形小窗（PRD §10.1 / 实现方案 §3.8 第 9 步） */
  rectFallback: boolean
  /** 默认 false：不抢焦点；置 true 用于 S1 对比验证 */
  focusable: boolean
  stateFilePath: string
  /** S1 自检：加载完成后自动跑 S1 自检并退出 */
  selfTest: boolean
  /** 's1' 点击穿透预研页（默认）；'s2' 录音与声学预研页（窗口常交互，不做穿透切换） */
  mode: 's1' | 's2'
  /** S2 自检：用合成音源自动跑录音链路并退出 */
  s2SelfTest: boolean
  /** S2 自检附带上传测速（需要本地 asr-dev-server 运行，可配 --mock） */
  s2SelfTestAsr: boolean
  /** 模拟 getUserMedia 错误（denied / busy / nodevice），用于人工验证错误分支 */
  s2ForcedError: string | undefined
  /** 本地代理地址（GULU_API_BASE，默认 http://localhost:8787） */
  apiBase: string
  /** S2 样本另存目录（仅开发态手动点「保存样本」时写入） */
  s2SaveDir: string
}

export interface PetWindowController {
  show(): void
}

interface DragState {
  offsetX: number
  offsetY: number
  timer: ReturnType<typeof setInterval>
  lastCursor: Point
  stillSince: number
}

function resolveInitialPosition(saved: SavedWindowState | null, size: Size): Point {
  if (saved) {
    const display = screen.getAllDisplays().find((d) => d.id === saved.displayId)
    if (display) {
      return clampToWorkArea(size, { x: saved.x, y: saved.y }, display.workArea)
    }
    // 原显示器已断开：落到主屏默认位置
  }
  return defaultWindowPosition(size, screen.getPrimaryDisplay().workArea)
}

/**
 * 创建桌宠主窗口 —— S1 技术预研：透明窗 + 点击穿透 + 拖动 + 位置约束。
 * 规范见实现方案 §3.8（第一周必须打通）；mode='s2' 时复用同一窗口承载录音预研页。
 */
export function createPetWindow(options: PetWindowOptions): PetWindowController {
  const windowSize =
    options.mode === 's2'
      ? S2_WINDOW_SIZE
      : {
          width: PET_WINDOW_WIDTH,
          height: PET_WINDOW_HEIGHT,
        }
  const initialPosition = resolveInitialPosition(readWindowState(options.stateFilePath), windowSize)
  const interactiveByDefault = options.mode === 's2'

  const win = new BrowserWindow({
    width: windowSize.width,
    height: windowSize.height,
    x: initialPosition.x,
    y: initialPosition.y,
    show: false,
    transparent: !options.rectFallback,
    backgroundColor: options.rectFallback ? '#FFF9F0' : '#00000000',
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: options.focusable,
    webPreferences: {
      preload: options.preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  win.setAlwaysOnTop(true, 'floating')

  if (!options.rectFallback && !interactiveByDefault) {
    // 默认穿透并转发 mousemove；renderer 命中交互区域后经 IPC 切回 ignore=false
    win.setIgnoreMouseEvents(true, { forward: true })
  }

  // 安全基线（实现方案 §3.11）：只允许本窗口申请麦克风（audio），其余权限一律拒绝
  const allowedContents = win.webContents
  win.webContents.session.setPermissionCheckHandler((webContents, permission, _origin, details) => {
    if (permission !== 'media') return false
    return webContents === allowedContents && details.mediaType === 'audio'
  })
  win.webContents.session.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      if (webContents !== allowedContents || permission !== 'media') {
        callback(false)
        return
      }
      const mediaTypes = (details as MediaAccessPermissionRequest).mediaTypes ?? []
      callback(mediaTypes.length > 0 && mediaTypes.every((type) => type === 'audio'))
    },
  )

  // 安全基线（实现方案 §3.11）：禁止任意导航与新窗口
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  win.once('ready-to-show', () => win.showInactive())

  const query: Record<string, string> = {}
  if (options.mode === 's2') {
    query['mode'] = 's2'
    if (options.s2ForcedError) query['forceError'] = options.s2ForcedError
    if (options.s2SelfTest) query['synthetic'] = 'tone'
  }
  if (options.rendererUrl) {
    const target = new URL(options.rendererUrl)
    for (const [key, value] of Object.entries(query)) target.searchParams.set(key, value)
    void win.loadURL(target.toString())
  } else if (Object.keys(query).length > 0) {
    void win.loadFile(options.indexHtmlPath, { query })
  } else {
    void win.loadFile(options.indexHtmlPath)
  }

  let dragState: DragState | null = null
  let lastIgnoreState = !options.rectFallback && !interactiveByDefault

  const persistPosition = (): void => {
    if (win.isDestroyed()) return
    const [x = 0, y = 0] = win.getPosition()
    const display = screen.getDisplayMatching({
      x,
      y,
      width: windowSize.width,
      height: windowSize.height,
    })
    writeWindowState(options.stateFilePath, { displayId: display.id, x, y })
  }

  const applyIgnoreMouse = (ignore: boolean): void => {
    if (options.rectFallback || interactiveByDefault || win.isDestroyed()) return
    lastIgnoreState = ignore
    if (ignore) {
      win.setIgnoreMouseEvents(true, { forward: true })
    } else {
      win.setIgnoreMouseEvents(false)
    }
  }

  const sendEffect = (effect: DesktopEffect): void => {
    if (win.isDestroyed()) return
    win.webContents.send(IPC_CHANNELS.effect, effect)
  }

  const stopDrag = (reason: DragEndedReason, notifyRenderer: boolean): void => {
    if (!dragState) return
    clearInterval(dragState.timer)
    dragState = null
    persistPosition()
    if (notifyRenderer) sendEffect({ type: 'window/drag-ended', reason })
  }

  const startDrag = (): void => {
    if (dragState || win.isDestroyed()) return
    const cursor = screen.getCursorScreenPoint()
    const [windowX = 0, windowY = 0] = win.getPosition()
    dragState = {
      offsetX: cursor.x - windowX,
      offsetY: cursor.y - windowY,
      lastCursor: cursor,
      stillSince: Date.now(),
      timer: setInterval(() => {
        if (!dragState || win.isDestroyed()) return
        const current = screen.getCursorScreenPoint()
        if (current.x !== dragState.lastCursor.x || current.y !== dragState.lastCursor.y) {
          dragState.lastCursor = current
          dragState.stillSince = Date.now()
        } else if (Date.now() - dragState.stillSince >= DRAG_IDLE_END_MS) {
          stopDrag('idle-timeout', true)
          return
        }
        // 始终钳制在光标所在显示器的工作区内（多屏基础支持，PRD F1）
        const display = screen.getDisplayNearestPoint(current)
        const next = clampToWorkArea(
          windowSize,
          { x: current.x - dragState.offsetX, y: current.y - dragState.offsetY },
          display.workArea,
        )
        win.setPosition(next.x, next.y)
      }, DRAG_TICK_MS),
    }
    // 拖拽期间保持可交互，避免指针滑出命中区导致拖动中断（实现方案 §3.8 第 4 步）
    applyIgnoreMouse(false)
  }

  const resetPosition = (): void => {
    const next = defaultWindowPosition(windowSize, screen.getPrimaryDisplay().workArea)
    win.setPosition(next.x, next.y)
    persistPosition()
  }

  // ---- S2 预研：上传测速 / 保存样本 / 打开麦克风系统设置 ----

  const runSpikeS2Asr = async (audioBase64: string, durationMs: number): Promise<void> => {
    const wav = new Uint8Array(Buffer.from(audioBase64, 'base64'))
    let outcome: S2AsrOutcome
    if (wav.byteLength === 0 || wav.byteLength > ASR_MAX_AUDIO_BYTES) {
      outcome = {
        ok: false,
        attempts: 0,
        totalMs: 0,
        upstreamMs: null,
        text: null,
        errorCode: 'invalid',
        httpStatus: null,
        requestId: null,
      }
    } else {
      outcome = await requestS2Asr({ apiBase: options.apiBase, wav, durationMs })
    }
    sendEffect({ type: 'spike/s2-asr-result', ...outcome })
    // 只记字段白名单：不打印音频、不打印转写文本
    console.info(
      `[gulu][s2] asr ok=${outcome.ok} attempts=${outcome.attempts} totalMs=${outcome.totalMs} upstreamMs=${outcome.upstreamMs ?? '-'} status=${outcome.httpStatus ?? '-'} error=${outcome.errorCode ?? '-'} requestId=${outcome.requestId ?? '-'}`,
    )
  }

  const runSpikeS2Save = (audioBase64: string, durationMs: number): void => {
    try {
      mkdirSync(options.s2SaveDir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const filePath = join(options.s2SaveDir, `s2-sample-${Math.round(durationMs)}ms-${stamp}.wav`)
      writeFileSync(filePath, Buffer.from(audioBase64, 'base64'))
      sendEffect({ type: 'spike/s2-saved', ok: true, path: filePath, error: null })
      console.info(`[gulu][s2] sample saved durationMs=${Math.round(durationMs)} (dev-only)`)
    } catch {
      sendEffect({ type: 'spike/s2-saved', ok: false, path: null, error: 'write-failed' })
      console.warn('[gulu][s2] sample save failed')
    }
  }

  const handleIntent = (intent: UiIntent): void => {
    switch (intent.type) {
      case 'window/set-ignore-mouse':
        // 拖拽中保持 ignore=false（实现方案 §3.8 第 4 步）
        if (dragState) return
        applyIgnoreMouse(intent.ignore)
        return
      case 'pet/drag-start':
        startDrag()
        return
      case 'pet/drag-end':
        stopDrag('pointer-up', true)
        return
      case 'window/reset-position':
        resetPosition()
        return
      case 'app/quit':
        app.quit()
        return
      case 'spike/s2-asr-request':
        void runSpikeS2Asr(intent.audioBase64, intent.durationMs)
        return
      case 'spike/s2-save-wav':
        runSpikeS2Save(intent.audioBase64, intent.durationMs)
        return
      case 'spike/open-mic-settings':
        if (options.mode === 's2') void shell.openExternal('ms-settings:privacy-microphone')
        return
      case 'pet/click':
      case 'pet/double-click':
      case 'pet/longpress-start':
      case 'pet/context-menu':
        console.info(`[gulu][spike] intent: ${intent.type}`)
        return
    }
  }

  ipcMain.handle(IPC_CHANNELS.intent, (event, payload: unknown) => {
    if (event.sender !== win.webContents) return
    const parsed = UiIntentSchema.safeParse(payload)
    if (!parsed.success) {
      // 校验失败只记 warn，不抛到 UI（实现方案 §3.3）
      console.warn(`[gulu] invalid intent ignored (${parsed.error.issues.length} issue(s))`)
      return
    }
    handleIntent(parsed.data)
  })

  // 屏幕变化后把窗口拉回可视工作区（PRD F1 验收 / 实现方案 §3.2）
  const ensureInWorkArea = (): void => {
    if (win.isDestroyed() || dragState) return
    const [x = 0, y = 0] = win.getPosition()
    const display = screen.getDisplayMatching({
      x,
      y,
      width: windowSize.width,
      height: windowSize.height,
    })
    const next = clampToWorkArea(windowSize, { x, y }, display.workArea)
    if (next.x !== x || next.y !== y) {
      win.setPosition(next.x, next.y)
      persistPosition()
    }
  }
  screen.on('display-metrics-changed', ensureInWorkArea)
  screen.on('display-removed', ensureInWorkArea)
  screen.on('display-added', ensureInWorkArea)

  // 窗口失焦兜底结束拖拽（实现方案 §3.8 第 6 步）
  win.on('blur', () => stopDrag('blur', true))

  win.on('closed', () => {
    if (dragState) {
      clearInterval(dragState.timer)
      dragState = null
    }
    ipcMain.removeHandler(IPC_CHANNELS.intent)
    screen.removeListener('display-metrics-changed', ensureInWorkArea)
    screen.removeListener('display-removed', ensureInWorkArea)
    screen.removeListener('display-added', ensureInWorkArea)
  })

  if (options.selfTest) {
    win.webContents.once('did-finish-load', () => {
      void runS1SelfTest(win, () => lastIgnoreState)
    })
  }
  if (options.mode === 's2' && options.s2SelfTest) {
    win.webContents.once('did-finish-load', () => {
      void runS2SelfTest(win, { testAsr: options.s2SelfTestAsr })
    })
  }

  return {
    show: () => {
      if (!win.isDestroyed()) win.showInactive()
    },
  }
}
