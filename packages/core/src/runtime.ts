import { PROMPT_VERSION } from '@gulu/content'
import { createActor } from 'xstate'
import {
  ONBOARDING_TOTAL_STEPS,
  PETTING_SPEECH_PROBABILITY,
  QUIET_HOURS_MS,
  RECORDING_MIN_MS,
  RuntimeStateSchema,
  STORAGE_SCHEMA_VERSION,
  createDefaultRuntimeState,
  type ActionCode,
  type BehaviorState,
  type BubbleActionSpec,
  type BubbleKind,
  type BubbleSpec,
  type CoreEffect,
  type CoreSnapshot,
  type HostEvent,
  type MenuItem,
  type OnboardingData,
  type SettingsPatch,
  type UiIntent,
} from '@gulu/shared'
import {
  contentBundle,
  normalizeCity,
  normalizeNickname,
  pickFallback,
  pickPettingLine,
  type ContentBundle,
} from './content'
import { bubbleDwellMs } from './dialogue/bubbleComposer'
import {
  OPTIONAL_STEP_AUTO_DONE_MS,
  advanceOnboarding,
  createOnboardingState,
  onboardingBubbleForStep,
  type OnboardingState,
  type OnboardingStep,
} from './onboarding/flow'
import type { ClockPort, Disposable, RandomPort, StoragePort } from './ports'
import { applySettingsPatch, createDefaultSettings, parseStoredSettings } from './settings/defaults'
import { petMachine } from './stateMachine/petMachine'
import { createTelemetryTracker, type TelemetryTracker } from './telemetry/tracker'
import { createMathRandom } from './utils/random'
import { localDateKey } from './utils/time'

/** W1 占位回应延迟（W2 替换为真实 ASR → 危机词 → /api/chat → 校验链路） */
const PLACEHOLDER_REPLY_DELAY_MS = 600
const ONBOARDING_BUBBLE_PREFIX = 'onb'
const REPLY_BUBBLE_PREFIX = 'reply'

export interface CoreRuntimeDeps {
  storage: StoragePort
  clock: ClockPort
  /** 默认 createMathRandom()；测试注入种子随机 */
  random?: RandomPort
  /** 默认 packages/content 内容包 */
  content?: ContentBundle
}

export type RuntimeListener = (effect: CoreEffect) => void

export interface CoreRuntime {
  start(): Promise<void>
  /** 处理 core 范围的 UiIntent；窗口级 intent（穿透/拖动窗口/退出/预研）由宿主处理 */
  dispatch(intent: UiIntent): Promise<void>
  dispatchHost(event: HostEvent): void
  subscribe(listener: RuntimeListener): () => void
  getSnapshot(): CoreSnapshot
  stop(): void
}

export function createCoreRuntime(deps: CoreRuntimeDeps): CoreRuntime {
  const { storage, clock, content = contentBundle } = deps
  const random = deps.random ?? createMathRandom()
  const promptVersion = PROMPT_VERSION
  const telemetry: TelemetryTracker = createTelemetryTracker(storage, clock)

  let settings = createDefaultSettings()
  let runtimeState = createDefaultRuntimeState(promptVersion)
  let onboarding: OnboardingState | null = null
  let inputOpen = false
  let rev = 0
  let started = false
  let listeningStartedAt: number | null = null
  let ttsPlaying = false

  const listeners = new Set<RuntimeListener>()
  let currentBubble: BubbleSpec | null = null
  const bubbleQueue: BubbleSpec[] = []
  let bubbleTimer: Disposable | null = null
  let replyTimer: Disposable | null = null
  let optionalTimer: Disposable | null = null
  let bubbleSeq = 0

  // XState 的延时（startup 1.5s / petted 1.5s / ignored 2s / doze 15min / listening 30s）
  // 统一走注入的 ClockPort，测试可用假时钟精确推进（实现方案 §3.13）
  let xstateTimerSeq = 0
  const xstateTimers = new Map<number, Disposable>()
  const xstateClock = {
    setTimeout: (fn: (...args: unknown[]) => void, timeout: number): number => {
      xstateTimerSeq += 1
      const id = xstateTimerSeq
      const disposable = clock.setTimeout(() => {
        xstateTimers.delete(id)
        fn()
      }, timeout)
      xstateTimers.set(id, disposable)
      return id
    },
    clearTimeout: (id: number): void => {
      const disposable = xstateTimers.get(id)
      if (disposable) {
        disposable.dispose()
        xstateTimers.delete(id)
      }
    },
  }

  const actor = createActor(petMachine, { clock: xstateClock })

  const emit = (effect: CoreEffect): void => {
    for (const listener of [...listeners]) listener(effect)
  }

  const getBehavior = (): BehaviorState => actor.getSnapshot().value as BehaviorState

  const buildSnapshot = (): CoreSnapshot => {
    const snap = actor.getSnapshot()
    const overlay = snap.context.overlay
    return {
      rev,
      behavior: snap.value as BehaviorState,
      overlay,
      online: snap.context.online,
      petSize: settings.petSize,
      alwaysOnTop: settings.alwaysOnTop,
      reducedMotion: settings.reducedMotion,
      nickname: settings.nickname,
      bubble: currentBubble,
      onboarding:
        overlay === 'onboarding' && onboarding && !onboarding.done
          ? {
              step: onboarding.step,
              totalSteps: ONBOARDING_TOTAL_STEPS,
              canSkip: onboarding.step === 4,
            }
          : null,
      inputOpen,
      quietUntil: runtimeState.quietUntil,
      promptVersion,
    }
  }

  let snapshot: CoreSnapshot = buildSnapshot()

  const pushSnapshot = (): void => {
    rev += 1
    snapshot = buildSnapshot()
    emit({ type: 'state/snapshot', snapshot })
  }

  const persistSettings = (): void => {
    void storage
      .write('settings', { schemaVersion: STORAGE_SCHEMA_VERSION, ...settings })
      .catch(() => undefined)
  }

  const persistRuntimeState = (): void => {
    void storage.write('runtime-state', runtimeState).catch(() => undefined)
  }

  // ---------------------------------------------------------------------------
  // 气泡队列（同一时刻仅 1 个气泡；停留 4s + 0.15s/字，上限 10s；PRD §4.4）
  // ---------------------------------------------------------------------------

  const nextBubbleId = (prefix: string): string => {
    bubbleSeq += 1
    return `${prefix}-${bubbleSeq}`
  }

  const onBubbleQueueDrained = (): void => {
    if (onboarding && !onboarding.done) {
      advanceOnboardingAfterBubble()
      return
    }
    if (getBehavior() === 'speaking') {
      // 气泡队列播完：停掉占位 TTS 并结束 speaking（W2 由真实 TTS 播完事件驱动）
      stopTts()
      actor.send({ type: 'speech/finished' })
    }
  }

  const advanceBubble = (): void => {
    if (bubbleTimer) {
      bubbleTimer.dispose()
      bubbleTimer = null
    }
    if (currentBubble) {
      const prev = currentBubble
      currentBubble = null
      emit({ type: 'bubble/hide', id: prev.id })
    }
    const next = bubbleQueue.shift()
    if (next) {
      currentBubble = next
      emit({ type: 'bubble/show', bubble: next })
      pushSnapshot()
      bubbleTimer = clock.setTimeout(() => {
        bubbleTimer = null
        advanceBubble()
      }, bubbleDwellMs(next.text))
      return
    }
    pushSnapshot()
    onBubbleQueueDrained()
  }

  const enqueueBubbles = (
    texts: readonly string[],
    options: { kind: BubbleKind; actions?: BubbleActionSpec[]; prefix?: string },
  ): void => {
    const prefix = options.prefix ?? 'b'
    for (const text of texts) {
      bubbleQueue.push({
        id: nextBubbleId(prefix),
        kind: options.kind,
        text,
        actions: options.actions ?? [],
      })
    }
    if (!currentBubble) advanceBubble()
    else pushSnapshot()
  }

  const clearBubbles = (emitDrained = true): void => {
    if (bubbleTimer) {
      bubbleTimer.dispose()
      bubbleTimer = null
    }
    bubbleQueue.length = 0
    if (currentBubble) {
      const prev = currentBubble
      currentBubble = null
      emit({ type: 'bubble/hide', id: prev.id })
    }
    emit({ type: 'bubble/clear' })
    pushSnapshot()
    if (emitDrained) onBubbleQueueDrained()
  }

  const stopTts = (): void => {
    if (!ttsPlaying) return
    ttsPlaying = false
    emit({ type: 'tts/stop' })
  }

  /** 打断正在展示的回应气泡与 TTS（状态迁移由调用方随后发送的事件驱动） */
  const interruptReply = (): void => {
    stopTts()
    const hasReplyBubble =
      currentBubble?.kind === 'reply' || bubbleQueue.some((b) => b.kind === 'reply')
    if (getBehavior() === 'speaking' || hasReplyBubble) clearBubbles(false)
  }

  // ---------------------------------------------------------------------------
  // 首次引导 F12
  // ---------------------------------------------------------------------------

  const clearOptionalTimer = (): void => {
    if (optionalTimer) {
      optionalTimer.dispose()
      optionalTimer = null
    }
  }

  const enqueueOnboardingBubble = (step: OnboardingStep): void => {
    const spec = onboardingBubbleForStep(step)
    if (!spec) return
    enqueueBubbles([spec.text], {
      kind: 'onboarding',
      actions: spec.actions,
      prefix: ONBOARDING_BUBBLE_PREFIX,
    })
  }

  const advanceOnboardingAfterBubble = (): void => {
    if (!onboarding || onboarding.done) return
    if (onboarding.step < 3) {
      onboarding = advanceOnboarding(onboarding, {
        type: 'bubble-finished',
        step: onboarding.step,
      })
      emit({ type: 'onboarding/advance', step: onboarding.step })
      telemetry.track('onboarding_step', { step: onboarding.step, completed: false })
      enqueueOnboardingBubble(onboarding.step)
      pushSnapshot()
      return
    }
    if (onboarding.step === 3) completeMainSteps()
  }

  function completeMainSteps(): void {
    if (!onboarding || onboarding.done) return
    onboarding = { step: 4, done: false }
    clearBubbles(false)
    emit({ type: 'onboarding/advance', step: 4 })
    telemetry.track('onboarding_step', { step: 4, completed: false })
    clearOptionalTimer()
    optionalTimer = clock.setTimeout(() => {
      optionalTimer = null
      if (onboarding && !onboarding.done && onboarding.step === 4) finishOnboarding()
    }, OPTIONAL_STEP_AUTO_DONE_MS)
    pushSnapshot()
  }

  function finishOnboarding(data?: OnboardingData): void {
    if (!onboarding || onboarding.done) return
    clearOptionalTimer()
    let settingsChanged = false
    if (data?.nickname !== undefined) {
      settings = { ...settings, nickname: normalizeNickname(data.nickname) }
      settingsChanged = true
    }
    if (data?.city !== undefined) {
      settings = { ...settings, city: normalizeCity(data.city) }
      settingsChanged = true
    }
    if (settingsChanged) persistSettings()
    onboarding = { step: 4, done: true }
    runtimeState = { ...runtimeState, onboardingDone: true }
    persistRuntimeState()
    // 清掉仍在展示的引导气泡（若从步骤 1–3 直接完成），避免与完成提示气泡叠加
    clearBubbles(false)
    actor.send({ type: 'onboarding/done' })
    telemetry.track('onboarding_step', { step: 4, completed: true })
    if (!runtimeState.firstTalkHintShown) {
      runtimeState = { ...runtimeState, firstTalkHintShown: true }
      persistRuntimeState()
      enqueueBubbles([content.petLines.onboarding.firstTalkHint], { kind: 'hint', prefix: 'hint' })
    }
    pushSnapshot()
  }

  // ---------------------------------------------------------------------------
  // 回应（W1 占位：本地兜底短句；W2 替换为真实对话链路）
  // ---------------------------------------------------------------------------

  const clearReplyTimer = (): void => {
    if (replyTimer) {
      replyTimer.dispose()
      replyTimer = null
    }
  }

  const deliverReply = (texts: readonly string[], action: ActionCode): void => {
    actor.send({ type: 'reply/ready' })
    if (getBehavior() !== 'speaking') return
    emit({ type: 'pet/action', action })
    enqueueBubbles(texts, { kind: 'reply', prefix: REPLY_BUBBLE_PREFIX })
    if (settings.voiceEnabled && currentBubble) {
      ttsPlaying = true
      emit({
        type: 'tts/speak',
        bubbleId: currentBubble.id,
        text: texts.join(''),
        priority: 'normal',
      })
    }
  }

  const startPlaceholderReply = (): void => {
    clearReplyTimer()
    replyTimer = clock.setTimeout(() => {
      replyTimer = null
      if (getBehavior() !== 'thinking') return
      const fallback = pickFallback('calm', random, content)
      deliverReply(fallback.bubbles, fallback.action)
    }, PLACEHOLDER_REPLY_DELAY_MS)
  }

  // ---------------------------------------------------------------------------
  // 倾听（W1：不录音、不申请麦克风；只走状态与误触判定，W2 接入录音/ASR）
  // ---------------------------------------------------------------------------

  const trackListenStart = (): void => {
    if (getBehavior() !== 'listening') return
    listeningStartedAt = clock.now()
    telemetry.track('listen_start', {})
  }

  const finishListening = (durationMs?: number): void => {
    if (getBehavior() !== 'listening') return
    const start = listeningStartedAt ?? clock.now()
    const elapsed = durationMs ?? Math.max(0, clock.now() - start)
    listeningStartedAt = null
    telemetry.track('listen_end', { duration_ms: Math.round(elapsed), cancel: false })
    if (elapsed < RECORDING_MIN_MS) {
      // < 0.8s 判误触：不调用 AI（PRD F2.1）
      actor.send({ type: 'voice/too-short' })
      enqueueBubbles([content.petLines.reply.tooShort], { kind: 'reply', prefix: 'short' })
      return
    }
    actor.send({ type: 'listening/finish' })
    if (getBehavior() === 'thinking') startPlaceholderReply()
  }

  const cancelListening = (eventType: 'pet/longpress-cancel' | 'voice/cancel'): void => {
    if (getBehavior() !== 'listening') return
    const elapsed = Math.max(0, clock.now() - (listeningStartedAt ?? clock.now()))
    listeningStartedAt = null
    telemetry.track('listen_end', { duration_ms: Math.round(elapsed), cancel: true })
    actor.send({ type: eventType })
  }

  // ---------------------------------------------------------------------------
  // 输入面板
  // ---------------------------------------------------------------------------

  const openInputPanel = (): void => {
    if (!inputOpen) {
      inputOpen = true
      emit({ type: 'input/open' })
    }
    pushSnapshot()
  }

  const closeInputPanel = (): void => {
    if (!inputOpen) return
    inputOpen = false
    emit({ type: 'input/close' })
    pushSnapshot()
  }

  // ---------------------------------------------------------------------------
  // 桌宠交互
  // ---------------------------------------------------------------------------

  const handlePetClick = (): void => {
    const behavior = getBehavior()
    telemetry.track('pet_touch', { area: 'body' })
    if (behavior === 'listening') {
      // 录音中再点咕噜 = 提前结束并发送（PRD F2.1）
      finishListening(clock.now() - (listeningStartedAt ?? clock.now()))
      return
    }
    if (behavior === 'thinking' || behavior === 'startup') return
    interruptReply()
    if (currentBubble?.kind === 'pet') advanceBubble()
    if (behavior === 'remind') emit({ type: 'sign/hide' })
    actor.send({ type: 'pet/click' })
    if (getBehavior() === 'petted') {
      emit({ type: 'sfx/play', name: 'purr' })
      const line = pickPettingLine(random, PETTING_SPEECH_PROBABILITY, content)
      if (line) enqueueBubbles([line], { kind: 'pet', prefix: 'pet' })
    }
  }

  const handleDoubleClick = (): void => {
    const behavior = getBehavior()
    if (
      behavior === 'startup' ||
      behavior === 'listening' ||
      behavior === 'thinking' ||
      behavior === 'dragged' ||
      behavior === 'breathing' ||
      behavior === 'watching' ||
      behavior === 'bedtime'
    ) {
      return
    }
    interruptReply()
    if (behavior === 'remind') emit({ type: 'sign/hide' })
    actor.send({ type: 'pet/double-click' })
    if (getBehavior() === 'idle') openInputPanel()
  }

  const handleDragStart = (): void => {
    const behavior = getBehavior()
    if (
      behavior === 'startup' ||
      behavior === 'listening' ||
      behavior === 'thinking' ||
      behavior === 'dragged' ||
      behavior === 'breathing' ||
      behavior === 'watching' ||
      behavior === 'bedtime'
    ) {
      return
    }
    interruptReply()
    if (behavior === 'remind') emit({ type: 'sign/hide' })
    actor.send({ type: 'pet/drag-start' })
  }

  const handleDragEnd = (): void => {
    actor.send({ type: 'pet/drag-end' })
  }

  const handleLongPressStart = (): void => {
    const behavior = getBehavior()
    if (
      behavior === 'startup' ||
      behavior === 'listening' ||
      behavior === 'thinking' ||
      behavior === 'dragged' ||
      behavior === 'breathing' ||
      behavior === 'watching' ||
      behavior === 'bedtime'
    ) {
      return
    }
    interruptReply()
    if (behavior === 'remind') emit({ type: 'sign/hide' })
    actor.send({ type: 'pet/longpress-start' })
    trackListenStart()
  }

  // ---------------------------------------------------------------------------
  // 菜单 / 设置 / 气泡动作 / 引导步骤
  // ---------------------------------------------------------------------------

  const setQuietOneHour = (): void => {
    runtimeState = { ...runtimeState, quietUntil: clock.now() + QUIET_HOURS_MS }
    persistRuntimeState()
    pushSnapshot()
    emit({ type: 'toast/show', text: content.petLines.toast.quiet1h })
  }

  const handleMenuAction = (item: MenuItem): void => {
    const behavior = getBehavior()
    const busy =
      behavior === 'startup' ||
      behavior === 'listening' ||
      behavior === 'thinking' ||
      behavior === 'dragged' ||
      behavior === 'breathing' ||
      behavior === 'watching' ||
      behavior === 'bedtime'
    switch (item) {
      case 'talk': {
        if (busy) return
        interruptReply()
        if (behavior === 'remind') emit({ type: 'sign/hide' })
        actor.send({ type: 'input/open' })
        if (getBehavior() === 'idle') openInputPanel()
        return
      }
      case 'listen': {
        if (busy) return
        interruptReply()
        if (behavior === 'remind') emit({ type: 'sign/hide' })
        actor.send({ type: 'listen/start' })
        trackListenStart()
        return
      }
      case 'breathe':
      case 'watch':
        emit({ type: 'toast/show', text: content.petLines.toast.comingSoon })
        return
      case 'settings':
        emit({ type: 'toast/show', text: content.petLines.toast.settingsComingSoon })
        return
      case 'quiet-1h':
        setQuietOneHour()
        return
      case 'hide':
      case 'quit':
        // 宿主级菜单项由 main 在进入 CoreRuntime 前拦截
        return
    }
  }

  const handleTextSend = (text: string): void => {
    if (text.trim().length === 0) return
    closeInputPanel()
    const behavior = getBehavior()
    if (
      behavior === 'startup' ||
      behavior === 'listening' ||
      behavior === 'thinking' ||
      behavior === 'dragged' ||
      behavior === 'breathing' ||
      behavior === 'watching' ||
      behavior === 'bedtime'
    ) {
      return
    }
    interruptReply()
    if (behavior === 'remind') emit({ type: 'sign/hide' })
    if (behavior !== 'idle' && behavior !== 'dozing') actor.send({ type: 'input/open' })
    actor.send({ type: 'dialogue/submit' })
    if (getBehavior() === 'thinking') startPlaceholderReply()
  }

  const handleSettingsUpdate = (patch: SettingsPatch): void => {
    const merged = applySettingsPatch(settings, patch)
    if (!merged) return
    const prev = settings
    settings = merged
    persistSettings()
    if (prev.petSize !== settings.petSize) emit({ type: 'pet/set-size', px: settings.petSize })
    if (prev.alwaysOnTop !== settings.alwaysOnTop) {
      emit({ type: 'pet/set-always-on-top', on: settings.alwaysOnTop })
    }
    pushSnapshot()
  }

  const handleBubbleDismiss = (id: string): void => {
    if (currentBubble?.id === id) advanceBubble()
  }

  const handleBubbleAction = (action: string): void => {
    switch (action) {
      case 'onboarding-ack':
        if (onboarding && !onboarding.done && onboarding.step === 3) completeMainSteps()
        return
      case 'onboarding-skip':
        if (onboarding && !onboarding.done && onboarding.step === 4) finishOnboarding()
        return
      default:
        // 邀请 / 回访 / 小报等按钮动作在 W2/W3 接入
        return
    }
  }

  const handleOnboardingStep = (step: number, data?: OnboardingData): void => {
    if (!onboarding || onboarding.done) return
    if (step === 4) finishOnboarding(data)
  }

  const handleSignTapped = (): void => {
    if (getBehavior() !== 'remind') return
    emit({ type: 'sign/hide' })
    actor.send({ type: 'sign/tapped' })
  }

  // ---------------------------------------------------------------------------
  // 分发
  // ---------------------------------------------------------------------------

  const dispatch = async (intent: UiIntent): Promise<void> => {
    switch (intent.type) {
      case 'pet/click':
        handlePetClick()
        return
      case 'pet/double-click':
        handleDoubleClick()
        return
      case 'pet/longpress-start':
        handleLongPressStart()
        return
      case 'pet/longpress-cancel':
        cancelListening('pet/longpress-cancel')
        return
      case 'pet/drag-start':
        handleDragStart()
        return
      case 'pet/drag-end':
        handleDragEnd()
        return
      case 'listening/finish':
        finishListening(intent.durationMs)
        return
      case 'voice/recorded':
        finishListening(intent.durationMs)
        return
      case 'voice/cancel':
        cancelListening('voice/cancel')
        return
      case 'voice/too-short':
        finishListening(0)
        return
      case 'text/send':
        handleTextSend(intent.text)
        return
      case 'text/panel-close':
        closeInputPanel()
        return
      case 'bubble/dismiss':
        handleBubbleDismiss(intent.id)
        return
      case 'bubble/action':
        handleBubbleAction(intent.action)
        return
      case 'sign/tapped':
        handleSignTapped()
        return
      case 'settings/update':
        handleSettingsUpdate(intent.patch)
        return
      case 'menu/action':
        handleMenuAction(intent.item)
        return
      case 'proactive/quiet-1h':
        setQuietOneHour()
        return
      case 'companion/open':
        emit({ type: 'toast/show', text: content.petLines.toast.comingSoon })
        return
      case 'onboarding/step':
        handleOnboardingStep(intent.step, intent.data)
        return
      case 'breathing/exit':
        actor.send({ type: 'breathing/exit', reason: intent.reason })
        return
      case 'bedtime/action':
        actor.send({ type: 'bedtime/action', action: intent.action })
        return
      case 'watch/exit':
        actor.send({ type: 'watch/exit', reason: intent.reason })
        return
      // W2/W3 接入：invite/accept、invite/decline、correction/no、memory/*、crisis/close、demo/action
      // 宿主 / UI 本地处理：window/*、app/quit、spike/*、pet/context-menu、pet/hover
      default:
        return
    }
  }

  const safeRead = async (name: string): Promise<unknown> => {
    try {
      return await storage.read(name)
    } catch {
      return null
    }
  }

  const start = async (): Promise<void> => {
    if (started) return
    settings = parseStoredSettings(await safeRead('settings'))
    const parsedRuntime = RuntimeStateSchema.safeParse(await safeRead('runtime-state'))
    runtimeState = parsedRuntime.success
      ? parsedRuntime.data
      : createDefaultRuntimeState(promptVersion)
    const today = localDateKey(clock.now())
    const firstToday = runtimeState.lastLaunchDate !== today
    runtimeState = { ...runtimeState, promptVersion, lastLaunchDate: today }
    telemetry.track('app_launch', { firstToday })
    started = true
    actor.subscribe(() => {
      if (started) pushSnapshot()
    })
    actor.start()
    if (!runtimeState.onboardingDone) {
      onboarding = createOnboardingState()
      actor.send({ type: 'onboarding/start' })
      telemetry.track('onboarding_step', { step: 1, completed: false })
      enqueueOnboardingBubble(1)
    }
    persistRuntimeState()
    pushSnapshot()
  }

  const stop = (): void => {
    started = false
    if (bubbleTimer) {
      bubbleTimer.dispose()
      bubbleTimer = null
    }
    clearReplyTimer()
    clearOptionalTimer()
    actor.stop()
    listeners.clear()
  }

  return {
    start,
    dispatch,
    dispatchHost: (_event: HostEvent): void => {
      // app/resume / app/unlock / user/active：W2/W3 主动引擎接入
    },
    subscribe(listener: RuntimeListener): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: (): CoreSnapshot => snapshot,
    stop,
  }
}
