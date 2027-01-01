import { describe, expect, it } from 'vitest'
import { ONBOARDING_OPTIONAL_AUTO_DONE_MS, ONBOARDING_TOTAL_STEPS } from '@gulu/shared'
import { contentBundle } from '../content'
import { bubbleDwellMs } from '../dialogue/bubbleComposer'
import {
  OPTIONAL_STEP_AUTO_DONE_MS,
  advanceOnboarding,
  createOnboardingState,
  onboardingBubbleForStep,
} from './flow'

describe('首次引导 F12 流程（3 步主引导 + 1 步可选）', () => {
  it('初始为第 1 步；共 4 步', () => {
    expect(createOnboardingState()).toEqual({ step: 1, done: false })
    expect(ONBOARDING_TOTAL_STEPS).toBe(4)
    expect(OPTIONAL_STEP_AUTO_DONE_MS).toBe(ONBOARDING_OPTIONAL_AUTO_DONE_MS)
  })

  it('第 1–3 步文案来自台词库，第 3 步带「知道啦」按钮，第 4 步无气泡', () => {
    const steps = contentBundle.petLines.onboarding.steps
    for (const step of [1, 2, 3] as const) {
      const bubble = onboardingBubbleForStep(step)
      expect(bubble?.text).toBe(steps.find((s) => s.step === step)?.bubbles[0])
      expect(bubble?.dwellMs).toBe(bubbleDwellMs(bubble?.text ?? ''))
    }
    const third = onboardingBubbleForStep(3)
    expect(third?.actions).toEqual([
      {
        id: 'onboarding-ack',
        label: contentBundle.petLines.onboarding.steps[2]?.ackLabel,
        style: 'primary',
      },
    ])
    expect(onboardingBubbleForStep(1)?.actions).toEqual([])
    expect(onboardingBubbleForStep(4)).toBeNull()
  })

  it('不点按钮时按气泡自然推进：1 → 2 → 3 → 4', () => {
    let state = createOnboardingState()
    state = advanceOnboarding(state, { type: 'bubble-finished', step: 1 })
    expect(state).toEqual({ step: 2, done: false })
    state = advanceOnboarding(state, { type: 'bubble-finished', step: 2 })
    expect(state).toEqual({ step: 3, done: false })
    state = advanceOnboarding(state, { type: 'bubble-finished', step: 3 })
    expect(state).toEqual({ step: 4, done: false })
    state = advanceOnboarding(state, { type: 'bubble-finished', step: 4 })
    expect(state).toEqual({ step: 4, done: true })
  })

  it('「知道啦」ack 仅在 step 3 生效；可选步骤保存/跳过完成', () => {
    const at3 = { step: 3 as const, done: false }
    expect(advanceOnboarding(at3, { type: 'ack', step: 3 })).toEqual({ step: 4, done: false })
    expect(advanceOnboarding({ step: 1, done: false }, { type: 'ack', step: 1 })).toEqual({
      step: 1,
      done: false,
    })
    expect(advanceOnboarding({ step: 4, done: false }, { type: 'optional-skip' })).toEqual({
      step: 4,
      done: true,
    })
    expect(
      advanceOnboarding(
        { step: 4, done: false },
        { type: 'optional-save', data: { nickname: '小明' } },
      ),
    ).toEqual({ step: 4, done: true })
    expect(advanceOnboarding({ step: 3, done: false }, { type: 'optional-skip' })).toEqual({
      step: 3,
      done: false,
    })
  })

  it('事件步数不匹配 / 已完成时状态不变', () => {
    expect(
      advanceOnboarding({ step: 1, done: false }, { type: 'bubble-finished', step: 2 }),
    ).toEqual({ step: 1, done: false })
    const done = { step: 4 as const, done: true }
    expect(advanceOnboarding(done, { type: 'bubble-finished', step: 4 })).toBe(done)
    expect(advanceOnboarding(done, { type: 'ack', step: 3 })).toBe(done)
  })
})
