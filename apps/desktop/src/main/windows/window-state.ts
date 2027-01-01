import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  STORAGE_SCHEMA_VERSION,
  SavedWindowStateSchema,
  WindowStateSchema,
  type SavedWindowState,
  type WindowState,
} from '@gulu/shared'

/**
 * S1 预研期的临时窗口位置持久化（spike-window-state.json，保留用于预研页回归）。
 * 读取失败（缺失 / 损坏 / Schema 不符）一律静默回退 null → 使用默认位置。
 */
export function readWindowState(filePath: string): SavedWindowState | null {
  try {
    const parsed = SavedWindowStateSchema.safeParse(JSON.parse(readFileSync(filePath, 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function writeWindowState(filePath: string, state: SavedWindowState): void {
  try {
    writeFileSync(filePath, JSON.stringify(state), 'utf8')
  } catch (error) {
    console.warn(
      '[gulu] failed to persist window state:',
      error instanceof Error ? error.message : error,
    )
  }
}

/**
 * W1 正式桌宠主窗的位置持久化（实现方案 §3.2 / §3.10 辅助文件 data/window-state.json）：
 * { schemaVersion, displayId, x, y }，坐标 DIP。启动时读取用于恢复位置；拖动结束 / 屏幕变化时写入。
 */
export function readFormalWindowState(filePath: string): WindowState | null {
  try {
    const parsed = WindowStateSchema.safeParse(JSON.parse(readFileSync(filePath, 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function writeFormalWindowState(
  filePath: string,
  state: { displayId: number; x: number; y: number },
): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    const payload: WindowState = {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      displayId: state.displayId,
      x: state.x,
      y: state.y,
    }
    writeFileSync(filePath, JSON.stringify(payload), 'utf8')
  } catch (error) {
    console.warn(
      '[gulu] failed to persist window state:',
      error instanceof Error ? error.message : error,
    )
  }
}
