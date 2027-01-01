import { useCallback, useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import {
  ActionsFileSchema,
  EXPRESSION_BY_BEHAVIOR,
  GESTURE_DOUBLE_CLICK_MS,
  GESTURE_LONG_PRESS_MS,
  IDLE_ACTION_MAX_INTERVAL_MS,
  IDLE_ACTION_MIN_INTERVAL_MS,
  PET_LANDING_BOUNCE_MS,
  PET_ONESHOT_ACTION_MS,
  PetLinesFileSchema,
  RECORDING_MAX_MS,
  THINKING_HUM_DELAY_MS,
  TOAST_DURATION_MS,
  type BehaviorState,
  type CoreSnapshot,
  type DesktopEffect,
  type MenuItem,
  type PetExpression,
} from '@gulu/shared'
import actionsRaw from '@gulu/content/rules/actions.json'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import { useUiBridge } from '../bridge'
import { PetSprite } from '../components/PetSprite'
import { BubbleQueue } from '../components/BubbleQueue'
import { ToastStack, type ToastItem } from '../components/Toast'
import { SignBoard, type SignCountdown } from '../components/SignBoard'
import { QuickMenu } from '../components/QuickMenu'
import { InputPanel } from '../components/InputPanel'
import { OnboardingOptional, ONBOARDING_DISCLAIMER } from '../components/Onboarding'
import {
  createGestureState,
  reduceGesture,
  type GestureAction,
  type GestureEvent,
  type GestureState,
} from '../gesture/gestureRecognizer'
import {
  playPlaceholderSfx,
  playPlaceholderTts,
  stopPlaceholderTts,
} from '../audio/placeholder-audio'
import { pickWeighted, randomBetween } from '../utils/random'

const PET_LINES = PetLinesFileSchema.parse(petLinesRaw)
const ACTIONS = ActionsFileSchema.parse(actionsRaw)

const HIT_ZONES = new Set(['pet', 'bubble-button', 'sign', 'menu', 'input', 'onboarding'])
type HitZone = 'pet' | 'bubble-button' | 'sign' | 'menu' | 'input' | 'onboarding' | null

function detectHitZone(x: number, y: number): HitZone {
  const el = document.elementFromPoint(x, y)
  const hit = el?.closest<HTMLElement>('[data-hit]')
  const zone = hit?.dataset['hit'] ?? null
  return zone !== null && HIT_ZONES.has(zone) ? (zone as HitZone) : null
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.min(RECORDING_MAX_MS, ms))
  const seconds = Math.floor(total / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

interface OneShotState {
  expression: PetExpression
  motion: string | null
}

interface IdleMotionState {
  expression: PetExpression
  motion: string
  /** 触发时的快照 rev：快照变化（离开待机 / 任意互动）后自动失效，避免残留小动作 */
  rev: number
}

/** 思考 1.2s 后追加的「嗯…」（按 behavior 挂载/卸载，计时随之重置） */
function ThinkingHum({ text }: { text: string }): JSX.Element | null {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setShow(true), THINKING_HUM_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return show ? (
    <span className="gulu-pet-hum" aria-live="polite">
      {text}
    </span>
  ) : null
}

/** 倾听浮层：3 圈涟漪 + 「我在听…」+ 计时 + 取消（W1 不录音，仅形态；W2 由音量驱动涟漪幅度） */
function ListeningOverlay({ onCancel }: { onCancel: () => void }): JSX.Element {
  const [elapsedMs, setElapsedMs] = useState(0)
  useEffect(() => {
    const startedAt = performance.now()
    const timer = window.setInterval(() => {
      setElapsedMs(performance.now() - startedAt)
    }, 250)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="gulu-listening" aria-live="polite">
      <span className="gulu-listening__ripple gulu-listening__ripple--1" />
      <span className="gulu-listening__ripple gulu-listening__ripple--2" />
      <span className="gulu-listening__ripple gulu-listening__ripple--3" />
      <div className="gulu-listening__label">
        <span className="gulu-listening__title">{PET_LINES.listening.title}</span>
        <span className="gulu-listening__timer">{formatElapsed(elapsedMs)}</span>
        <button
          type="button"
          className="gulu-listening__cancel"
          data-hit="bubble-button"
          onClick={onCancel}
        >
          {PET_LINES.listening.cancel}
        </button>
      </div>
    </div>
  )
}

/**
 * 桌宠主窗应用（packages/ui 共享给桌面端与 Web 演示）：
 * - 单向状态流：UiIntent → CoreRuntime → Snapshot / CoreEffect（经 Bridge 注入，零 Electron / core 依赖）；
 * - 透明窗点击穿透：elementFromPoint 命中 [data-hit]（宠物身体 / 气泡按钮区 / 举牌牌面 / 菜单 / 输入面板 / 引导表单）
 *   才切回可交互，其余透明区域一律穿透（实现方案 §3.8）；
 * - 手势：单击被摸 / 长按 ≥0.4s 倾听 / 拖动 >8px / 双击打字 / 右键快捷菜单（纯函数识别器见 gesture/）；
 * - 视觉与音频副作用：呼吸、眨眼、视线跟随、小动作、打盹、被摸、拖拽、倾听涟漪、思考、说话、ignored；
 *   W1 音效与 TTS 用 Web Audio 占位（audio/placeholder-audio.ts），W2 替换为音频文件与真实 TTS。
 */
export function PetApp(): JSX.Element {
  const bridge = useUiBridge()

  const [snapshot, setSnapshot] = useState<CoreSnapshot | null>(null)
  const [hovering, setHovering] = useState(false)
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [sign, setSign] = useState<{ text: string; countdown: SignCountdown | null } | null>(null)
  const [oneShot, setOneShot] = useState<OneShotState | null>(null)
  const [idleMotion, setIdleMotion] = useState<IdleMotionState | null>(null)
  const [landing, setLanding] = useState(false)
  const [prefersReduced, setPrefersReduced] = useState(false)
  const [ttsActive, setTtsActive] = useState(false)

  const snapshotRef = useRef<CoreSnapshot | null>(null)
  const lastRevRef = useRef(-1)
  const ignoreRef = useRef(true)
  const pointerRef = useRef({ x: -1, y: -1 })
  const rafRef = useRef<number | null>(null)
  const menuOpenRef = useRef(false)
  const draggingRef = useRef(false)
  const gestureRef = useRef<GestureState>(createGestureState())
  const longPressTimerRef = useRef<number | null>(null)
  const clickTimerRef = useRef<number | null>(null)
  const petAnchorRef = useRef<HTMLDivElement>(null)
  const ttsStopRef = useRef<(() => void) | null>(null)
  const toastSeqRef = useRef(0)
  const toastTimersRef = useRef<Map<number, number>>(new Map())
  const oneShotTimerRef = useRef<number | null>(null)
  const landingTimerRef = useRef<number | null>(null)
  const prevBehaviorRef = useRef<BehaviorState | null>(null)
  const hoveringRef = useRef(false)

  const behavior: BehaviorState = snapshot?.behavior ?? 'startup'
  const reducedMotion = Boolean(snapshot?.reducedMotion) || prefersReduced

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const update = (): void => setPrefersReduced(mq.matches)
    update()
    mq.addEventListener?.('change', update)
    return () => mq.removeEventListener?.('change', update)
  }, [])

  // ---- 副作用处理（gulu:effect）----

  const handleEffect = useCallback((effect: DesktopEffect): void => {
    switch (effect.type) {
      case 'sfx/play':
        playPlaceholderSfx(effect.name)
        break
      case 'tts/speak':
        ttsStopRef.current?.()
        ttsStopRef.current = playPlaceholderTts(effect.text)
        setTtsActive(true)
        break
      case 'tts/stop':
        ttsStopRef.current?.()
        ttsStopRef.current = null
        stopPlaceholderTts()
        setTtsActive(false)
        break
      case 'toast/show': {
        toastSeqRef.current += 1
        const id = toastSeqRef.current
        setToasts((prev) => [...prev.slice(-1), { id, text: effect.text }])
        const timer = window.setTimeout(() => {
          toastTimersRef.current.delete(id)
          setToasts((prev) => prev.filter((item) => item.id !== id))
        }, TOAST_DURATION_MS)
        toastTimersRef.current.set(id, timer)
        break
      }
      case 'pet/action': {
        const mapping = ACTIONS.actions.find((item) => item.code === effect.action)
        if (mapping?.sfx) playPlaceholderSfx(mapping.sfx)
        setOneShot({
          expression: mapping?.expression ?? 'idle',
          motion: mapping && mapping.motion !== 'none' ? mapping.motion : null,
        })
        if (oneShotTimerRef.current !== null) window.clearTimeout(oneShotTimerRef.current)
        oneShotTimerRef.current = window.setTimeout(() => {
          oneShotTimerRef.current = null
          setOneShot(null)
        }, PET_ONESHOT_ACTION_MS)
        break
      }
      case 'sign/show':
        setSign({ text: effect.text, countdown: effect.countdown ?? null })
        break
      case 'sign/hide':
        setSign(null)
        break
      case 'window/drag-ended':
        if (effect.reason !== 'pointer-up') {
          // 主进程兜底结束拖动（2s 无位移 / 失焦）：同步本地手势与穿透状态
          draggingRef.current = false
          gestureRef.current = createGestureState()
          if (longPressTimerRef.current !== null) {
            window.clearTimeout(longPressTimerRef.current)
            longPressTimerRef.current = null
          }
        }
        break
      default:
        break
    }
  }, [])

  useEffect(() => {
    const offSnapshot = bridge.onSnapshot((next) => {
      if (next.rev < lastRevRef.current) return
      lastRevRef.current = next.rev
      snapshotRef.current = next
      setSnapshot(next)
    })
    const offEffect = bridge.onEffect(handleEffect)
    return () => {
      offSnapshot()
      offEffect()
    }
  }, [bridge, handleEffect])

  // ---- 状态派生的本地视觉：落地 Q 弹 / 思考「嗯…」/ 倾听计时 / 待机小动作 ----

  useEffect(() => {
    const prev = prevBehaviorRef.current
    prevBehaviorRef.current = behavior
    if (prev === 'dragged' && behavior !== 'dragged') {
      setLanding(true)
      if (landingTimerRef.current !== null) window.clearTimeout(landingTimerRef.current)
      landingTimerRef.current = window.setTimeout(() => {
        landingTimerRef.current = null
        setLanding(false)
      }, PET_LANDING_BOUNCE_MS)
    }
  }, [behavior])

  useEffect(() => {
    if (behavior !== 'idle' || reducedMotion) return
    let cancelled = false
    let scheduleTimer = 0
    let endTimer = 0
    const schedule = (): void => {
      scheduleTimer = window.setTimeout(
        () => {
          if (cancelled) return
          const action = pickWeighted(PET_LINES.idleActions, (item) => item.weight)
          if (!action) {
            schedule()
            return
          }
          setIdleMotion({
            expression: action.expression,
            motion: action.motion,
            rev: snapshotRef.current?.rev ?? 0,
          })
          endTimer = window.setTimeout(() => {
            if (cancelled) return
            setIdleMotion(null)
            schedule()
          }, 2600)
        },
        randomBetween(IDLE_ACTION_MIN_INTERVAL_MS, IDLE_ACTION_MAX_INTERVAL_MS),
      )
    }
    schedule()
    return () => {
      cancelled = true
      window.clearTimeout(scheduleTimer)
      window.clearTimeout(endTimer)
    }
  }, [behavior, reducedMotion])

  // ---- 点击穿透命中测试 ----

  const isPinned = useCallback((): boolean => {
    return draggingRef.current || menuOpenRef.current || Boolean(snapshotRef.current?.inputOpen)
  }, [])

  const applyIgnoreMouse = useCallback(
    (ignore: boolean): void => {
      if (ignoreRef.current === ignore) return
      ignoreRef.current = ignore
      bridge.send({ type: 'window/set-ignore-mouse', ignore })
    },
    [bridge],
  )

  const refreshHit = useCallback((): void => {
    const { x, y } = pointerRef.current
    if (x < 0 || y < 0) return
    const zone = detectHitZone(x, y)
    const isPet = zone === 'pet'
    if (isPet !== hoveringRef.current) {
      hoveringRef.current = isPet
      setHovering(isPet)
    }
    if (isPinned()) {
      applyIgnoreMouse(false)
      return
    }
    applyIgnoreMouse(zone === null)
  }, [applyIgnoreMouse, isPinned])

  // ---- 手势（PRD F1）----

  const clearLongPressTimer = useCallback((): void => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }, [])

  const clearClickTimer = useCallback((): void => {
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
    }
  }, [])

  const closeMenu = useCallback((): void => {
    if (!menuOpenRef.current) return
    menuOpenRef.current = false
    setMenuAt(null)
    refreshHit()
  }, [refreshHit])

  const openMenu = useCallback(
    (x: number, y: number): void => {
      menuOpenRef.current = true
      applyIgnoreMouse(false)
      setMenuAt({ x, y })
      bridge.send({ type: 'pet/context-menu' })
    },
    [applyIgnoreMouse, bridge],
  )

  const handleGestureAction = useCallback(
    (action: GestureAction): void => {
      switch (action.type) {
        case 'click':
          bridge.send({ type: 'pet/click' })
          break
        case 'double-click':
          bridge.send({ type: 'pet/double-click' })
          break
        case 'longpress-start':
          bridge.send({ type: 'pet/longpress-start' })
          break
        case 'longpress-cancel':
          bridge.send({ type: 'pet/longpress-cancel' })
          break
        case 'listening-finish':
          bridge.send({ type: 'listening/finish', durationMs: Math.round(action.durationMs) })
          break
        case 'drag-start':
          draggingRef.current = true
          applyIgnoreMouse(false)
          bridge.send({ type: 'pet/drag-start' })
          break
        case 'drag-end':
          draggingRef.current = false
          bridge.send({ type: 'pet/drag-end' })
          refreshHit()
          break
        case 'context-menu':
          openMenu(action.x, action.y)
          break
      }
    },
    [applyIgnoreMouse, bridge, openMenu, refreshHit],
  )

  useEffect(() => {
    const applyGesture = (event: GestureEvent): void => {
      const result = reduceGesture(gestureRef.current, event)
      gestureRef.current = result.state
      for (const action of result.actions) handleGestureAction(action)
    }

    const scheduleLongPressTimer = (): void => {
      clearLongPressTimer()
      // +10ms 余量避免定时器抖动导致识别器 elapsed 判定不足 0.4s
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null
        if (gestureRef.current.press?.phase !== 'pressing') return
        applyGesture({ type: 'longpress-timer', at: performance.now() })
      }, GESTURE_LONG_PRESS_MS + 10)
    }

    const scheduleClickTimer = (): void => {
      clearClickTimer()
      clickTimerRef.current = window.setTimeout(() => {
        clickTimerRef.current = null
        if (!gestureRef.current.pendingClick) return
        applyGesture({ type: 'click-timer', at: performance.now() })
      }, GESTURE_DOUBLE_CLICK_MS + 10)
    }

    const onMouseMove = (event: MouseEvent): void => {
      pointerRef.current = { x: event.clientX, y: event.clientY }

      // 视线跟随：相对宠物中心归一化偏移，写入 CSS 变量（不触发 React 重渲染）
      const anchor = petAnchorRef.current
      if (anchor) {
        const rect = anchor.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          const nx = Math.max(
            -1,
            Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)),
          )
          const ny = Math.max(
            -1,
            Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)),
          )
          anchor.style.setProperty('--eye-x', `${(nx * 2.4).toFixed(2)}px`)
          anchor.style.setProperty('--eye-y', `${(ny * 1.8).toFixed(2)}px`)
        }
      }

      if (gestureRef.current.press) {
        applyGesture({ type: 'move', x: event.clientX, y: event.clientY })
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

      if (menuOpenRef.current) {
        // 菜单打开时点到菜单外先关闭菜单，本次点击不再触发其他手势
        if (zone !== 'menu') closeMenu()
        return
      }

      if (event.button === 2) {
        if (zone === 'pet') {
          event.preventDefault()
          applyGesture({
            type: 'context-menu',
            x: event.clientX,
            y: event.clientY,
            at: performance.now(),
          })
        }
        return
      }

      if (event.button !== 0 || zone !== 'pet') return

      clearClickTimer()
      clearLongPressTimer()
      applyGesture({ type: 'down', x: event.clientX, y: event.clientY, at: performance.now() })
      scheduleLongPressTimer()
    }

    const onMouseUp = (event: MouseEvent): void => {
      if (event.button !== 0) return
      if (!gestureRef.current.press) return
      clearLongPressTimer()
      applyGesture({ type: 'up', x: event.clientX, y: event.clientY, at: performance.now() })
      if (gestureRef.current.pendingClick) scheduleClickTimer()
    }

    const onMouseLeave = (): void => {
      pointerRef.current = { x: -1, y: -1 }
      hoveringRef.current = false
      setHovering(false)
      // 按下后拖出窗口（未进入拖动）：重置按下态，避免卡住
      if (gestureRef.current.press?.phase === 'pressing') {
        clearLongPressTimer()
        gestureRef.current = createGestureState()
      }
      if (!isPinned()) applyIgnoreMouse(true)
    }

    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault()
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && menuOpenRef.current) closeMenu()
    }

    const onBlur = (): void => {
      if (snapshotRef.current?.inputOpen) bridge.send({ type: 'text/panel-close' })
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('mouseleave', onMouseLeave)
    window.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', onBlur)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('mouseleave', onMouseLeave)
      window.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', onBlur)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      clearLongPressTimer()
      clearClickTimer()
    }
  }, [
    applyIgnoreMouse,
    bridge,
    clearClickTimer,
    clearLongPressTimer,
    closeMenu,
    handleGestureAction,
    isPinned,
    refreshHit,
  ])

  // 卸载时清理音频与定时器
  useEffect(() => {
    const toastTimers = toastTimersRef.current
    return () => {
      ttsStopRef.current?.()
      ttsStopRef.current = null
      stopPlaceholderTts()
      for (const timer of toastTimers.values()) window.clearTimeout(timer)
      toastTimers.clear()
      if (oneShotTimerRef.current !== null) window.clearTimeout(oneShotTimerRef.current)
      if (landingTimerRef.current !== null) window.clearTimeout(landingTimerRef.current)
    }
  }, [])

  // ---- 渲染 ----

  const petSize = snapshot?.petSize ?? 140
  const onboardingView = snapshot?.overlay === 'onboarding' ? snapshot.onboarding : null
  const baseExpression: PetExpression = EXPRESSION_BY_BEHAVIOR[behavior]
  const activeIdleMotion =
    behavior === 'idle' && idleMotion && idleMotion.rev === (snapshot?.rev ?? -1)
      ? idleMotion
      : null
  const expression: PetExpression =
    oneShot?.expression ?? activeIdleMotion?.expression ?? baseExpression
  const motion = oneShot?.motion ?? activeIdleMotion?.motion ?? (landing ? 'landing' : null)
  const footnote = onboardingView?.step === 3 ? ONBOARDING_DISCLAIMER : null

  const handleMenuAction = (item: MenuItem): void => {
    closeMenu()
    bridge.send({ type: 'menu/action', item })
  }

  return (
    <div
      className={`gulu-window${reducedMotion ? ' gulu-window--reduced' : ''}`}
      data-gulu-behavior={behavior}
      data-gulu-overlay={snapshot?.overlay ?? 'none'}
      data-gulu-tts={ttsActive ? 'playing' : 'idle'}
      data-gulu-input-open={snapshot?.inputOpen ? 'true' : 'false'}
    >
      {/* 1. 咕噜本体（仅绘制形状接收鼠标） */}
      <div className="gulu-pet-anchor" data-hit="pet" ref={petAnchorRef} style={{ width: petSize }}>
        <PetSprite
          expression={expression}
          behavior={behavior}
          motion={motion}
          size={petSize}
          reducedMotion={reducedMotion}
          hovering={hovering}
        />
        {behavior === 'thinking' && <ThinkingHum text={PET_LINES.reply.thinkingHum} />}
        {behavior === 'listening' && (
          <ListeningOverlay onCancel={() => bridge.send({ type: 'voice/cancel' })} />
        )}
      </div>

      {/* 2. 气泡（含按钮区；气泡本体不接收鼠标） */}
      <BubbleQueue
        bubble={snapshot?.bubble ?? null}
        reducedMotion={reducedMotion}
        onAction={(bubbleId, actionId) =>
          bridge.send({ type: 'bubble/action', id: bubbleId, action: actionId })
        }
        footnote={footnote}
      />

      {/* 3. 举牌（W1 由 CoreRuntime 的 sign/show effect 驱动；W3 主动引擎接入） */}
      {sign && (
        <div className="gulu-sign-anchor">
          <SignBoard
            key={sign.text}
            text={sign.text}
            countdown={sign.countdown}
            onTap={() => bridge.send({ type: 'sign/tapped' })}
          />
        </div>
      )}

      {/* 4. Toast（位于咕噜上方） */}
      <div className="gulu-toast-anchor" style={{ bottom: petSize + 34 }}>
        <ToastStack items={toasts} />
      </div>

      {/* 5. 首次引导可选步骤（称呼 / 城市） */}
      {onboardingView && onboardingView.step === 4 && (
        <OnboardingOptional
          view={onboardingView}
          onSave={(data) => bridge.send({ type: 'onboarding/step', step: 4, data })}
          onSkip={() => bridge.send({ type: 'onboarding/step', step: 4 })}
        />
      )}

      {/* 6. 打字输入面板 */}
      {snapshot?.inputOpen && (
        <div className="gulu-input-anchor" style={{ bottom: petSize + 26 }}>
          <InputPanel
            onSend={(text) => bridge.send({ type: 'text/send', text })}
            onClose={() => bridge.send({ type: 'text/panel-close' })}
          />
        </div>
      )}

      {/* 7. 快捷菜单（自绘 DOM） */}
      {menuAt && <QuickMenu x={menuAt.x} y={menuAt.y} onAction={handleMenuAction} />}
    </div>
  )
}
