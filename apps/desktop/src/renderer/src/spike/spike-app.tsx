import { useCallback, useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import {
  DesktopEffectSchema,
  GESTURE_CLICK_MAX_MS,
  GESTURE_DOUBLE_CLICK_MS,
  GESTURE_LONG_PRESS_MS,
  GESTURE_MOVE_THRESHOLD_PX,
  IPC_CHANNELS,
} from '@gulu/shared'
import type { UiIntent } from '@gulu/shared'
import { SpikePet } from './spike-pet'
import type { SpikePetMood } from './spike-pet'
import './spike-app.css'

type HitZone = 'pet' | 'bubble' | 'bubble-button' | 'sign' | 'menu'

const MENU_WIDTH = 140
const MENU_HEIGHT = 80
const MENU_EDGE_GAP = 4

interface PressState {
  startedAt: number
  startX: number
  startY: number
  longPressTimer: number | null
  longPressed: boolean
  enteredDrag: boolean
}

function detectHitZone(x: number, y: number): HitZone | null {
  const el = document.elementFromPoint(x, y)
  const hit = el?.closest<HTMLElement>('[data-hit]')
  const zone = hit?.dataset['hit']
  return zone === 'pet' ||
    zone === 'bubble' ||
    zone === 'bubble-button' ||
    zone === 'sign' ||
    zone === 'menu'
    ? zone
    : null
}

function zoneLabel(zone: HitZone | null): string {
  switch (zone) {
    case 'pet':
      return '宠物身体'
    case 'bubble':
      return '气泡'
    case 'bubble-button':
      return '气泡按钮'
    case 'sign':
      return '举牌牌面'
    case 'menu':
      return '快捷菜单'
    case null:
      return '空白'
  }
}

function invokeIntent(intent: UiIntent): void {
  void window.gulu.invoke(IPC_CHANNELS.intent, intent)
}

/**
 * S1 点击穿透自检应用（临时）：
 * - 透明窗默认 setIgnoreMouseEvents(true, { forward: true })，renderer 用 elementFromPoint
 *   命中 [data-hit] 区域后经 IPC 切换 ignore=false（实现方案 §3.8）。
 * - 仅宠物 SVG 绘制形状、气泡、气泡按钮、举牌牌面、菜单可交互；其余透明区域穿透。
 * - 同时验证手势阈值（单击 / 长按 / 拖动 / 双击 / 右键）与拖动钳制。
 */
export function SpikeApp(): JSX.Element {
  const [hitZone, setHitZone] = useState<HitZone | null>(null)
  const [ignoreMouse, setIgnoreMouse] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [petMood, setPetMood] = useState<SpikePetMood>('idle')
  const [lastAction, setLastAction] = useState('等待操作')
  const [petClicks, setPetClicks] = useState(0)
  const [buttonClicks, setButtonClicks] = useState(0)
  const [signClicks, setSignClicks] = useState(0)

  const ignoreRef = useRef(true)
  const pinnedRef = useRef(false)
  const pointerRef = useRef({ x: -1, y: -1 })
  const rafRef = useRef<number | null>(null)
  const pressRef = useRef<PressState | null>(null)
  const lastClickRef = useRef({ at: 0, x: 0, y: 0 })
  const draggingRef = useRef(false)
  const menuOpenRef = useRef(false)
  const moodTimerRef = useRef<number | null>(null)

  const applyIgnore = useCallback((nextIgnore: boolean): void => {
    if (ignoreRef.current === nextIgnore) return
    ignoreRef.current = nextIgnore
    setIgnoreMouse(nextIgnore)
    invokeIntent({ type: 'window/set-ignore-mouse', ignore: nextIgnore })
  }, [])

  const refreshHit = useCallback((): void => {
    const { x, y } = pointerRef.current
    if (x < 0 || y < 0) return
    const zone = detectHitZone(x, y)
    setHitZone(zone)
    if (pinnedRef.current) return
    applyIgnore(zone === null)
  }, [applyIgnore])

  const closeMenu = useCallback((): void => {
    if (!menuOpenRef.current) return
    menuOpenRef.current = false
    pinnedRef.current = draggingRef.current
    setMenuAt(null)
    const { x, y } = pointerRef.current
    const zone = x >= 0 && y >= 0 ? detectHitZone(x, y) : null
    const visibleZone = zone === 'menu' ? null : zone
    setHitZone(visibleZone)
    if (!pinnedRef.current) applyIgnore(visibleZone === null)
  }, [applyIgnore])

  const openMenu = useCallback(
    (x: number, y: number): void => {
      menuOpenRef.current = true
      pinnedRef.current = true
      applyIgnore(false)
      const maxX = Math.max(MENU_EDGE_GAP, window.innerWidth - MENU_WIDTH - MENU_EDGE_GAP)
      const maxY = Math.max(MENU_EDGE_GAP, window.innerHeight - MENU_HEIGHT - MENU_EDGE_GAP)
      setMenuAt({
        x: Math.min(Math.max(x, MENU_EDGE_GAP), maxX),
        y: Math.min(Math.max(y, MENU_EDGE_GAP), maxY),
      })
      setLastAction('右键 → pet/context-menu（菜单打开期间保持可交互）')
      invokeIntent({ type: 'pet/context-menu' })
    },
    [applyIgnore],
  )

  useEffect(() => {
    const clearPressTimer = (press: PressState): void => {
      if (press.longPressTimer !== null) {
        window.clearTimeout(press.longPressTimer)
        press.longPressTimer = null
      }
    }

    const onMouseMove = (event: MouseEvent): void => {
      pointerRef.current = { x: event.clientX, y: event.clientY }

      const press = pressRef.current
      if (press && !press.enteredDrag && !press.longPressed) {
        const dx = event.clientX - press.startX
        const dy = event.clientY - press.startY
        if (Math.hypot(dx, dy) > GESTURE_MOVE_THRESHOLD_PX) {
          // 移动超过 8px：变为拖动并取消长按（拖动期间禁止录音，PRD F1）
          clearPressTimer(press)
          press.enteredDrag = true
          draggingRef.current = true
          pinnedRef.current = true
          applyIgnore(false)
          setDragging(true)
          setPetMood('dragged')
          setLastAction('拖动中（窗口跟随光标，钳制在工作区内）')
          invokeIntent({ type: 'pet/drag-start' })
        }
      }

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null
          refreshHit()
        })
      }
    }

    const onMouseDown = (event: MouseEvent): void => {
      const zone = detectHitZone(event.clientX, event.clientY)

      // 菜单打开时：点到菜单外先关闭菜单，本次点击不再触发其他手势
      if (menuOpenRef.current) {
        if (zone !== 'menu') closeMenu()
        return
      }

      if (event.button === 2) {
        if (zone === 'pet') {
          event.preventDefault()
          openMenu(event.clientX, event.clientY)
        }
        return
      }

      if (event.button !== 0 || zone !== 'pet') return

      const press: PressState = {
        startedAt: performance.now(),
        startX: event.clientX,
        startY: event.clientY,
        longPressTimer: null,
        longPressed: false,
        enteredDrag: false,
      }
      press.longPressTimer = window.setTimeout(() => {
        const current = pressRef.current
        if (!current || current !== press || current.enteredDrag) return
        current.longPressed = true
        current.longPressTimer = null
        setPetMood('listening')
        setLastAction('长按 ≥0.4s → pet/longpress-start（倾听占位）')
        invokeIntent({ type: 'pet/longpress-start' })
      }, GESTURE_LONG_PRESS_MS)
      pressRef.current = press
    }

    const onMouseUp = (event: MouseEvent): void => {
      if (event.button !== 0) return
      const press = pressRef.current
      if (!press) return
      pressRef.current = null
      clearPressTimer(press)

      if (press.enteredDrag) {
        draggingRef.current = false
        pinnedRef.current = menuOpenRef.current
        setDragging(false)
        setPetMood('idle')
        setLastAction('落地（拖动结束）')
        invokeIntent({ type: 'pet/drag-end' })
        refreshHit()
        return
      }

      if (press.longPressed) {
        setPetMood('idle')
        setLastAction('松开 → 结束倾听（F2 发 listening/finish）')
        return
      }

      const duration = performance.now() - press.startedAt
      const dx = event.clientX - press.startX
      const dy = event.clientY - press.startY
      if (duration >= GESTURE_CLICK_MAX_MS || Math.hypot(dx, dy) >= GESTURE_MOVE_THRESHOLD_PX)
        return

      const now = performance.now()
      const last = lastClickRef.current
      const isDoubleClick =
        now - last.at < GESTURE_DOUBLE_CLICK_MS &&
        Math.hypot(event.clientX - last.x, event.clientY - last.y) < GESTURE_MOVE_THRESHOLD_PX

      if (isDoubleClick) {
        lastClickRef.current = { at: 0, x: 0, y: 0 }
        setLastAction('双击 → pet/double-click（F1 打开输入面板）')
        invokeIntent({ type: 'pet/double-click' })
        return
      }

      lastClickRef.current = { at: now, x: event.clientX, y: event.clientY }
      setPetClicks((count) => count + 1)
      setPetMood('petted')
      if (moodTimerRef.current !== null) window.clearTimeout(moodTimerRef.current)
      moodTimerRef.current = window.setTimeout(() => {
        moodTimerRef.current = null
        setPetMood((mood) => (mood === 'petted' ? 'idle' : mood))
      }, 600)
      setLastAction('单击 → pet/click（被摸）')
      invokeIntent({ type: 'pet/click' })
    }

    const onMouseLeave = (): void => {
      pointerRef.current = { x: -1, y: -1 }
      setHitZone(null)
      if (!pinnedRef.current) applyIgnore(true)
    }

    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault()
    }

    const onEffect = (payload: unknown): void => {
      const parsed = DesktopEffectSchema.safeParse(payload)
      if (!parsed.success || parsed.data.type !== 'window/drag-ended') return
      if (parsed.data.reason === 'pointer-up') return
      // 主进程兜底结束拖拽（2s 无位移 / 失焦）：同步 renderer 状态
      pressRef.current = null
      draggingRef.current = false
      pinnedRef.current = menuOpenRef.current
      setDragging(false)
      setPetMood('idle')
      setLastAction(
        parsed.data.reason === 'idle-timeout'
          ? '拖动被主进程兜底结束（2s 无位移）'
          : '窗口失焦结束拖动',
      )
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('mouseleave', onMouseLeave)
    window.addEventListener('contextmenu', onContextMenu)
    window.gulu.on(IPC_CHANNELS.effect, onEffect)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('mouseleave', onMouseLeave)
      window.removeEventListener('contextmenu', onContextMenu)
      window.gulu.off(IPC_CHANNELS.effect, onEffect)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      const press = pressRef.current
      if (press && press.longPressTimer !== null) window.clearTimeout(press.longPressTimer)
      if (moodTimerRef.current !== null) {
        window.clearTimeout(moodTimerRef.current)
        moodTimerRef.current = null
      }
    }
  }, [applyIgnore, closeMenu, openMenu, refreshHit])

  const handleBubbleClick = (): void => {
    setLastAction('气泡被点击（F1 实装为收起气泡）')
  }

  const handleButtonClick = (): void => {
    setButtonClicks((count) => count + 1)
    setLastAction('气泡按钮被点击（交互正常）')
  }

  const handleSignClick = (): void => {
    setSignClicks((count) => count + 1)
    setLastAction('举牌牌面被点击（交互正常）')
  }

  const handleResetPosition = (): void => {
    closeMenu()
    setLastAction('重置位置 → 右下角默认位置')
    invokeIntent({ type: 'window/reset-position' })
  }

  const handleQuit = (): void => {
    invokeIntent({ type: 'app/quit' })
  }

  return (
    <div className="spike-stage">
      <aside className="spike-hud" aria-label="S1 自检信息">
        <div className="spike-hud__title">S1 点击穿透自检</div>
        <div className="spike-hud__row">
          <span>命中</span>
          <b>
            {zoneLabel(hitZone)} · {ignoreMouse ? '穿透' : dragging ? '拦截（拖动中）' : '拦截'}
          </b>
        </div>
        <div className="spike-hud__row">
          <span>手势</span>
          <b>{lastAction}</b>
        </div>
        <div className="spike-hud__row">
          <span>计数</span>
          <b>
            摸头×{petClicks} 按钮×{buttonClicks} 举牌×{signClicks}
          </b>
        </div>
        <div className="spike-hud__hint">HUD 和空白处不拦截鼠标，应点到后面的窗口</div>
      </aside>

      <div className="spike-bubble" data-hit="bubble" onClick={handleBubbleClick}>
        <p>按住我拖一拖，再点点按钮～</p>
        <button
          type="button"
          className="spike-button"
          data-hit="bubble-button"
          onClick={handleButtonClick}
        >
          点我{buttonClicks > 0 ? ` ×${buttonClicks}` : ''}
        </button>
      </div>

      <div className="spike-sign" data-hit="sign" onClick={handleSignClick}>
        <span>眼睛酸不酸？</span>
        {signClicks > 0 && <span className="spike-sign__badge">×{signClicks}</span>}
      </div>

      <div className="spike-pet" data-hit="pet">
        <SpikePet mood={petMood} />
      </div>

      {menuAt && (
        <div
          className="spike-menu"
          data-hit="menu"
          role="menu"
          style={{ left: menuAt.x, top: menuAt.y }}
        >
          <button
            type="button"
            className="spike-menu__item"
            role="menuitem"
            onClick={handleResetPosition}
          >
            重置位置
          </button>
          <button
            type="button"
            className="spike-menu__item spike-menu__item--danger"
            role="menuitem"
            onClick={handleQuit}
          >
            退出测试
          </button>
        </div>
      )}
    </div>
  )
}
