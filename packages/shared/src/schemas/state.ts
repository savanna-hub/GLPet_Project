import { z } from 'zod'
import { PetSizeSchema } from './settings'
import type { PetExpression } from './chat'

/**
 * 核心状态快照（实现方案 §3.3 / §3.4）。
 * behaviorState ∈ { startup, idle, dozing, listening, thinking, speaking, petted, dragged,
 *   ignored, remind, breathing, watching, bedtime, sleeping }（PRD §4.6 全部状态）；
 * overlayState ∈ { none, breathing, bedtime, settings, onboarding }；
 * online 正交（网络是否可用）。
 * 注：startup 为应用启动 1.5 秒的初始过渡态（PRD §4.6 状态机「启动」）。
 */

export const BEHAVIOR_STATES = [
  'startup',
  'idle',
  'dozing',
  'listening',
  'thinking',
  'speaking',
  'petted',
  'dragged',
  'ignored',
  'remind',
  'breathing',
  'watching',
  'bedtime',
  'sleeping',
] as const
export const OVERLAY_STATES = ['none', 'breathing', 'bedtime', 'settings', 'onboarding'] as const

export const BehaviorStateSchema = z.enum(BEHAVIOR_STATES)
export const OverlayStateSchema = z.enum(OVERLAY_STATES)
export type BehaviorState = z.infer<typeof BehaviorStateSchema>
export type OverlayState = z.infer<typeof OverlayStateSchema>

export const BUBBLE_KINDS = ['pet', 'reply', 'onboarding', 'hint'] as const
export const BubbleKindSchema = z.enum(BUBBLE_KINDS)
export type BubbleKind = z.infer<typeof BubbleKindSchema>

export const BubbleActionSpecSchema = z.object({
  /** 动作 code（bubble/action intent 的 action 字段原样回传） */
  id: z.string().min(1).max(40),
  /** 按钮文案（≤12 字；来自台词库） */
  label: z.string().min(1).max(12),
  style: z.enum(['primary', 'secondary']),
})
export type BubbleActionSpec = z.infer<typeof BubbleActionSpecSchema>

/**
 * UI 渲染的气泡（同一时刻仅 1 个；多气泡由 CoreRuntime 队列逐条派发，实现方案 §3.6）。
 * 每条气泡对应回应中的 1 条文本（情绪回应 ≤20 字 / 引导与小报 ≤30 字）。
 */
export const BubbleSpecSchema = z.object({
  id: z.string().min(1),
  kind: BubbleKindSchema,
  text: z.string().min(1),
  actions: z.array(BubbleActionSpecSchema).max(2).default([]),
})
export type BubbleSpec = z.infer<typeof BubbleSpecSchema>

/** 首次引导中（overlay=onboarding）时的视图数据 */
export const OnboardingViewSchema = z.object({
  /** 1–3 主引导，4 可选（称呼/城市） */
  step: z.number().int().min(1).max(4),
  totalSteps: z.literal(4),
  canSkip: z.boolean(),
})
export type OnboardingView = z.infer<typeof OnboardingViewSchema>

export const CoreSnapshotSchema = z.object({
  /** 每次变化递增；UI 丢弃旧版本（实现方案 §3.3） */
  rev: z.number().int().nonnegative(),
  behavior: BehaviorStateSchema,
  overlay: OverlayStateSchema,
  online: z.boolean(),
  petSize: PetSizeSchema,
  alwaysOnTop: z.boolean(),
  reducedMotion: z.boolean(),
  nickname: z.string(),
  bubble: BubbleSpecSchema.nullable(),
  onboarding: OnboardingViewSchema.nullable(),
  inputOpen: z.boolean(),
  quietUntil: z.number().nullable(),
  promptVersion: z.string(),
})
export type CoreSnapshot = z.infer<typeof CoreSnapshotSchema>

export function createInitialSnapshot(promptVersion: string): CoreSnapshot {
  return {
    rev: 0,
    behavior: 'startup',
    overlay: 'none',
    online: true,
    petSize: 140,
    alwaysOnTop: true,
    reducedMotion: false,
    nickname: '',
    bubble: null,
    onboarding: null,
    inputOpen: false,
    quietUntil: null,
    promptVersion,
  }
}

/** 行为状态 → 咕噜基础表情（8 表情之一；UI 可被一次性的 pet/action 覆盖） */
export const EXPRESSION_BY_BEHAVIOR: Record<BehaviorState, PetExpression> = {
  startup: 'idle',
  idle: 'idle',
  dozing: 'sleepy',
  listening: 'curious',
  thinking: 'curious',
  speaking: 'idle',
  petted: 'happy',
  dragged: 'curious',
  ignored: 'wronged',
  remind: 'sign',
  breathing: 'comfort',
  watching: 'idle',
  bedtime: 'sleepy',
  sleeping: 'sleeping',
}
