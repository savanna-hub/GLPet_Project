import { Menu, Tray, nativeImage } from 'electron'
import { PetLinesFileSchema } from '@gulu/shared'
import trayLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import { TRAY_ICON_BASE64 } from './tray-icon'

/**
 * 系统托盘（PRD F1 / F14 / 实现方案 §3.2）：
 * 左键显示/隐藏咕噜；右键菜单：显示/隐藏咕噜、设置、今日陪伴、退出。
 * 图标丢失 / 托盘不可用时静默降级（仍可通过右键咕噜的快捷菜单退出）。
 */
const TRAY_TEXT = PetLinesFileSchema.parse(trayLinesRaw).trayMenu

export interface TrayActions {
  isVisible(): boolean
  toggle(): void
  openSettings(): void
  openCompanion(): void
  quit(): void
}

export interface TrayController {
  /** 窗口显隐变化后刷新菜单文案（显示 / 隐藏咕噜） */
  update(): void
  destroy(): void
  exists(): boolean
}

export function createTray(actions: TrayActions): TrayController | null {
  try {
    const icon = nativeImage
      .createFromDataURL(`data:image/png;base64,${TRAY_ICON_BASE64}`)
      .resize({ width: 16, height: 16 })
    const tray = new Tray(icon)
    tray.setToolTip('咕噜')

    const buildMenu = (): Menu =>
      Menu.buildFromTemplate([
        {
          label: actions.isVisible() ? TRAY_TEXT.hide : TRAY_TEXT.show,
          click: () => {
            actions.toggle()
            refresh()
          },
        },
        { label: TRAY_TEXT.settings, click: () => actions.openSettings() },
        { label: TRAY_TEXT.companion, click: () => actions.openCompanion() },
        { type: 'separator' },
        { label: TRAY_TEXT.quit, click: () => actions.quit() },
      ])

    const refresh = (): void => {
      try {
        tray.setContextMenu(buildMenu())
      } catch {
        // 托盘状态异常不影响主流程
      }
    }

    // 左键：显示 / 隐藏主窗
    tray.on('click', () => {
      actions.toggle()
      refresh()
    })
    // 右键菜单文案：下一次右键时刷新
    tray.on('right-click', () => {
      refresh()
    })

    refresh()

    let destroyed = false
    return {
      update: refresh,
      destroy: () => {
        if (destroyed) return
        destroyed = true
        try {
          tray.destroy()
        } catch {
          // 忽略
        }
      },
      exists: () => !destroyed,
    }
  } catch (error) {
    console.warn('[gulu] tray unavailable:', error instanceof Error ? error.message : error)
    return null
  }
}
