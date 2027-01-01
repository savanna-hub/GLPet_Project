import { z } from 'zod'
import { SIGN_BOARD_MAX_CHARS } from '../constants'
import { ActionCodeSchema, SfxNameSchema } from './chat'
import { PetSizeSchema } from './settings'
import { BubbleSpecSchema, CoreSnapshotSchema } from './state'

/**
 * CoreEffect：CoreRuntime 发出的副作用指令（实现方案 §3.3）。
 * 桌面端经 `gulu:effect` 发到 renderer（`state/snapshot` 走 `gulu:sync`）；
 * Web 演示由 LocalBridge 直接消费。
 */

export const TtsSpeakEffectSchema = z.object({
  type: z.literal('tts/speak'),
  bubbleId: z.string().min(1),
  text: z.string().min(1),
  priority: z.enum(['normal', 'soft']),
})

export const SignCountdownSchema = z.object({
  from: z.literal(1),
  to: z.literal(10),
  intervalMs: z.number().int().positive(),
})

export const BedtimeCardSchema = z.object({
  title: z.string().min(1),
  body: z.string().min(1),
  actions: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      style: z.enum(['primary', 'secondary']),
    }),
  ),
})
export type BedtimeCard = z.infer<typeof BedtimeCardSchema>

export const HotlineSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  number: z.string().min(1),
  tel: z.string().min(1),
  serviceHours: z.string().min(1),
})
export type Hotline = z.infer<typeof HotlineSchema>

export const CrisisCardSchema = z.object({
  title: z.string().min(1),
  lines: z.array(z.string().min(1)),
  hotlines: z.array(HotlineSchema),
  closeLabel: z.string().min(1),
})
export type CrisisCard = z.infer<typeof CrisisCardSchema>

const CoreEffectInnerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bubble/show'), bubble: BubbleSpecSchema }),
  z.object({ type: z.literal('bubble/hide'), id: z.string().min(1) }),
  z.object({ type: z.literal('bubble/clear') }),
  z.object({ type: z.literal('pet/action'), action: ActionCodeSchema }),
  z.object({
    type: z.literal('sign/show'),
    text: z.string().min(1).max(SIGN_BOARD_MAX_CHARS),
    countdown: SignCountdownSchema.optional(),
  }),
  z.object({ type: z.literal('sign/hide') }),
  TtsSpeakEffectSchema,
  z.object({ type: z.literal('tts/stop') }),
  z.object({ type: z.literal('sfx/play'), name: SfxNameSchema }),
  z.object({ type: z.literal('overlay/close') }),
  z.object({ type: z.literal('window/show-settings'), tab: z.string().optional() }),
  z.object({ type: z.literal('window/open-companion') }),
  z.object({ type: z.literal('toast/show'), text: z.string().min(1) }),
  z.object({ type: z.literal('pet/set-size'), px: PetSizeSchema }),
  z.object({ type: z.literal('pet/set-always-on-top'), on: z.boolean() }),
  z.object({ type: z.literal('apps/open-bilibili'), bvid: z.string().optional() }),
  z.object({ type: z.literal('crisis/show'), card: CrisisCardSchema }),
  z.object({
    type: z.literal('onboarding/advance'),
    step: z.number().int().min(1).max(4),
  }),
  z.object({ type: z.literal('input/open') }),
  z.object({ type: z.literal('input/close') }),
  z.object({ type: z.literal('state/snapshot'), snapshot: CoreSnapshotSchema }),
])

/** overlay/open 有 breathing / bedtime 两种变体（按 kind 区分），需与按 type 区分的其余 effect 分开联合 */
const OverlayOpenEffectSchema = z.discriminatedUnion('kind', [
  z.object({ type: z.literal('overlay/open'), kind: z.literal('breathing') }),
  z.object({
    type: z.literal('overlay/open'),
    kind: z.literal('bedtime'),
    card: BedtimeCardSchema,
  }),
])

export const CoreEffectSchema = z.union([OverlayOpenEffectSchema, CoreEffectInnerSchema])
export type CoreEffect = z.infer<typeof CoreEffectSchema>
