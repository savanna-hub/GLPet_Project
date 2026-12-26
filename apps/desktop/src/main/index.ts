import { app } from 'electron'
import { join, resolve } from 'node:path'
import { runS4Probe } from './spike/s4-foreground-probe'
import { createPetWindow } from './windows/pet-window'
import type { PetWindowController } from './windows/pet-window'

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
let petWindow: PetWindowController | null = null

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    petWindow?.show()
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
    const s2SelfTest = process.env.GULU_S2_SELFTEST === '1'
    const s2Spike = process.env.GULU_S2_SPIKE === '1' || s2SelfTest
    petWindow = createPetWindow({
      preloadPath: join(__dirname, '../preload/index.js'),
      indexHtmlPath: join(__dirname, '../renderer/index.html'),
      rendererUrl: process.env.ELECTRON_RENDERER_URL,
      // S1 降级开关 / 焦点策略对比开关（见 docs/w1-技术预研-S1-验证清单.md）
      rectFallback: process.env.GULU_FF_RECT_FALLBACK === '1',
      focusable: process.env.GULU_PET_FOCUSABLE === '1',
      stateFilePath: join(app.getPath('userData'), 'spike-window-state.json'),
      selfTest: process.env.GULU_S1_SELFTEST === '1' && !s2Spike,
      mode: s2Spike ? 's2' : 's1',
      s2SelfTest,
      s2SelfTestAsr: process.env.GULU_S2_SELFTEST_ASR === '1',
      s2ForcedError: normalizeForcedError(process.env.GULU_S2_FORCE_ERROR),
      apiBase: process.env.GULU_API_BASE ?? 'http://localhost:8787',
      // 仅开发态「保存样本」按钮使用；仓库根 .out/ 已 gitignore
      s2SaveDir: process.env.GULU_S2_SAVE_DIR ?? resolve(app.getAppPath(), '../../.out/s2'),
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
