import { useMemo } from 'react'
import type { JSX } from 'react'
import {
  PET_WINDOW_HEIGHT,
  PET_WINDOW_WIDTH,
  PetLinesFileSchema,
  type MenuItem,
} from '@gulu/shared'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'

/** 快捷菜单（右键咕噜；PRD F1 / 实现方案 §3.2）：自绘 DOM 菜单保证视觉 Token 一致 */
const MENU_TEXT = PetLinesFileSchema.parse(petLinesRaw).quickMenu

export const QUICK_MENU_WIDTH = 192
export const QUICK_MENU_HEIGHT = 332
const EDGE_GAP = 4
const MAIN_ITEMS: readonly MenuItem[] = ['talk', 'listen', 'breathe', 'watch', 'quiet-1h']
const SECOND_ITEMS: readonly MenuItem[] = ['settings', 'hide', 'quit']

export interface QuickMenuProps {
  /** 右键时的窗口内坐标 */
  x: number
  y: number
  onAction: (item: MenuItem) => void
}

export function QuickMenu({ x, y, onAction }: QuickMenuProps): JSX.Element {
  const position = useMemo(() => {
    const maxLeft = Math.max(EDGE_GAP, PET_WINDOW_WIDTH - QUICK_MENU_WIDTH - EDGE_GAP)
    const maxTop = Math.max(EDGE_GAP, PET_WINDOW_HEIGHT - QUICK_MENU_HEIGHT - EDGE_GAP)
    // 靠近右侧时优先向左展开，靠近底部时向上收，始终 clamp 在窗口内
    const left = x > PET_WINDOW_WIDTH / 2 ? x - QUICK_MENU_WIDTH - 2 : x + 2
    const top = y > PET_WINDOW_HEIGHT - 80 ? y - QUICK_MENU_HEIGHT : y - 40
    return {
      left: Math.min(Math.max(left, EDGE_GAP), maxLeft),
      top: Math.min(Math.max(top, EDGE_GAP), maxTop),
    }
  }, [x, y])

  const renderItem = (item: MenuItem): JSX.Element => (
    <button
      key={item}
      type="button"
      role="menuitem"
      className={`gulu-menu__item${item === 'quit' ? ' gulu-menu__item--danger' : ''}`}
      onClick={() => onAction(item)}
    >
      {MENU_TEXT.items[item]}
    </button>
  )

  return (
    <div
      className="gulu-menu"
      data-hit="menu"
      role="menu"
      aria-label={MENU_TEXT.title}
      style={{ left: position.left, top: position.top, width: QUICK_MENU_WIDTH }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="gulu-menu__title">{MENU_TEXT.title}</div>
      {MAIN_ITEMS.map(renderItem)}
      <div className="gulu-menu__divider" role="separator" />
      {SECOND_ITEMS.map(renderItem)}
    </div>
  )
}
