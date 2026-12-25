import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { IPC_CHANNELS, PET_WINDOW_HEIGHT, PET_WINDOW_WIDTH, UiIntentSchema } from '@gulu/shared'
import type { DragEndedReason, SavedWindowState, UiIntent } from '@gulu/shared'
import { clampToWorkArea, defaultWindowPosition } from './bounds'
import type { Point, Size } from './bounds'
import { runS1SelfTest } from '../selftest'
import { readWindowState, writeWindowState } from './window-state'

const WINDOW_SIZE: Size = { width: PET_WINDOW_WIDTH, height: PET_WINDOW_HEIGHT }
/** 约 60Hz 光标跟随循环（实现方案 §3.8 第 6 步） */
const DRAG_TICK_MS = 16
/** 2s 内光标无位移自动结束拖拽兜底（实现方案 §3.8 第 6 步） */
const DRAG_IDLE_END_MS = 2000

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
  /** GULU_S1_SELFTEST=1：加载完成后自动跑 S1 自检并退出 */
  selfTest: boolean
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

function resolveInitialPosition(saved: SavedWindowState | null): Point {
  if (saved) {
    const display = screen.getAllDisplays().find((d) => d.id === saved.displayId)
    if (display) {
      return clampToWorkArea(WINDOW_SIZE, { x: saved.x, y: saved.y }, display.workArea)
    }
    // 原显示器已断开：落到主屏默认位置
  }
  return defaultWindowPosition(WINDOW_SIZE, screen.getPrimaryDisplay().workArea)
}

/**
 * 创建桌宠主窗口 —— S1 技术预研：透明窗 + 点击穿透 + 拖动 + 位置约束。
 * 规范见实现方案 §3.8（第一周必须打通）。
 */
export function createPetWindow(options: PetWindowOptions): PetWindowController {
  const initialPosition = resolveInitialPosition(readWindowState(options.stateFilePath))

  const win = new BrowserWindow({
    width: WINDOW_SIZE.width,
    height: WINDOW_SIZE.height,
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

  if (!options.rectFallback) {
    // 默认穿透并转发 mousemove；renderer 命中交互区域后经 IPC 切回 ignore=false
    win.setIgnoreMouseEvents(true, { forward: true })
  }

  // 安全基线（实现方案 §3.11）：禁止任意导航与新窗口
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  win.once('ready-to-show', () => win.showInactive())

  if (options.rendererUrl) {
    void win.loadURL(options.rendererUrl)
  } else {
    void win.loadFile(options.indexHtmlPath)
  }

  let dragState: DragState | null = null
  let lastIgnoreState = !options.rectFallback

  const persistPosition = (): void => {
    if (win.isDestroyed()) return
    const [x = 0, y = 0] = win.getPosition()
    const display = screen.getDisplayMatching({
      x,
      y,
      width: WINDOW_SIZE.width,
      height: WINDOW_SIZE.height,
    })
    writeWindowState(options.stateFilePath, { displayId: display.id, x, y })
  }

  const applyIgnoreMouse = (ignore: boolean): void => {
    if (options.rectFallback || win.isDestroyed()) return
    lastIgnoreState = ignore
    if (ignore) {
      win.setIgnoreMouseEvents(true, { forward: true })
    } else {
      win.setIgnoreMouseEvents(false)
    }
  }

  const sendEffect = (effect: { type: 'window/drag-ended'; reason: DragEndedReason }): void => {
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
          WINDOW_SIZE,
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
    const next = defaultWindowPosition(WINDOW_SIZE, screen.getPrimaryDisplay().workArea)
    win.setPosition(next.x, next.y)
    persistPosition()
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
      width: WINDOW_SIZE.width,
      height: WINDOW_SIZE.height,
    })
    const next = clampToWorkArea(WINDOW_SIZE, { x, y }, display.workArea)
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

  return {
    show: () => {
      if (!win.isDestroyed()) win.showInactive()
    },
  }
}
