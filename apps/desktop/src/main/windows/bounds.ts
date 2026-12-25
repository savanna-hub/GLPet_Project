import { PET_WINDOW_EDGE_MARGIN } from '@gulu/shared'

export interface Size {
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface WorkArea extends Size {
  x: number
  y: number
}

/**
 * 把窗口位置钳制到工作区内，保证窗口完整可见（实现方案 §3.2：坐标统一用 DIP）。
 * 工作区小于窗口时固定在工作区左上角（可保证至少左上角可见）。
 */
export function clampToWorkArea(size: Size, pos: Point, workArea: WorkArea): Point {
  const maxX = workArea.x + Math.max(0, workArea.width - size.width)
  const maxY = workArea.y + Math.max(0, workArea.height - size.height)
  return {
    x: Math.round(Math.min(Math.max(pos.x, workArea.x), maxX)),
    y: Math.round(Math.min(Math.max(pos.y, workArea.y), maxY)),
  }
}

/** 默认位置：工作区右下角，距右/下边缘 margin（PRD §4.2 / F1） */
export function defaultWindowPosition(
  size: Size,
  workArea: WorkArea,
  margin: number = PET_WINDOW_EDGE_MARGIN,
): Point {
  return clampToWorkArea(
    size,
    {
      x: workArea.x + workArea.width - size.width - margin,
      y: workArea.y + workArea.height - size.height - margin,
    },
    workArea,
  )
}
