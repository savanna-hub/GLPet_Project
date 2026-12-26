import { z } from 'zod'
import { ASR_MAX_AUDIO_BYTES, RECORDING_MAX_MS } from '../constants'

/**
 * S1 / S2 技术预研阶段的最小 IPC 契约（名称与实现方案 §3.3 的 UiIntent / CoreEffect 对齐）。
 * CoreRuntime 落地后扩展为完整的 UiIntent 联合类型。
 */

/** 16k 单声道 16bit WAV 最长为 RECORDING_MAX_MS 的 base64 上限（2MB 音频内） */
const S2_WAV_MAX_BASE64_CHARS = Math.ceil(ASR_MAX_AUDIO_BYTES / 3) * 4

export const WindowSetIgnoreMouseIntentSchema = z.object({
  type: z.literal('window/set-ignore-mouse'),
  ignore: z.boolean(),
})

export const WindowResetPositionIntentSchema = z.object({
  type: z.literal('window/reset-position'),
})

export const PetClickIntentSchema = z.object({ type: z.literal('pet/click') })
export const PetDoubleClickIntentSchema = z.object({ type: z.literal('pet/double-click') })
export const PetLongPressStartIntentSchema = z.object({ type: z.literal('pet/longpress-start') })
export const PetDragStartIntentSchema = z.object({ type: z.literal('pet/drag-start') })
export const PetDragEndIntentSchema = z.object({ type: z.literal('pet/drag-end') })
export const PetContextMenuIntentSchema = z.object({ type: z.literal('pet/context-menu') })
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

export const UiIntentSchema = z.discriminatedUnion('type', [
  WindowSetIgnoreMouseIntentSchema,
  WindowResetPositionIntentSchema,
  PetClickIntentSchema,
  PetDoubleClickIntentSchema,
  PetLongPressStartIntentSchema,
  PetDragStartIntentSchema,
  PetDragEndIntentSchema,
  PetContextMenuIntentSchema,
  AppQuitIntentSchema,
  SpikeS2AsrRequestIntentSchema,
  SpikeS2SaveWavIntentSchema,
  SpikeOpenMicSettingsIntentSchema,
])

export type UiIntent = z.infer<typeof UiIntentSchema>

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

export const DesktopEffectSchema = z.discriminatedUnion('type', [
  DragEndedEffectSchema,
  SpikeS2AsrResultEffectSchema,
  SpikeS2SavedEffectSchema,
])

export type DesktopEffect = z.infer<typeof DesktopEffectSchema>

/** 主进程持久化的窗口位置（实现方案 §3.2：坐标用 DIP，存 { displayId, x, y }） */
export const SavedWindowStateSchema = z.object({
  displayId: z.number(),
  x: z.number(),
  y: z.number(),
})

export type SavedWindowState = z.infer<typeof SavedWindowStateSchema>
