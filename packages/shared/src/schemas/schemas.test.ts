import { describe, expect, it } from 'vitest'
import { CoreSnapshotSchema, createInitialSnapshot } from './state'
import { DesktopEffectSchema, UiIntentSchema, HostEventSchema } from './ipc'
import { RuntimeStateSchema, createDefaultRuntimeState, WindowStateSchema } from './storage'
import { SettingsSchema } from './settings'
import { ChatResponseSchema, buildCrisisShortCircuit } from './chat'

describe('跨端契约 Schema 回归（防判别联合重复 / 校验回归）', () => {
  it('DesktopEffectSchema 解析全部 W1 用到的 CoreEffect 类型（含 overlay/open 两种 kind）', () => {
    const snapshot = createInitialSnapshot('chat.v1')
    const samples: unknown[] = [
      { type: 'state/snapshot', snapshot },
      {
        type: 'bubble/show',
        bubble: { id: 'b1', kind: 'reply', text: '嗯，我在听。', actions: [] },
      },
      { type: 'bubble/hide', id: 'b1' },
      { type: 'bubble/clear' },
      { type: 'pet/action', action: 'approach_comfort' },
      { type: 'sign/show', text: '眼睛酸不酸？' },
      { type: 'sign/hide' },
      { type: 'tts/speak', bubbleId: 'b1', text: '嗯，我在听。', priority: 'normal' },
      { type: 'tts/stop' },
      { type: 'sfx/play', name: 'purr' },
      { type: 'overlay/open', kind: 'breathing' },
      {
        type: 'overlay/open',
        kind: 'bedtime',
        card: { title: '今天到这里就够了。', body: '晚安。', actions: [] },
      },
      { type: 'overlay/close' },
      { type: 'toast/show', text: '这个还在学，等我一下下。' },
      { type: 'pet/set-size', px: 180 },
      { type: 'pet/set-always-on-top', on: false },
      { type: 'input/open' },
      { type: 'input/close' },
      { type: 'window/drag-ended', reason: 'idle-timeout' },
    ]
    for (const sample of samples) {
      const result = DesktopEffectSchema.safeParse(sample)
      expect(result.success, JSON.stringify(sample)).toBe(true)
    }
    expect(DesktopEffectSchema.safeParse({ type: 'toast/show', text: '' }).success).toBe(false)
    expect(DesktopEffectSchema.safeParse({ type: 'pet/action', action: 'unknown' }).success).toBe(
      false,
    )
  })

  it('UiIntentSchema 解析 W1 全部交互 intent', () => {
    const samples: unknown[] = [
      { type: 'window/set-ignore-mouse', ignore: true },
      { type: 'window/reset-position' },
      { type: 'pet/click' },
      { type: 'pet/double-click' },
      { type: 'pet/longpress-start' },
      { type: 'pet/longpress-cancel' },
      { type: 'pet/drag-start' },
      { type: 'pet/drag-end' },
      { type: 'pet/context-menu' },
      { type: 'pet/hover', inside: true },
      { type: 'listening/finish' },
      { type: 'listening/finish', durationMs: 1200 },
      { type: 'voice/cancel' },
      { type: 'voice/too-short' },
      { type: 'text/send', text: '在吗' },
      { type: 'text/panel-close' },
      { type: 'bubble/dismiss', id: 'b1' },
      { type: 'bubble/action', id: 'b1', action: 'onboarding-ack' },
      { type: 'settings/update', patch: { petSize: 180 } },
      { type: 'menu/action', item: 'quiet-1h' },
      { type: 'onboarding/step', step: 4, data: { nickname: '小明', city: '杭州' } },
      { type: 'proactive/quiet-1h' },
      { type: 'companion/open' },
      { type: 'breathing/exit', reason: 'esc' },
      { type: 'bedtime/action', action: 'snooze' },
      { type: 'watch/exit', reason: 'manual' },
      { type: 'sign/tapped' },
      { type: 'crisis/close' },
      { type: 'app/quit' },
    ]
    for (const sample of samples) {
      const result = UiIntentSchema.safeParse(sample)
      expect(result.success, JSON.stringify(sample)).toBe(true)
    }
    expect(UiIntentSchema.safeParse({ type: 'text/send', text: '   ' }).success).toBe(false)
    expect(UiIntentSchema.safeParse({ type: 'menu/action', item: 'nope' }).success).toBe(false)
    expect(UiIntentSchema.safeParse({ type: 'onboarding/step', step: 9 }).success).toBe(false)
    expect(HostEventSchema.safeParse({ type: 'app/resume' }).success).toBe(true)
  })

  it('text/send 会 trim 并截断到 2000 字（CHAT_INPUT_MAX_CHARS）', () => {
    const parsed = UiIntentSchema.parse({ type: 'text/send', text: `  ${'啊'.repeat(2100)}  ` })
    expect(parsed.type).toBe('text/send')
    if (parsed.type === 'text/send') expect(parsed.text).toHaveLength(2000)
  })

  it('存储 Schema：runtime-state / window-state 默认值可解析', () => {
    expect(RuntimeStateSchema.safeParse(createDefaultRuntimeState('chat.v1')).success).toBe(true)
    expect(
      WindowStateSchema.safeParse({ schemaVersion: 1, displayId: 1, x: 10, y: 20 }).success,
    ).toBe(true)
    expect(WindowStateSchema.safeParse({ displayId: 1, x: 10, y: 20 }).success).toBe(false)
    expect(SettingsSchema.safeParse({}).success).toBe(false)
  })

  it('CoreSnapshot / ChatResponse 契约', () => {
    expect(CoreSnapshotSchema.safeParse(createInitialSnapshot('chat.v1')).success).toBe(true)
    const crisis = buildCrisisShortCircuit('server_keyword')
    expect(ChatResponseSchema.safeParse(crisis).success).toBe(true)
    expect(crisis.severity).toBe('crisis')
    expect(crisis.bubbles).toEqual([])
  })
})
