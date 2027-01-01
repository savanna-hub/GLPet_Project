import { describe, expect, it } from 'vitest'
import {
  ONBOARDING_OPTIONAL_AUTO_DONE_MS,
  PETTED_DURATION_MS,
  QUIET_HOURS_MS,
  STARTUP_INTRO_MS,
  createDefaultRuntimeState,
  type CoreEffect,
  type TelemetryEvent,
  type TelemetryEventName,
} from '@gulu/shared'
import { PROMPT_VERSION } from '@gulu/content'
import { contentBundle } from './content'
import { bubbleDwellMs } from './dialogue/bubbleComposer'
import type { ClockPort, Disposable, RandomPort, StoragePort } from './ports'
import { createCoreRuntime, type CoreRuntime } from './runtime'

const T0 = new Date(2027, 0, 2, 12, 0, 0).getTime()

class FakeClock implements ClockPort {
  private current: number
  private seq = 0
  private timers: Array<{ id: number; at: number; fn: () => void; done: boolean }> = []

  constructor(start: number) {
    this.current = start
  }

  now(): number {
    return this.current
  }

  setTimeout(fn: () => void, ms: number): Disposable {
    this.seq += 1
    const timer = { id: this.seq, at: this.current + Math.max(0, ms), fn, done: false }
    this.timers.push(timer)
    return {
      dispose: () => {
        timer.done = true
      },
    }
  }

  advance(ms: number): void {
    const target = this.current + ms
    for (;;) {
      const due = this.timers
        .filter((t) => !t.done && t.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0]
      if (!due) break
      due.done = true
      this.current = Math.max(this.current, due.at)
      due.fn()
    }
    this.current = target
  }
}

class FakeStorage implements StoragePort {
  data = new Map<string, unknown>()
  events: TelemetryEvent[] = []

  async read<T>(name: string): Promise<T | null> {
    const value = this.data.get(name)
    return value === undefined ? null : (structuredClone(value) as T)
  }

  async write<T>(name: string, value: T): Promise<void> {
    this.data.set(name, structuredClone(value))
  }

  async appendEvent(event: TelemetryEvent): Promise<void> {
    this.events.push(event)
  }

  eventNames(): TelemetryEventName[] {
    return this.events.map((e) => e.event)
  }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 40; i += 1) await Promise.resolve()
}

interface Harness {
  runtime: CoreRuntime
  clock: FakeClock
  storage: FakeStorage
  effects: CoreEffect[]
  snap: () => ReturnType<CoreRuntime['getSnapshot']>
  events: (name: TelemetryEventName) => TelemetryEvent[]
}

function createHarness(
  options: {
    storage?: FakeStorage
    start?: number
    random?: RandomPort
    onboarded?: boolean
    day?: string
  } = {},
): Harness {
  const storage = options.storage ?? new FakeStorage()
  if (options.onboarded && !storage.data.has('runtime-state')) {
    storage.data.set('runtime-state', {
      ...createDefaultRuntimeState(PROMPT_VERSION),
      onboardingDone: true,
      firstTalkHintShown: true,
      lastLaunchDate: options.day ?? '2027-01-02',
    })
  }
  const clock = new FakeClock(options.start ?? T0)
  const runtime = createCoreRuntime({
    storage,
    clock,
    random: options.random ?? { next: () => 0.99 },
  })
  const effects: CoreEffect[] = []
  runtime.subscribe((effect) => effects.push(effect))
  return {
    runtime,
    clock,
    storage,
    effects,
    snap: () => runtime.getSnapshot(),
    events: (name) => storage.events.filter((e) => e.event === name),
  }
}

async function createOnboardedIdle(options: { random?: RandomPort } = {}): Promise<Harness> {
  const h = createHarness({ onboarded: true, ...options })
  await h.runtime.start()
  await flushMicrotasks()
  h.clock.advance(STARTUP_INTRO_MS)
  expect(h.snap().behavior).toBe('idle')
  return h
}

const ONB = contentBundle.petLines.onboarding

describe('CoreRuntime · 首次引导 F12', () => {
  it('首次启动进入引导：3 步主引导 + 免责声明文案 + 可选步骤 + 完成提示', async () => {
    const h = createHarness()
    await h.runtime.start()
    await flushMicrotasks()
    let snap = h.snap()
    expect(snap.overlay).toBe('onboarding')
    expect(snap.onboarding).toEqual({ step: 1, totalSteps: 4, canSkip: false })
    expect(snap.bubble).toMatchObject({
      kind: 'onboarding',
      text: ONB.steps[0]?.bubbles[0],
      actions: [],
    })
    expect(ONB.disclaimer).toContain('不是医生')
    expect(h.storage.eventNames()).toEqual(
      expect.arrayContaining(['app_launch', 'onboarding_step']),
    )
    expect(h.storage.data.get('runtime-state')).toMatchObject({
      onboardingDone: false,
      lastLaunchDate: '2027-01-02',
      promptVersion: PROMPT_VERSION,
    })

    // 不点任何按钮：按气泡停留时长自然推进
    h.clock.advance(bubbleDwellMs(ONB.steps[0]?.bubbles[0] ?? ''))
    snap = h.snap()
    expect(snap.onboarding?.step).toBe(2)
    expect(snap.bubble?.text).toBe(ONB.steps[1]?.bubbles[0])

    h.clock.advance(bubbleDwellMs(ONB.steps[1]?.bubbles[0] ?? ''))
    snap = h.snap()
    expect(snap.onboarding?.step).toBe(3)
    expect(snap.bubble?.text).toBe(ONB.steps[2]?.bubbles[0])
    expect(snap.bubble?.actions).toEqual([
      { id: 'onboarding-ack', label: ONB.steps[2]?.ackLabel, style: 'primary' },
    ])

    h.clock.advance(bubbleDwellMs(ONB.steps[2]?.bubbles[0] ?? ''))
    snap = h.snap()
    expect(snap.onboarding).toEqual({ step: 4, totalSteps: 4, canSkip: true })
    expect(snap.bubble).toBeNull()

    // 可选步骤不操作：自动结束引导，并显示一次「按住我，说句话试试」
    h.clock.advance(ONBOARDING_OPTIONAL_AUTO_DONE_MS)
    await flushMicrotasks()
    snap = h.snap()
    expect(snap.overlay).toBe('none')
    expect(snap.onboarding).toBeNull()
    expect(snap.behavior).toBe('idle')
    expect(snap.bubble).toMatchObject({
      kind: 'hint',
      text: ONB.firstTalkHint,
    })
    expect(h.storage.data.get('runtime-state')).toMatchObject({
      onboardingDone: true,
      firstTalkHintShown: true,
    })
    expect(
      h
        .events('onboarding_step')
        .some((e) => e.props['step'] === 4 && e.props['completed'] === true),
    ).toBe(true)

    // 提示气泡自然消失
    h.clock.advance(bubbleDwellMs(ONB.firstTalkHint))
    expect(h.snap().bubble).toBeNull()
    h.runtime.stop()
  })

  it('「知道啦」→ 可选步骤保存称呼/城市 → 完成并持久化设置', async () => {
    const h = createHarness()
    await h.runtime.start()
    await flushMicrotasks()
    h.clock.advance(bubbleDwellMs(ONB.steps[0]?.bubbles[0] ?? ''))
    h.clock.advance(bubbleDwellMs(ONB.steps[1]?.bubbles[0] ?? ''))
    const bubbleId = h.snap().bubble?.id ?? ''
    await h.runtime.dispatch({ type: 'bubble/action', id: bubbleId, action: 'onboarding-ack' })
    expect(h.snap().onboarding?.step).toBe(4)
    expect(h.snap().bubble).toBeNull()

    await h.runtime.dispatch({
      type: 'onboarding/step',
      step: 4,
      data: { nickname: '  小明  ', city: '杭州' },
    })
    await flushMicrotasks()
    const snap = h.snap()
    expect(snap.overlay).toBe('none')
    expect(snap.nickname).toBe('小明')
    expect(snap.bubble?.text).toBe(ONB.firstTalkHint)
    expect(h.storage.data.get('settings')).toMatchObject({
      schemaVersion: 1,
      nickname: '小明',
      city: '杭州',
    })
    // 再次启动：不再进入引导，也不再显示首次说话提示
    h.runtime.stop()
    const h2 = createHarness({ storage: h.storage, start: T0 + 60_000 })
    await h2.runtime.start()
    await flushMicrotasks()
    expect(h2.snap().overlay).toBe('none')
    expect(h2.snap().bubble).toBeNull()
    expect(h2.snap().nickname).toBe('小明')
    const launches = h2.events('app_launch')
    expect(launches[launches.length - 1]?.props['firstToday']).toBe(false)
    h2.runtime.stop()
  })

  it('可选步骤「先跳过」→ 完成引导；跨天启动 app_launch.firstToday=true', async () => {
    const h = createHarness()
    await h.runtime.start()
    await flushMicrotasks()
    h.clock.advance(bubbleDwellMs(ONB.steps[0]?.bubbles[0] ?? ''))
    h.clock.advance(bubbleDwellMs(ONB.steps[1]?.bubbles[0] ?? ''))
    await h.runtime.dispatch({
      type: 'bubble/action',
      id: h.snap().bubble?.id ?? '',
      action: 'onboarding-ack',
    })
    await h.runtime.dispatch({
      type: 'bubble/action',
      id: 'onboarding-optional',
      action: 'onboarding-skip',
    })
    expect(h.snap().overlay).toBe('none')
    expect(h.storage.data.get('runtime-state')).toMatchObject({ onboardingDone: true })
    h.runtime.stop()

    const nextDay = new Date(2027, 0, 3, 9, 0, 0).getTime()
    const h2 = createHarness({ storage: h.storage, start: nextDay })
    await h2.runtime.start()
    await flushMicrotasks()
    const launches = h2.events('app_launch')
    expect(launches[launches.length - 1]?.props['firstToday']).toBe(true)
    h2.runtime.stop()
  })
})

describe('CoreRuntime · F1 基础互动', () => {
  it('单击被摸：petted + 咕噜音效；30% 概率冒一句；1.5s 回 idle；气泡按时收起', async () => {
    const h = await createOnboardedIdle({ random: { next: () => 0 } })
    await h.runtime.dispatch({ type: 'pet/click' })
    expect(h.snap().behavior).toBe('petted')
    expect(h.effects.some((e) => e.type === 'sfx/play' && e.name === 'purr')).toBe(true)
    const line = contentBundle.petLines.petting.lines[0] ?? ''
    expect(h.snap().bubble).toMatchObject({ kind: 'pet', text: line })
    expect(h.events('pet_touch')).toHaveLength(1)

    h.clock.advance(PETTED_DURATION_MS)
    expect(h.snap().behavior).toBe('idle')
    expect(h.snap().bubble?.text).toBe(line)
    h.clock.advance(bubbleDwellMs(line))
    expect(h.snap().bubble).toBeNull()

    // 概率未命中：只有音效，不冒泡
    const h2 = await createOnboardedIdle({ random: { next: () => 0.99 } })
    await h2.runtime.dispatch({ type: 'pet/click' })
    expect(h2.snap().behavior).toBe('petted')
    expect(h2.snap().bubble).toBeNull()
    h.runtime.stop()
    h2.runtime.stop()
  })

  it('拖动：>8px 进入 dragged；拖动中禁止录音；松手回 idle', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'pet/drag-start' })
    expect(h.snap().behavior).toBe('dragged')
    await h.runtime.dispatch({ type: 'pet/longpress-start' })
    expect(h.snap().behavior).toBe('dragged')
    expect(h.events('listen_start')).toHaveLength(0)
    await h.runtime.dispatch({ type: 'pet/drag-end' })
    expect(h.snap().behavior).toBe('idle')
    h.runtime.stop()
  })

  it('气泡可收起（bubble/dismiss）', async () => {
    const h = await createOnboardedIdle({ random: { next: () => 0 } })
    await h.runtime.dispatch({ type: 'pet/click' })
    const id = h.snap().bubble?.id ?? ''
    await h.runtime.dispatch({ type: 'bubble/dismiss', id })
    expect(h.snap().bubble).toBeNull()
    await h.runtime.dispatch({ type: 'bubble/dismiss', id: 'unknown' })
    expect(h.snap().bubble).toBeNull()
    h.runtime.stop()
  })

  it('双击打开输入面板；文字发送 → thinking → 占位回应 speaking；点击咕噜停 TTS 并收起气泡', async () => {
    const h = await createOnboardedIdle({ random: { next: () => 0.99 } })
    await h.runtime.dispatch({ type: 'pet/double-click' })
    expect(h.snap().inputOpen).toBe(true)
    expect(h.effects.some((e) => e.type === 'input/open')).toBe(true)

    await h.runtime.dispatch({ type: 'text/send', text: '  在吗  ' })
    expect(h.snap().inputOpen).toBe(false)
    expect(h.snap().behavior).toBe('thinking')
    h.clock.advance(600)
    expect(h.snap().behavior).toBe('speaking')
    expect(h.snap().bubble?.kind).toBe('reply')
    expect(h.effects.some((e) => e.type === 'tts/speak')).toBe(true)
    expect(h.effects.some((e) => e.type === 'pet/action')).toBe(true)

    await h.runtime.dispatch({ type: 'pet/click' })
    expect(h.effects.some((e) => e.type === 'tts/stop')).toBe(true)
    expect(h.snap().behavior).toBe('petted')
    expect(h.snap().bubble).toBeNull()
    h.clock.advance(PETTED_DURATION_MS)
    expect(h.snap().behavior).toBe('idle')
    h.runtime.stop()
  })

  it('关闭语音设置时回应不发送 tts/speak', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'settings/update', patch: { voiceEnabled: false } })
    await h.runtime.dispatch({ type: 'pet/double-click' })
    await h.runtime.dispatch({ type: 'text/send', text: '嗨' })
    h.clock.advance(600)
    expect(h.snap().behavior).toBe('speaking')
    expect(h.effects.some((e) => e.type === 'tts/speak')).toBe(false)
    h.runtime.stop()
  })

  it('输入面板 Esc / 关闭：text/panel-close 收起面板', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'pet/double-click' })
    expect(h.snap().inputOpen).toBe(true)
    await h.runtime.dispatch({ type: 'text/panel-close' })
    expect(h.snap().inputOpen).toBe(false)
    expect(h.effects.some((e) => e.type === 'input/close')).toBe(true)
    h.runtime.stop()
  })
})

describe('CoreRuntime · 倾听（W1 形态与误触判定）', () => {
  it('长按 ≥0.4s → listening；有效时长 → thinking → speaking', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'pet/longpress-start' })
    expect(h.snap().behavior).toBe('listening')
    expect(h.events('listen_start')).toHaveLength(1)
    h.clock.advance(1000)
    await h.runtime.dispatch({ type: 'listening/finish', durationMs: 1000 })
    await flushMicrotasks()
    expect(h.snap().behavior).toBe('thinking')
    expect(h.events('listen_end')[0]?.props).toMatchObject({
      duration_ms: 1000,
      cancel: false,
    })
    h.clock.advance(600)
    expect(h.snap().behavior).toBe('speaking')
    h.runtime.stop()
  })

  it('<0.8s 误触：不调 AI，气泡「嗯？我刚刚没听清。」并回 idle', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'pet/longpress-start' })
    await h.runtime.dispatch({ type: 'listening/finish', durationMs: 500 })
    expect(h.snap().behavior).toBe('idle')
    expect(h.snap().bubble).toMatchObject({
      kind: 'reply',
      text: contentBundle.petLines.reply.tooShort,
    })
    expect(h.effects.some((e) => e.type === 'tts/speak')).toBe(false)
    h.runtime.stop()
  })

  it('取消（voice/cancel）→ idle，记录 cancel=true；菜单「竖起耳朵」点击咕噜提前结束', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'pet/longpress-start' })
    h.clock.advance(500)
    await h.runtime.dispatch({ type: 'voice/cancel' })
    await flushMicrotasks()
    expect(h.snap().behavior).toBe('idle')
    expect(h.events('listen_end')[0]?.props).toMatchObject({ cancel: true })

    await h.runtime.dispatch({ type: 'menu/action', item: 'listen' })
    expect(h.snap().behavior).toBe('listening')
    h.clock.advance(1000)
    await h.runtime.dispatch({ type: 'pet/click' })
    expect(h.snap().behavior).toBe('thinking')
    h.runtime.stop()
  })
})

describe('CoreRuntime · 菜单 / 设置 / 安静一小时', () => {
  it('安静 1 小时：写入 quietUntil 并提示', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'menu/action', item: 'quiet-1h' })
    expect(h.snap().quietUntil).toBe(T0 + STARTUP_INTRO_MS + QUIET_HOURS_MS)
    expect(h.storage.data.get('runtime-state')).toMatchObject({
      quietUntil: T0 + STARTUP_INTRO_MS + QUIET_HOURS_MS,
    })
    expect(
      h.effects.some(
        (e) => e.type === 'toast/show' && e.text === contentBundle.petLines.toast.quiet1h,
      ),
    ).toBe(true)
    await h.runtime.dispatch({ type: 'proactive/quiet-1h' })
    h.runtime.stop()
  })

  it('W1 未接入的菜单项给出人设化提示', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({ type: 'menu/action', item: 'breathe' })
    await h.runtime.dispatch({ type: 'menu/action', item: 'watch' })
    await h.runtime.dispatch({ type: 'menu/action', item: 'settings' })
    const toasts = h.effects.filter((e) => e.type === 'toast/show').map((e) => e.text)
    expect(toasts.slice(0, 2)).toEqual([
      contentBundle.petLines.toast.comingSoon,
      contentBundle.petLines.toast.comingSoon,
    ])
    expect(toasts[2]).toBe(contentBundle.petLines.toast.settingsComingSoon)
    h.runtime.stop()
  })

  it('设置更新：持久化并发出尺寸 / 置顶副作用；非法补丁忽略', async () => {
    const h = await createOnboardedIdle()
    await h.runtime.dispatch({
      type: 'settings/update',
      patch: { petSize: 180, alwaysOnTop: false },
    })
    expect(h.snap().petSize).toBe(180)
    expect(h.snap().alwaysOnTop).toBe(false)
    expect(h.effects.some((e) => e.type === 'pet/set-size' && e.px === 180)).toBe(true)
    expect(h.effects.some((e) => e.type === 'pet/set-always-on-top' && e.on === false)).toBe(true)
    expect(h.storage.data.get('settings')).toMatchObject({ petSize: 180, alwaysOnTop: false })
    await h.runtime.dispatch({ type: 'settings/update', patch: { volume: 999 } })
    expect(h.storage.data.get('settings')).toMatchObject({ petSize: 180 })
    h.runtime.stop()
  })
})
