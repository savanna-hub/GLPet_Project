import { readFileSync, writeFileSync } from 'node:fs'
import { SavedWindowStateSchema } from '@gulu/shared'
import type { SavedWindowState } from '@gulu/shared'

/**
 * S1 预研期的临时窗口位置持久化（正式 FileStorage 的原子写/备份/迁移在 W2 实现）。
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
