import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { EVENT_CHANNELS, INVOKE_CHANNELS } from '@gulu/shared'
import type { EventChannel, GuluBridge, InvokeChannel } from '@gulu/shared'

type Listener = (payload: unknown) => void

const invokeAllowed = new Set<string>(INVOKE_CHANNELS)
const eventAllowed = new Set<string>(EVENT_CHANNELS)
const handlerMap = new Map<
  string,
  Map<Listener, (event: IpcRendererEvent, payload: unknown) => void>
>()

const bridge: GuluBridge = {
  invoke(channel: InvokeChannel, payload: unknown): Promise<unknown> {
    if (!invokeAllowed.has(channel)) {
      return Promise.reject(new Error(`channel not allowed: ${String(channel)}`))
    }
    return ipcRenderer.invoke(channel, payload) as Promise<unknown>
  },
  on(channel: EventChannel, listener: Listener): void {
    if (!eventAllowed.has(channel)) return
    let perChannel = handlerMap.get(channel)
    if (!perChannel) {
      perChannel = new Map()
      handlerMap.set(channel, perChannel)
    }
    const handler = (_event: IpcRendererEvent, payload: unknown): void => {
      listener(payload)
    }
    perChannel.set(listener, handler)
    ipcRenderer.on(channel, handler)
  },
  off(channel: EventChannel, listener: Listener): void {
    if (!eventAllowed.has(channel)) return
    const perChannel = handlerMap.get(channel)
    const handler = perChannel?.get(listener)
    if (!handler || !perChannel) return
    ipcRenderer.removeListener(channel, handler)
    perChannel.delete(listener)
  },
}

// 只暴露 invoke / on / off，不暴露 ipcRenderer 原对象、不暴露 Node（实现方案 §3.2）
contextBridge.exposeInMainWorld('gulu', bridge)
