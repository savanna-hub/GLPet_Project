import {
  GESTURE_CLICK_MAX_MS,
  GESTURE_DOUBLE_CLICK_MS,
  GESTURE_LONG_PRESS_MS,
  GESTURE_MOVE_THRESHOLD_PX,
  LISTENING_CANCEL_DISTANCE_PX,
} from '@gulu/shared'

/**
 * 桌宠手势判定（纯函数状态机；PRD F1 手势定义 / §4.4 倾听浮层）。
 *
 * | 手势 | 判定 | 行为 |
 * | 单击 | 按下到松开 < 0.4s 且位移 < 8px（延后 350ms 等双击窗口） | pet/click（被摸） |
 * | 双击 | 350ms 内第二次单击 | pet/double-click（打开输入面板） |
 * | 长按 | 按住不动 ≥ 0.4s | pet/longpress-start（进入倾听） |
 * | 倾听取消 | 长按后位移 > 80px 或右键 | pet/longpress-cancel |
 * | 松开 | 长按后松开 | listening/finish { durationMs } |
 * | 拖动 | 按住后位移 > 8px（且尚未开始长按录音） | pet/drag-start → pet/drag-end |
 * | 右键 | 未按下时右键 | 打开快捷菜单（pet/context-menu） |
 *
 * 定时器由 UI 负责：down 后 0.4s 投递 longpress-timer；单击等待双击时 350ms 后投递 click-timer。
 */

export type GestureAction =
  | { type: 'click' }
  | { type: 'double-click' }
  | { type: 'longpress-start' }
  | { type: 'longpress-cancel' }
  | { type: 'listening-finish'; durationMs: number }
  | { type: 'drag-start' }
  | { type: 'drag-end' }
  | { type: 'context-menu'; x: number; y: number }

export type PressPhase = 'pressing' | 'longpressed' | 'dragging' | 'cancelled'

export interface PressState {
  startedAt: number
  startX: number
  startY: number
  phase: PressPhase
  /** 本次按下是双击的第二次按下（第一次点击尚在双击窗口内） */
  doubleCandidate: boolean
}

export interface PendingClick {
  at: number
  x: number
  y: number
}

export interface GestureState {
  press: PressState | null
  pendingClick: PendingClick | null
}

export type GestureEvent =
  | { type: 'down'; x: number; y: number; at: number }
  | { type: 'move'; x: number; y: number }
  | { type: 'up'; x: number; y: number; at: number }
  | { type: 'longpress-timer'; at: number }
  | { type: 'click-timer'; at: number }
  | { type: 'context-menu'; x: number; y: number; at: number }
  | { type: 'reset' }

export function createGestureState(): GestureState {
  return { press: null, pendingClick: null }
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function reduceGesture(
  state: GestureState,
  event: GestureEvent,
): { state: GestureState; actions: GestureAction[] } {
  switch (event.type) {
    case 'down': {
      if (state.press) return { state, actions: [] }
      const actions: GestureAction[] = []
      const pending = state.pendingClick
      const withinDouble =
        pending !== null &&
        event.at - pending.at <= GESTURE_DOUBLE_CLICK_MS &&
        distance(pending, event) < GESTURE_MOVE_THRESHOLD_PX
      if (pending && !withinDouble) {
        // 上一次单击已过双击窗口（UI 可能在 down 时取消了 click 定时器）：立即补发单击
        actions.push({ type: 'click' })
      }
      return {
        state: {
          press: {
            startedAt: event.at,
            startX: event.x,
            startY: event.y,
            phase: 'pressing',
            doubleCandidate: withinDouble,
          },
          pendingClick: null,
        },
        actions,
      }
    }

    case 'longpress-timer': {
      const press = state.press
      if (!press || press.phase !== 'pressing') return { state, actions: [] }
      if (event.at - press.startedAt < GESTURE_LONG_PRESS_MS) return { state, actions: [] }
      return {
        state: { ...state, press: { ...press, phase: 'longpressed' } },
        actions: [{ type: 'longpress-start' }],
      }
    }

    case 'move': {
      const press = state.press
      if (!press) return { state, actions: [] }
      const dist = distance({ x: press.startX, y: press.startY }, event)
      if (press.phase === 'pressing' && dist > GESTURE_MOVE_THRESHOLD_PX) {
        return {
          state: { ...state, press: { ...press, phase: 'dragging' } },
          actions: [{ type: 'drag-start' }],
        }
      }
      if (press.phase === 'longpressed' && dist > LISTENING_CANCEL_DISTANCE_PX) {
        return {
          state: { ...state, press: { ...press, phase: 'cancelled' } },
          actions: [{ type: 'longpress-cancel' }],
        }
      }
      return { state, actions: [] }
    }

    case 'up': {
      const press = state.press
      if (!press) return { state, actions: [] }
      const cleared: GestureState = { ...state, press: null }
      if (press.phase === 'dragging') {
        return { state: cleared, actions: [{ type: 'drag-end' }] }
      }
      if (press.phase === 'cancelled') return { state: cleared, actions: [] }
      if (press.phase === 'longpressed') {
        return {
          state: cleared,
          actions: [
            {
              type: 'listening-finish',
              durationMs: Math.max(0, event.at - press.startedAt),
            },
          ],
        }
      }
      const duration = event.at - press.startedAt
      const dist = distance({ x: press.startX, y: press.startY }, event)
      if (duration < GESTURE_CLICK_MAX_MS && dist < GESTURE_MOVE_THRESHOLD_PX) {
        if (press.doubleCandidate) {
          return { state: cleared, actions: [{ type: 'double-click' }] }
        }
        return {
          state: { ...cleared, pendingClick: { at: event.at, x: event.x, y: event.y } },
          actions: [],
        }
      }
      return { state: cleared, actions: [] }
    }

    case 'click-timer': {
      const pending = state.pendingClick
      if (!pending) return { state, actions: [] }
      if (event.at - pending.at < GESTURE_DOUBLE_CLICK_MS) return { state, actions: [] }
      return {
        state: { ...state, pendingClick: null },
        actions: [{ type: 'click' }],
      }
    }

    case 'context-menu': {
      const press = state.press
      if (press) {
        if (press.phase === 'longpressed') {
          // 倾听中右键 = 取消倾听（PRD §4.4）
          return {
            state: { press: null, pendingClick: null },
            actions: [{ type: 'longpress-cancel' }],
          }
        }
        if (press.phase === 'dragging') return { state, actions: [] }
        return { state: { press: null, pendingClick: null }, actions: [] }
      }
      return {
        state: { ...state, pendingClick: null },
        actions: [{ type: 'context-menu', x: event.x, y: event.y }],
      }
    }

    case 'reset':
      return { state: createGestureState(), actions: [] }
  }
}
