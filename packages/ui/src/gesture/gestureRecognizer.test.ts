import { describe, expect, it } from 'vitest'
import {
  GESTURE_CLICK_MAX_MS,
  GESTURE_DOUBLE_CLICK_MS,
  GESTURE_LONG_PRESS_MS,
  GESTURE_MOVE_THRESHOLD_PX,
  LISTENING_CANCEL_DISTANCE_PX,
} from '@gulu/shared'
import {
  createGestureState,
  reduceGesture,
  type GestureAction,
  type GestureEvent,
  type GestureState,
} from './gestureRecognizer'

class Driver {
  state: GestureState = createGestureState()
  actions: GestureAction[] = []

  send(event: GestureEvent): GestureAction[] {
    const result = reduceGesture(this.state, event)
    this.state = result.state
    this.actions.push(...result.actions)
    return result.actions
  }

  down(x: number, y: number, at: number): GestureAction[] {
    return this.send({ type: 'down', x, y, at })
  }

  move(x: number, y: number): GestureAction[] {
    return this.send({ type: 'move', x, y })
  }

  up(x: number, y: number, at: number): GestureAction[] {
    return this.send({ type: 'up', x, y, at })
  }
}

describe('手势判定（PRD F1 / §4.4）', () => {
  it('单击：按下到松开 <0.4s 且位移 <8px；双击窗口后产出 click', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    expect(d.move(103, 104)).toEqual([])
    expect(d.up(103, 104, 200)).toEqual([])
    expect(d.state.pendingClick).not.toBeNull()
    expect(d.send({ type: 'click-timer', at: 200 + GESTURE_DOUBLE_CLICK_MS - 1 })).toEqual([])
    expect(d.send({ type: 'click-timer', at: 200 + GESTURE_DOUBLE_CLICK_MS })).toEqual([
      { type: 'click' },
    ])
    expect(d.state.pendingClick).toBeNull()
  })

  it('双击：350ms 内第二次单击 → double-click（不先发 click）', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    d.up(100, 100, 120)
    const second = d.down(102, 101, 300)
    expect(second).toEqual([])
    expect(d.up(102, 101, 380)).toEqual([{ type: 'double-click' }])
    expect(d.state.pendingClick).toBeNull()
    expect(d.actions).not.toContainEqual({ type: 'click' })
  })

  it('两次单击间隔超过双击窗口 → 两次 click', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    d.up(100, 100, 100)
    d.send({ type: 'click-timer', at: 100 + GESTURE_DOUBLE_CLICK_MS })
    d.down(100, 100, 800)
    expect(d.up(100, 100, 900)).toEqual([])
    d.send({ type: 'click-timer', at: 900 + GESTURE_DOUBLE_CLICK_MS })
    expect(d.actions.filter((a) => a.type === 'click')).toHaveLength(2)
  })

  it('按下超过 0.4s 但未触发长按定时器 → 不误判为单击', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    expect(d.up(100, 100, GESTURE_CLICK_MAX_MS)).toEqual([])
    expect(d.state.pendingClick).toBeNull()
  })

  it('长按 ≥0.4s → longpress-start；松开 → listening-finish 带时长', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    expect(d.send({ type: 'longpress-timer', at: GESTURE_LONG_PRESS_MS - 1 })).toEqual([])
    expect(d.send({ type: 'longpress-timer', at: GESTURE_LONG_PRESS_MS })).toEqual([
      { type: 'longpress-start' },
    ])
    expect(d.up(100, 100, 1200)).toEqual([{ type: 'listening-finish', durationMs: 1200 }])
  })

  it('长按后移动 >80px → longpress-cancel；期间 ≤80px 不取消', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    d.send({ type: 'longpress-timer', at: GESTURE_LONG_PRESS_MS })
    expect(d.move(100 + LISTENING_CANCEL_DISTANCE_PX - 1, 100)).toEqual([])
    expect(d.move(100 + LISTENING_CANCEL_DISTANCE_PX + 1, 100)).toEqual([
      { type: 'longpress-cancel' },
    ])
    // 取消后继续移动与松开均无动作（拖动不录音）
    expect(d.move(200, 100)).toEqual([])
    expect(d.up(200, 100, 1500)).toEqual([])
  })

  it('倾听中右键 → longpress-cancel（不打开快捷菜单）', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    d.send({ type: 'longpress-timer', at: GESTURE_LONG_PRESS_MS })
    expect(d.send({ type: 'context-menu', x: 100, y: 100, at: 600 })).toEqual([
      { type: 'longpress-cancel' },
    ])
  })

  it('移动 >8px 立即进入拖动（且不再触发长按）', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    expect(d.move(100 + GESTURE_MOVE_THRESHOLD_PX, 100)).toEqual([])
    expect(d.move(100 + GESTURE_MOVE_THRESHOLD_PX + 1, 100)).toEqual([{ type: 'drag-start' }])
    // 长按定时器随后到达：已处于 dragging，忽略
    expect(d.send({ type: 'longpress-timer', at: GESTURE_LONG_PRESS_MS })).toEqual([])
    expect(d.move(300, 100)).toEqual([])
    expect(d.up(300, 100, 900)).toEqual([{ type: 'drag-end' }])
    expect(d.actions.filter((a) => a.type === 'longpress-start')).toHaveLength(0)
  })

  it('右键（未按下）→ 打开快捷菜单并清掉待定单击', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    d.up(100, 100, 100)
    expect(d.send({ type: 'context-menu', x: 150, y: 160, at: 200 })).toEqual([
      { type: 'context-menu', x: 150, y: 160 },
    ])
    expect(d.state.pendingClick).toBeNull()
  })

  it('down 时若上一次单击仍在待定且已过双击窗口 → 先补发 click', () => {
    const d = new Driver()
    d.down(100, 100, 0)
    d.up(100, 100, 100)
    const actions = d.down(100, 100, 100 + GESTURE_DOUBLE_CLICK_MS + 50)
    expect(actions).toEqual([{ type: 'click' }])
    expect(d.up(100, 100, 100 + GESTURE_DOUBLE_CLICK_MS + 150)).toEqual([])
  })
})
