import { app } from 'electron'
import { createCoreRuntime, type CoreRuntime } from '@gulu/core'
import { createSystemClock } from '../adapters/system-clock'
import { FileStorage } from '../adapters/file-storage'

export interface GuluRuntimeBundle {
  runtime: CoreRuntime
  storage: FileStorage
}

/**
 * 组装主进程 CoreRuntime（实现方案 §5 runtime/bootstrap.ts）：
 * 注入 FileStorage / ClockPort（/ RandomPort 默认 Math.random 包装）→ 创建 CoreRuntime → start()。
 * 数据目录已在 index.ts 的 ready 之前固定为 %APPDATA%\gulu（可用 GULU_USER_DATA 覆盖）。
 */
export async function bootstrapRuntime(): Promise<GuluRuntimeBundle> {
  const storage = new FileStorage(app.getPath('userData'))
  const runtime = createCoreRuntime({
    storage,
    clock: createSystemClock(),
  })
  await runtime.start()
  return { runtime, storage }
}
