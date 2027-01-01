import { createContext, useContext } from 'react'
import type { CoreSnapshot, DesktopEffect, UiIntent } from '@gulu/shared'

/**
 * UI 侧 Bridge（实现方案 §3.1 / §3.3）：
 * packages/ui 不 import 平台实现，平台能力（发送 intent、订阅快照/副作用）经 React Context 注入。
 * - 桌面端：electron-bridge（window.gulu → IPC）；
 * - Web 演示（F13）：LocalBridge（进程内 CoreRuntime）。
 */
export interface UiBridge {
  /** 发送 UiIntent（窗口级 intent 由宿主处理，其余进 CoreRuntime） */
  send(intent: UiIntent): void
  /** 订阅 main / 宿主下发的副作用（gulu:effect） */
  onEffect(listener: (effect: DesktopEffect) => void): () => void
  /** 订阅全量快照（gulu:sync）；UI 丢弃 rev 更旧的快照 */
  onSnapshot(listener: (snapshot: CoreSnapshot) => void): () => void
}

const UiBridgeContext = createContext<UiBridge | null>(null)

export const UiBridgeProvider = UiBridgeContext.Provider

export function useUiBridge(): UiBridge {
  const bridge = useContext(UiBridgeContext)
  if (!bridge) throw new Error('UiBridgeProvider is missing')
  return bridge
}
