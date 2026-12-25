/**
 * 跨端通信契约（实现方案 §3.2 / §3.3）。
 * 通道命名：gulu:intent（renderer → main，invoke）、gulu:effect（main → renderer，send）、
 * gulu:sync（main → renderer，全量快照）。
 */

export const IPC_CHANNELS = {
  intent: 'gulu:intent',
  effect: 'gulu:effect',
  sync: 'gulu:sync',
} as const

export type InvokeChannel = (typeof IPC_CHANNELS)['intent']
export type EventChannel = (typeof IPC_CHANNELS)['effect'] | (typeof IPC_CHANNELS)['sync']

/** preload 通道白名单（实现方案 §3.2 / §3.11） */
export const INVOKE_CHANNELS: readonly InvokeChannel[] = [IPC_CHANNELS.intent]
export const EVENT_CHANNELS: readonly EventChannel[] = [IPC_CHANNELS.effect, IPC_CHANNELS.sync]

/**
 * preload 经 contextBridge.exposeInMainWorld('gulu', api) 暴露的极窄 API：
 * 只有 invoke / on / off，不暴露 ipcRenderer 原对象、不暴露 Node。
 */
export interface GuluBridge {
  invoke(channel: InvokeChannel, payload: unknown): Promise<unknown>
  on(channel: EventChannel, listener: (payload: unknown) => void): void
  off(channel: EventChannel, listener: (payload: unknown) => void): void
}
