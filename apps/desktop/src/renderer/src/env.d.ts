/// <reference types="vite/client" />
import type { GuluBridge } from '@gulu/shared'

declare global {
  interface Window {
    /** preload 经 contextBridge.exposeInMainWorld('gulu', api) 注入 */
    gulu: GuluBridge
  }
}

export {}
