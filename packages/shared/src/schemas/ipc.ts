import { z } from 'zod'

/**
 * S1 技术预研阶段的最小 IPC 契约（名称与实现方案 §3.3 的 UiIntent / CoreEffect 对齐）。
 * CoreRuntime 落地后扩展为完整的 UiIntent 联合类型。
 */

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
])

export type UiIntent = z.infer<typeof UiIntentSchema>

export const DragEndedReasonSchema = z.enum(['pointer-up', 'idle-timeout', 'blur'])
export type DragEndedReason = z.infer<typeof DragEndedReasonSchema>

export const DesktopEffectSchema = z.object({
  type: z.literal('window/drag-ended'),
  reason: DragEndedReasonSchema,
})

export type DesktopEffect = z.infer<typeof DesktopEffectSchema>

/** 主进程持久化的窗口位置（实现方案 §3.2：坐标用 DIP，存 { displayId, x, y }） */
export const SavedWindowStateSchema = z.object({
  displayId: z.number(),
  x: z.number(),
  y: z.number(),
})

export type SavedWindowState = z.infer<typeof SavedWindowStateSchema>
