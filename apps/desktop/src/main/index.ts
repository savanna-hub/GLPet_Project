import { app, powerMonitor } from 'electron'
import { join, resolve } from 'node:path'
import { runS4Probe } from './spike/s4-foreground-probe'
import { createPetWindow } from './windows/pet-window'
import type { PetWindowController } from './windows/pet-window'
import { createPetAppWindow } from './windows/pet-app-window'
import type { PetAppWindowController } from './windows/pet-app-window'
import { bootstrapRuntime } from './runtime/bootstrap'
import { createTray } from './tray'
import type { TrayController } from './tray'
import { runW1SelfTest } from './w1-selftest'
import { openUiDemoWindow } from './ui-demo-window'

// 数据目录固定为 %APPDATA%\gulu（实现方案 §3.10），可用 GULU_USER_DATA 覆盖；
// 必须在 ready 之前设置 userData，不依赖 productName。
const userDataDir = process.env.GULU_USER_DATA ?? join(app.getPath('appData'), 'gulu')
app.setPath('userData', userDataDir)

app.setAppUserModelId('com.gulu.pet')

/** GULU_S2_FORCE_ERROR=denied|busy|nodevice → 对应的 getUserMedia 错误名（S2 错误分支人工验证） */
function normalizeForcedError(raw: string | undefined): string | undefined {
  switch (raw) {
    case 'denied':
      return 'NotAllowedError'
    case 'busy':
      return 'NotReadableError'
    case 'nodevice':
      return 'NotFoundError'
    default:
      return undefined
  }
}

// 单实例锁：重复启动只唤出已有实例（PRD F1 / F14）
const gotSingleInstanceLock = app.requestSingleInstanceLock()
let spikeWindow: PetWindowController | null = null
let petAppWindow: PetAppWindowController | null = null
let trayController: TrayController | null = null

async function startPetApp(): Promise<void> {
  try {
    const { runtime } = await bootstrapRuntime()
    const controller = createPetAppWindow({
      preloadPath: join(__dirname, '../preload/index.js'),
      indexHtmlPath: join(__dirname, '../renderer/index.html'),
      rendererUrl: process.env.ELECTRON_RENDERER_URL,
      // S1 降级开关 FF_RECT_FALLBACK（PRD §10.1）
      rectFallback: process.env.GULU_FF_RECT_FALLBACK === '1',
      windowStatePath: join(app.getPath('userData'), 'data', 'window-state.json'),
      runtime,
      onVisibilityChanged: () => trayController?.update(),
    })
    petAppWindow = controller
    trayController = createTray({
      isVisible: () => controller.isVisible(),
      toggle: () => controller.toggle(),
      openSettings: () => {
        void runtime.dispatch({ type: 'menu/action', item: 'settings' })
      },
      openCompanion: () => {
        void runtime.dispatch({ type: 'companion/open' })
      },
      quit: () => app.quit(),
    })
    // 电源 / 锁屏事件 → HostEvent（W2/W3 主动引擎使用；W1 仅接通通道）
    powerMonitor.on('resume', () => runtime.dispatchHost({ type: 'app/resume' }))
    powerMonitor.on('unlock-screen', () => runtime.dispatchHost({ type: 'app/unlock' }))
    app.on('before-quit', () => {
      trayController?.destroy()
      runtime.stop()
    })
    if (process.env.GULU_W1_SELFTEST === '1') {
      void runW1SelfTest(controller, runtime, {
        hasTray: () => trayController?.exists() ?? false,
        userDataDir: app.getPath('userData'),
      })
    }
  } catch (error) {
    console.error('[gulu] failed to start pet app:', error instanceof Error ? error.message : error)
    app.exit(1)
  }
}

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (petAppWindow) {
      petAppWindow.show()
      trayController?.update()
    } else {
      spikeWindow?.show()
    }
  })

  app.whenReady().then(() => {
    if (process.env.GULU_S4_PROBE === '1') {
      const seconds = Number(process.env.GULU_S4_SECONDS ?? '60')
      const durationMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60000
      void runS4Probe(durationMs).catch((error: unknown) => {
        console.error('[gulu][s4] probe crashed:', error instanceof Error ? error.message : error)
        app.exit(1)
      })
      return
    }

    // 设计系统演示窗口（W1：核对视觉；GULU_SPIKE_SCREENSHOT 可分段截图后退出）
    if (process.env.GULU_UI_DEMO === '1') {
      openUiDemoWindow()
      return
    }

    const s2SelfTest = process.env.GULU_S2_SELFTEST === '1'
    const s2Spike = process.env.GULU_S2_SPIKE === '1' || s2SelfTest
    const s1SelfTest = process.env.GULU_S1_SELFTEST === '1'

    // 技术预研页（S1 点击穿透 / S2 录音与声学）回归入口：保留，不影响正式桌宠
    if (s2Spike || s1SelfTest) {
      spikeWindow = createPetWindow({
        preloadPath: join(__dirname, '../preload/index.js'),
        indexHtmlPath: join(__dirname, '../renderer/index.html'),
        rendererUrl: process.env.ELECTRON_RENDERER_URL,
        rectFallback: process.env.GULU_FF_RECT_FALLBACK === '1',
        focusable: process.env.GULU_PET_FOCUSABLE === '1',
        stateFilePath: join(app.getPath('userData'), 'spike-window-state.json'),
        selfTest: s1SelfTest && !s2Spike,
        mode: s2Spike ? 's2' : 's1',
        s2SelfTest,
        s2SelfTestAsr: process.env.GULU_S2_SELFTEST_ASR === '1',
        s2ForcedError: normalizeForcedError(process.env.GULU_S2_FORCE_ERROR),
        apiBase: process.env.GULU_API_BASE ?? 'http://localhost:8787',
        // 仅开发态「保存样本」按钮使用；仓库根 .out/ 已 gitignore
        s2SaveDir: process.env.GULU_S2_SAVE_DIR ?? resolve(app.getAppPath(), '../../.out/s2'),
      })
      return
    }

    // 默认：W1 正式桌宠（F1 + F12）
    void startPetApp()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
