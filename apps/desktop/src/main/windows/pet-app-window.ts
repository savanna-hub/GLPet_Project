import { app, BrowserWindow, ipcMain, screen } from 'electron'
import type { MediaAccessPermissionRequest } from 'electron'
import type { CoreRuntime } from '@gulu/core'
import {
  IPC_CHANNELS,
  PET_WINDOW_HEIGHT,
  PET_WINDOW_WIDTH,
  UiIntentSchema,
  type CoreEffect,
  type CoreSnapshot,
  type DesktopEffect,
  type UiIntent,
  type WindowState,
} from '@gulu/shared'
import { clampToWorkArea, defaultWindowPosition } from './bounds'
import type { Point, Size } from './bounds'
import { readFormalWindowState, writeFormalWindowState } from './window-state'

/** 约 60Hz 光标跟随循环（实现方案 §3.8 第 6 步） */
const DRAG_TICK_MS = 16
/** 2s 内光标无位移自动结束拖拽兜底（实现方案 §3.8 第 6 步） */
const DRAG_IDLE_END_MS = 2000

const WINDOW_SIZE: Size = { width: PET_WINDOW_WIDTH, height: PET_WINDOW_HEIGHT }

export interface PetAppWindowOptions {
  preloadPath: string
  indexHtmlPath: string
  /** 开发态 electron-vite 注入；生产为 undefined（走 loadFile） */
  rendererUrl: string | undefined
  /** FF_RECT_FALLBACK：透明窗降级为不透明矩形小窗（PRD §10.1 / 实现方案 §3.8 第 9 步） */
  rectFallback: boolean
  /** data/window-state.json 路径 */
  windowStatePath: string
  runtime: CoreRuntime
  /** 窗口显隐变化（托盘菜单文案同步用） */
  onVisibilityChanged?: () => void
}

export interface PetAppWindowController {
  show(): void
  hide(): void
  toggle(): void
  isVisible(): boolean
  getBrowserWindow(): BrowserWindow
  /** 当前是否处于鼠标穿透（true = 穿透） */
  getIgnoreState(): boolean
  destroy(): void
}

interface DragState {
  offsetX: number
  offsetY: number
  timer: ReturnType<typeof setInterval>
  lastCursor: Point
  stillSince: number
}

function resolveInitialPosition(saved: WindowState | null): Point {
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
 * W1 正式桌宠主窗口（实现方案 §3.2 / §3.8）：
 * 360×420 透明置顶窗；默认穿透并转发 mousemove；renderer 命中 [data-hit] 后经 IPC 切回可交互；
 * 拖动由 main 约 60Hz 跟随光标并 clamp 到工作区；位置持久化到 data/window-state.json；
 * 输入面板 / 引导可选步骤打开期间临时可聚焦（setFocusable(true) + focus），关闭后恢复不抢焦点；
 * CoreRuntime 的 state/snapshot 经 `gulu:sync` 发到 renderer，其余 CoreEffect 经 `gulu:effect`。
 */
export function createPetAppWindow(options: PetAppWindowOptions): PetAppWindowController {
  const saved = readFormalWindowState(options.windowStatePath)
  const initialPosition = resolveInitialPosition(saved)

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
    focusable: false,
    webPreferences: {
      preload: options.preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  let alwaysOnTop = options.runtime.getSnapshot().alwaysOnTop
  win.setAlwaysOnTop(alwaysOnTop, 'floating')

  let lastIgnoreState = !options.rectFallback
  if (!options.rectFallback) {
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

  // 安全基线：禁止任意导航与新窗口
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  const sendSync = (snapshot: CoreSnapshot): void => {
    if (!win.isDestroyed()) win.webContents.send(IPC_CHANNELS.sync, snapshot)
  }
  const sendEffect = (effect: DesktopEffect): void => {
    if (!win.isDestroyed()) win.webContents.send(IPC_CHANNELS.effect, effect)
  }

  // ---- 焦点策略（实现方案 §3.8 第 8 步）----
  let focusableNow = false
  const setFocusedMode = (needFocus: boolean): void => {
    if (focusableNow === needFocus || win.isDestroyed()) return
    focusableNow = needFocus
    win.setFocusable(needFocus)
    win.setAlwaysOnTop(alwaysOnTop, 'floating')
    if (needFocus) win.focus()
    else win.blur()
  }

  // ---- 拖拽 ----
  let dragState: DragState | null = null

  const persistPosition = (): void => {
    if (win.isDestroyed()) return
    const [x = 0, y = 0] = win.getPosition()
    const display = screen.getDisplayMatching({
      x,
      y,
      width: WINDOW_SIZE.width,
      height: WINDOW_SIZE.height,
    })
    writeFormalWindowState(options.windowStatePath, { displayId: display.id, x, y })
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

  const stopDrag = (
    reason: 'pointer-up' | 'idle-timeout' | 'blur',
    notifyRenderer: boolean,
  ): void => {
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
        // 始终钳制在光标所在显示器的工作区内（PRD F1）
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

  // ---- 窗口显隐 ----
  const notifyVisibility = (): void => {
    options.onVisibilityChanged?.()
  }
  const showWindow = (): void => {
    if (win.isDestroyed()) return
    win.showInactive()
    sendSync(options.runtime.getSnapshot())
    notifyVisibility()
  }
  const hideWindow = (): void => {
    if (win.isDestroyed()) return
    finishFocusIfNeeded()
    win.hide()
    notifyVisibility()
  }
  const finishFocusIfNeeded = (): void => {
    // 隐藏窗口时恢复不抢焦点
    if (focusableNow) setFocusedMode(false)
  }
  const toggleWindow = (): void => {
    if (win.isVisible()) hideWindow()
    else showWindow()
  }

  // ---- CoreRuntime → renderer ----
  const handleRuntimeEffect = (effect: CoreEffect): void => {
    if (win.isDestroyed()) return
    switch (effect.type) {
      case 'state/snapshot': {
        const snapshot = effect.snapshot
        const needFocus =
          snapshot.inputOpen ||
          (snapshot.overlay === 'onboarding' && snapshot.onboarding?.step === 4)
        setFocusedMode(needFocus)
        if (snapshot.alwaysOnTop !== alwaysOnTop) {
          alwaysOnTop = snapshot.alwaysOnTop
          win.setAlwaysOnTop(alwaysOnTop, 'floating')
        }
        sendSync(snapshot)
        return
      }
      case 'pet/set-always-on-top':
        alwaysOnTop = effect.on
        win.setAlwaysOnTop(alwaysOnTop, 'floating')
        return
      case 'pet/set-size':
        // 窗口固定 360×420；宠物尺寸变化由 renderer 按快照渲染
        return
      default:
        sendEffect(effect)
    }
  }
  const unsubscribeRuntime = options.runtime.subscribe(handleRuntimeEffect)

  // ---- IPC：gulu:intent ----
  const handleIntent = (intent: UiIntent): void => {
    switch (intent.type) {
      case 'window/set-ignore-mouse':
        // 拖拽中保持 ignore=false（实现方案 §3.8 第 4 步）
        if (dragState) return
        applyIgnoreMouse(intent.ignore)
        return
      case 'window/reset-position':
        resetPosition()
        return
      case 'app/quit':
        app.quit()
        return
      case 'pet/drag-start':
        startDrag()
        void options.runtime.dispatch(intent)
        return
      case 'pet/drag-end':
        stopDrag('pointer-up', true)
        void options.runtime.dispatch(intent)
        return
      case 'menu/action':
        // 宿主级菜单项：隐藏 / 退出
        if (intent.item === 'hide') {
          hideWindow()
          return
        }
        if (intent.item === 'quit') {
          app.quit()
          return
        }
        void options.runtime.dispatch(intent)
        return
      case 'spike/s2-asr-request':
      case 'spike/s2-save-wav':
      case 'spike/open-mic-settings':
        // 预研专用 intent：正式桌宠模式忽略
        return
      default:
        void options.runtime.dispatch(intent)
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

  // ---- 屏幕变化：位置回到可视工作区（PRD F1 验收 1 / 实现方案 §3.2）----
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

  win.once('ready-to-show', () => win.showInactive())
  win.webContents.once('did-finish-load', () => {
    sendSync(options.runtime.getSnapshot())
  })

  // ---- 加载页面 ----
  if (options.rendererUrl) {
    const target = new URL(options.rendererUrl)
    target.searchParams.set('mode', 'pet')
    void win.loadURL(target.toString())
  } else {
    void win.loadFile(options.indexHtmlPath, { query: { mode: 'pet' } })
  }

  win.on('closed', () => {
    if (dragState) {
      clearInterval(dragState.timer)
      dragState = null
    }
    unsubscribeRuntime()
    ipcMain.removeHandler(IPC_CHANNELS.intent)
    screen.removeListener('display-metrics-changed', ensureInWorkArea)
    screen.removeListener('display-removed', ensureInWorkArea)
    screen.removeListener('display-added', ensureInWorkArea)
    notifyVisibility()
  })

  return {
    show: showWindow,
    hide: hideWindow,
    toggle: toggleWindow,
    isVisible: () => !win.isDestroyed() && win.isVisible(),
    getBrowserWindow: () => win,
    getIgnoreState: () => lastIgnoreState,
    destroy: () => {
      if (!win.isDestroyed()) win.destroy()
    },
  }
}
