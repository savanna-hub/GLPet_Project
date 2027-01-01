/**
 * @gulu/ui —— React 共享视图层（零 Electron 依赖、不 import packages/core 内部实现）。
 * 桌面端 renderer 与 Web 演示（F13）共用；平台能力经 UiBridge Context 注入。
 */
export { UiBridgeProvider, useUiBridge } from './bridge'
export type { UiBridge } from './bridge'
export { PetApp } from './pet/PetApp'
export { PetSprite } from './components/PetSprite'
export type { PetSpriteProps } from './components/PetSprite'
export { CapsuleButton } from './components/CapsuleButton'
export type { CapsuleButtonProps } from './components/CapsuleButton'
export { BubbleQueue } from './components/BubbleQueue'
export type { BubbleQueueProps } from './components/BubbleQueue'
export { ToastStack } from './components/Toast'
export type { ToastItem, ToastStackProps } from './components/Toast'
export { SignBoard } from './components/SignBoard'
export type { SignBoardProps, SignCountdown } from './components/SignBoard'
export { QuickMenu } from './components/QuickMenu'
export type { QuickMenuProps } from './components/QuickMenu'
export { InputPanel } from './components/InputPanel'
export type { InputPanelProps } from './components/InputPanel'
export { OnboardingOptional, ONBOARDING_DISCLAIMER } from './components/Onboarding'
export type { OnboardingOptionalProps } from './components/Onboarding'
export { DesignDemo } from './dev/DesignDemo'
export { createGestureState, reduceGesture } from './gesture/gestureRecognizer'
export type {
  GestureAction,
  GestureEvent,
  GestureState,
  PendingClick,
  PressPhase,
  PressState,
} from './gesture/gestureRecognizer'
export {
  playPlaceholderSfx,
  playPlaceholderTts,
  stopPlaceholderTts,
} from './audio/placeholder-audio'
