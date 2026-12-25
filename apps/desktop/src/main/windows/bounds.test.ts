import { describe, expect, it } from 'vitest'
import { PET_WINDOW_EDGE_MARGIN } from '@gulu/shared'
import { clampToWorkArea, defaultWindowPosition } from './bounds'
import type { WorkArea } from './bounds'

const size = { width: 360, height: 420 }
const primaryWorkArea: WorkArea = { x: 0, y: 0, width: 1920, height: 1040 }

describe('clampToWorkArea', () => {
  it('窗口已在工作区内时位置不变', () => {
    expect(clampToWorkArea(size, { x: 500, y: 300 }, primaryWorkArea)).toEqual({ x: 500, y: 300 })
  })

  it('拖出右/下边缘时贴边钳制', () => {
    expect(clampToWorkArea(size, { x: 1900, y: 1000 }, primaryWorkArea)).toEqual({
      x: 1920 - 360,
      y: 1040 - 420,
    })
  })

  it('拖出左/上边缘时钳制到工作区原点', () => {
    expect(clampToWorkArea(size, { x: -120, y: -40 }, primaryWorkArea)).toEqual({ x: 0, y: 0 })
  })

  it('工作区有偏移（副屏）时相对该工作区钳制', () => {
    const secondary: WorkArea = { x: 1920, y: -200, width: 1280, height: 984 }
    expect(clampToWorkArea(size, { x: 1800, y: 900 }, secondary)).toEqual({
      x: 1920,
      y: -200 + 984 - 420,
    })
  })

  it('工作区小于窗口时固定在左上角', () => {
    const tiny: WorkArea = { x: 100, y: 50, width: 320, height: 300 }
    expect(clampToWorkArea(size, { x: 0, y: 0 }, tiny)).toEqual({ x: 100, y: 50 })
  })

  it('结果四舍五入到整数 DIP', () => {
    expect(clampToWorkArea(size, { x: 10.6, y: 20.2 }, primaryWorkArea)).toEqual({ x: 11, y: 20 })
  })
})

describe('defaultWindowPosition', () => {
  it('默认位于工作区右下角并留出 24px 边距', () => {
    expect(defaultWindowPosition(size, primaryWorkArea)).toEqual({
      x: 1920 - 360 - PET_WINDOW_EDGE_MARGIN,
      y: 1040 - 420 - PET_WINDOW_EDGE_MARGIN,
    })
  })

  it('工作区过小时回到工作区左上角而不是负数坐标', () => {
    const tiny: WorkArea = { x: 0, y: 0, width: 320, height: 300 }
    expect(defaultWindowPosition(size, tiny)).toEqual({ x: 0, y: 0 })
  })
})
