import {
  ONBOARDING_OPTIONAL_AUTO_DONE_MS,
  ONBOARDING_TOTAL_STEPS,
  type BubbleActionSpec,
  type OnboardingData,
} from '@gulu/shared'
import { getOnboardingStepText } from '../content'
import { bubbleDwellMs } from '../dialogue/bubbleComposer'

/**
 * 首次引导 F12 流程（PRD F12 / 实现方案 §7.2）：
 * 3 步主引导 + 1 步可选（称呼/城市，可跳过）+ 免责声明一行 + 完成后一次提示气泡。
 * 纯状态推导（不依赖 XState），便于单测；不点任何按钮时按气泡停留时长自然推进，不阻塞使用。
 * 麦克风权限不在引导里申请（PRD F12）。
 */

export type OnboardingStep = 1 | 2 | 3 | 4

export interface OnboardingState {
  step: OnboardingStep
  done: boolean
}

export type OnboardingEvent =
  | { type: 'bubble-finished'; step: OnboardingStep }
  | { type: 'ack'; step: OnboardingStep }
  | { type: 'optional-save'; data: OnboardingData }
  | { type: 'optional-skip' }

export function createOnboardingState(): OnboardingState {
  return { step: 1, done: false }
}

export function advanceOnboarding(state: OnboardingState, event: OnboardingEvent): OnboardingState {
  if (state.done) return state
  switch (event.type) {
    case 'bubble-finished':
      if (event.step !== state.step) return state
      if (state.step < ONBOARDING_TOTAL_STEPS) {
        return { step: (state.step + 1) as OnboardingStep, done: false }
      }
      return { step: 4, done: true }
    case 'ack':
      // 「知道啦」只在第 3 步
      if (state.step === 3) return { step: 4, done: false }
      return state
    case 'optional-save':
    case 'optional-skip':
      if (state.step === 4) return { step: 4, done: true }
      return state
  }
}

export interface OnboardingBubbleSpec {
  step: OnboardingStep
  text: string
  actions: BubbleActionSpec[]
  /** 自然消失前的停留时长（4s + 0.15s/字，上限 10s） */
  dwellMs: number
}

/** 第 1–3 步引导气泡（第 4 步为表单，不出气泡） */
export function onboardingBubbleForStep(step: OnboardingStep): OnboardingBubbleSpec | null {
  if (step === 4) return null
  const stepText = getOnboardingStepText(step)
  const text = stepText.bubbles[0] ?? ''
  const actions: BubbleActionSpec[] =
    step === 3
      ? [
          {
            id: 'onboarding-ack',
            label: stepText.ackLabel ?? '知道啦',
            style: 'primary',
          },
        ]
      : []
  return { step, text, actions, dwellMs: bubbleDwellMs(text) }
}

/** 可选步骤（称呼/城市）无操作自动结束等待时长 */
export const OPTIONAL_STEP_AUTO_DONE_MS = ONBOARDING_OPTIONAL_AUTO_DONE_MS
