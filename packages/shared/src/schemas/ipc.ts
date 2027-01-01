import { z } from 'zod'
import {
  ASR_MAX_AUDIO_BYTES,
  CHAT_INPUT_MAX_CHARS,
  NICKNAME_MAX_CHARS,
  RECORDING_MAX_MS,
  WEATHER_CITY_MAX_CHARS,
} from '../constants'
import { AcousticFeaturesSchema } from './audio'
import { EmotionSchema } from './chat'
import { CoreEffectSchema } from './effects'
import { SettingsPatchSchema } from './settings'

/**
 * 桌面端 IPC 契约（实现方案 §3.2 / §3.3）。
 * - UiIntent：renderer → main（`gulu:intent`，Zod 逐个校验，失败只记 warn）
 * - HostEvent：仅主进程 / 宿主产生，直接送入 CoreRuntime（不经 renderer IPC）
 * - DesktopEffect：main → renderer（`gulu:effect`，`state/snapshot` 走 `gulu:sync`）
 * 通道常量在 bridge.ts。
 */

/** 16k 单声道 16bit WAV 最长为 RECORDING_MAX_MS 的 base64 上限（2MB 音频内） */
const S2_WAV_MAX_BASE64_CHARS = Math.ceil(ASR_MAX_AUDIO_BYTES / 3) * 4

// ---------------------------------------------------------------------------
// 窗口 / 宿主级 intent（main 直接处理，不进 CoreRuntime）
// ---------------------------------------------------------------------------

export const WindowSetIgnoreMouseIntentSchema = z.object({
  type: z.literal('window/set-ignore-mouse'),
  ignore: z.boolean(),
})

export const WindowResetPositionIntentSchema = z.object({
  type: z.literal('window/reset-position'),
})

export const AppQuitIntentSchema = z.object({ type: z.literal('app/quit') })

/** S2 预研：renderer 把录到的 WAV 交给 main 上传本地代理测速（W2 由 voice/recorded 替代） */
export const SpikeS2AsrRequestIntentSchema = z.object({
  type: z.literal('spike/s2-asr-request'),
  audioBase64: z.string().min(1).max(S2_WAV_MAX_BASE64_CHARS),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(RECORDING_MAX_MS + 1000),
})

/** S2 预研：把最近一次录音另存到 .out/s2/ 供复测（仅开发态显式操作，正常流程不落盘） */
export const SpikeS2SaveWavIntentSchema = z.object({
  type: z.literal('spike/s2-save-wav'),
  audioBase64: z.string().min(1).max(S2_WAV_MAX_BASE64_CHARS),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(RECORDING_MAX_MS + 1000),
})

export const SpikeOpenMicSettingsIntentSchema = z.object({
  type: z.literal('spike/open-mic-settings'),
})

// ---------------------------------------------------------------------------
// 桌宠交互 intent（实现方案 §3.3）
// ---------------------------------------------------------------------------

export const PetClickIntentSchema = z.object({ type: z.literal('pet/click') })
export const PetDoubleClickIntentSchema = z.object({ type: z.literal('pet/double-click') })
export const PetLongPressStartIntentSchema = z.object({ type: z.literal('pet/longpress-start') })
export const PetLongPressCancelIntentSchema = z.object({ type: z.literal('pet/longpress-cancel') })
export const PetDragStartIntentSchema = z.object({ type: z.literal('pet/drag-start') })
export const PetDragEndIntentSchema = z.object({ type: z.literal('pet/drag-end') })
export const PetContextMenuIntentSchema = z.object({ type: z.literal('pet/context-menu') })
export const PetHoverIntentSchema = z.object({
  type: z.literal('pet/hover'),
  inside: z.boolean(),
})

/**
 * 结束倾听。
 * W1（未接录音）由 renderer 携带 durationMs 上报以区分误触（<RECORDING_MIN_MS）；
 * W2 起长按录音链路上报 voice/recorded，listening/finish 保留给菜单「竖起耳朵」的结束动作。
 */
export const ListeningFinishIntentSchema = z.object({
  type: z.literal('listening/finish'),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(RECORDING_MAX_MS + 1000)
    .optional(),
})

export const VoiceRecordedIntentSchema = z.object({
  type: z.literal('voice/recorded'),
  audio: z.instanceof(ArrayBuffer),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(RECORDING_MAX_MS + 1000),
  features: AcousticFeaturesSchema,
})
export const VoiceCancelIntentSchema = z.object({ type: z.literal('voice/cancel') })
export const VoiceTooShortIntentSchema = z.object({ type: z.literal('voice/too-short') })

export const TextSendIntentSchema = z.object({
  type: z.literal('text/send'),
  text: z
    .string()
    .refine((value) => value.trim().length > 0, { message: 'text must not be empty' })
    .transform((value) => value.trim().slice(0, CHAT_INPUT_MAX_CHARS)),
})
export const TextPanelCloseIntentSchema = z.object({ type: z.literal('text/panel-close') })

export const BubbleDismissIntentSchema = z.object({
  type: z.literal('bubble/dismiss'),
  id: z.string().min(1),
})
export const BubbleActionIntentSchema = z.object({
  type: z.literal('bubble/action'),
  id: z.string().min(1),
  action: z.string().min(1).max(40),
})

export const InviteAcceptIntentSchema = z.object({ type: z.literal('invite/accept') })
export const InviteDeclineIntentSchema = z.object({ type: z.literal('invite/decline') })
export const CorrectionNoIntentSchema = z.object({
  type: z.literal('correction/no'),
  emotion: EmotionSchema,
})

export const SignTappedIntentSchema = z.object({ type: z.literal('sign/tapped') })

export const SettingsUpdateIntentSchema = z.object({
  type: z.literal('settings/update'),
  patch: SettingsPatchSchema,
})

export const MemoryDeleteIntentSchema = z.object({
  type: z.literal('memory/delete'),
  id: z.string().min(1),
})
export const MemoryClearIntentSchema = z.object({ type: z.literal('memory/clear') })
export const MemoryConfirmClearIntentSchema = z.object({ type: z.literal('memory/confirm-clear') })

export const BreathingExitIntentSchema = z.object({
  type: z.literal('breathing/exit'),
  reason: z.enum(['done', 'manual', 'esc']),
})

export const BedtimeActionIntentSchema = z.object({
  type: z.literal('bedtime/action'),
  action: z.enum(['sleep', 'snooze', 'close']),
})

export const WatchExitIntentSchema = z.object({
  type: z.literal('watch/exit'),
  reason: z.enum(['manual', 'left', 'timeout']),
})

export const CrisisCloseIntentSchema = z.object({ type: z.literal('crisis/close') })

export const MENU_ITEMS = [
  'talk',
  'listen',
  'breathe',
  'watch',
  'quiet-1h',
  'settings',
  'hide',
  'quit',
] as const
export const MenuItemSchema = z.enum(MENU_ITEMS)
export type MenuItem = z.infer<typeof MenuItemSchema>

export const MenuActionIntentSchema = z.object({
  type: z.literal('menu/action'),
  item: MenuItemSchema,
})

export const ProactiveQuiet1hIntentSchema = z.object({ type: z.literal('proactive/quiet-1h') })
export const CompanionOpenIntentSchema = z.object({ type: z.literal('companion/open') })

export const OnboardingDataSchema = z.object({
  nickname: z.string().max(NICKNAME_MAX_CHARS).optional(),
  city: z.string().max(WEATHER_CITY_MAX_CHARS).optional(),
})
export type OnboardingData = z.infer<typeof OnboardingDataSchema>

export const OnboardingStepIntentSchema = z.object({
  type: z.literal('onboarding/step'),
  step: z.number().int().min(1).max(4),
  data: OnboardingDataSchema.optional(),
})

export const DemoActionIntentSchema = z.object({
  type: z.literal('demo/action'),
  action: z.enum([
    'simulate-late-night',
    'simulate-followup',
    'trigger-bedtime',
    'toggle-day-night',
  ]),
})

export const UiIntentSchema = z.discriminatedUnion('type', [
  // 窗口 / 宿主
  WindowSetIgnoreMouseIntentSchema,
  WindowResetPositionIntentSchema,
  AppQuitIntentSchema,
  SpikeS2AsrRequestIntentSchema,
  SpikeS2SaveWavIntentSchema,
  SpikeOpenMicSettingsIntentSchema,
  // 桌宠交互
  PetClickIntentSchema,
  PetDoubleClickIntentSchema,
  PetLongPressStartIntentSchema,
  PetLongPressCancelIntentSchema,
  PetDragStartIntentSchema,
  PetDragEndIntentSchema,
  PetContextMenuIntentSchema,
  PetHoverIntentSchema,
  // 倾听 / 对话
  ListeningFinishIntentSchema,
  VoiceRecordedIntentSchema,
  VoiceCancelIntentSchema,
  VoiceTooShortIntentSchema,
  TextSendIntentSchema,
  TextPanelCloseIntentSchema,
  // 气泡 / 邀请 / 纠错 / 举牌
  BubbleDismissIntentSchema,
  BubbleActionIntentSchema,
  InviteAcceptIntentSchema,
  InviteDeclineIntentSchema,
  CorrectionNoIntentSchema,
  SignTappedIntentSchema,
  // 设置 / 记忆
  SettingsUpdateIntentSchema,
  MemoryDeleteIntentSchema,
  MemoryClearIntentSchema,
  MemoryConfirmClearIntentSchema,
  // 浮层 / 流程
  BreathingExitIntentSchema,
  BedtimeActionIntentSchema,
  WatchExitIntentSchema,
  CrisisCloseIntentSchema,
  MenuActionIntentSchema,
  ProactiveQuiet1hIntentSchema,
  CompanionOpenIntentSchema,
  OnboardingStepIntentSchema,
  DemoActionIntentSchema,
])
export type UiIntent = z.infer<typeof UiIntentSchema>
export type UiIntentType = UiIntent['type']

/** 仅主进程 / 宿主产生、直接送入 CoreRuntime 的内部事件（不经 renderer IPC） */
export const HostEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('app/resume') }),
  z.object({ type: z.literal('app/unlock') }),
  z.object({ type: z.literal('user/active') }),
])
export type HostEvent = z.infer<typeof HostEventSchema>

export const DragEndedReasonSchema = z.enum(['pointer-up', 'idle-timeout', 'blur'])
export type DragEndedReason = z.infer<typeof DragEndedReasonSchema>

const DragEndedEffectSchema = z.object({
  type: z.literal('window/drag-ended'),
  reason: DragEndedReasonSchema,
})

/** S2 上传测速结果（不包含原始音频；text 仅供渲染层展示，日志不记录） */
export const SpikeS2AsrResultEffectSchema = z.object({
  type: z.literal('spike/s2-asr-result'),
  ok: z.boolean(),
  attempts: z.number().int().min(0).max(2),
  totalMs: z.number().nonnegative(),
  upstreamMs: z.number().nonnegative().nullable(),
  text: z.string().nullable(),
  errorCode: z.enum(['timeout', 'network', 'http', 'invalid']).nullable(),
  httpStatus: z.number().int().nullable(),
  requestId: z.string().nullable(),
})

export const SpikeS2SavedEffectSchema = z.object({
  type: z.literal('spike/s2-saved'),
  ok: z.boolean(),
  path: z.string().nullable(),
  error: z.enum(['write-failed']).nullable(),
})

/** main → renderer 的全部副作用（CoreEffect + 桌面窗口 / 预研专用 effect） */
export const DesktopEffectSchema = z.union([
  CoreEffectSchema,
  DragEndedEffectSchema,
  SpikeS2AsrResultEffectSchema,
  SpikeS2SavedEffectSchema,
])
export type DesktopEffect = z.infer<typeof DesktopEffectSchema>

/** 主进程持久化的窗口位置（S1 预研遗留结构；W1 正式窗口位置见 storage.ts 的 WindowStateSchema） */
export const SavedWindowStateSchema = z.object({
  displayId: z.number(),
  x: z.number(),
  y: z.number(),
})

export type SavedWindowState = z.infer<typeof SavedWindowStateSchema>

export type { ActionCode } from './chat'
