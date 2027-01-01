import type { UiBridge } from '@gulu/ui'
import { CoreSnapshotSchema, DesktopEffectSchema, IPC_CHANNELS } from '@gulu/shared'

/**
 * 桌面端 UiBridge 实现：把 packages/ui 的抽象桥接到 preload 暴露的 window.gulu（IPC）。
 * - send(intent) → gulu:intent（main 侧 Zod 校验后交给 CoreRuntime）
 * - onEffect → gulu:effect（main 下发的 CoreEffect / 窗口 effect，渲染前经 Zod 校验）
 * - onSnapshot → gulu:sync（全量快照；每次带递增 rev，UI 丢弃旧版本）
 */
export function createElectronUiBridge(): UiBridge {
  return {
    send(intent) {
      void window.gulu.invoke(IPC_CHANNELS.intent, intent).catch(() => undefined)
    },
    onEffect(listener) {
      const handler = (payload: unknown): void => {
        const parsed = DesktopEffectSchema.safeParse(payload)
        if (parsed.success) listener(parsed.data)
      }
      window.gulu.on(IPC_CHANNELS.effect, handler)
      return () => window.gulu.off(IPC_CHANNELS.effect, handler)
    },
    onSnapshot(listener) {
      const handler = (payload: unknown): void => {
        const parsed = CoreSnapshotSchema.safeParse(payload)
        if (parsed.success) listener(parsed.data)
      }
      window.gulu.on(IPC_CHANNELS.sync, handler)
      return () => window.gulu.off(IPC_CHANNELS.sync, handler)
    },
  }
}
