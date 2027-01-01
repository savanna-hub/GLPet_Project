import type { TelemetryEvent, TelemetryEventName, TelemetryPropValue } from '@gulu/shared'
import type { ClockPort, StoragePort } from '../ports'

/**
 * 本地埋点（PRD §8.2 / 实现方案 §3.10）：事件名与属性白名单严格按 PRD；
 * 只写事件名、耗时、成功失败、降级原因、匿名计数——禁止写入语音原文 / 转写文本 / 窗口标题 / 模型输出。
 * 写入失败静默（不影响主流程），按顺序串行追加到 events/events-YYYY-MM.jsonl。
 */
export interface TelemetryTracker {
  track(event: TelemetryEventName, props?: Record<string, TelemetryPropValue>): void
  flush(): Promise<void>
}

export function createTelemetryTracker(storage: StoragePort, clock: ClockPort): TelemetryTracker {
  let chain: Promise<void> = Promise.resolve()
  return {
    track(event, props = {}) {
      const record: TelemetryEvent = { event, ts: clock.now(), props }
      chain = chain
        .then(() => storage.appendEvent(record))
        .catch(() => {
          // 埋点失败不影响主流程
        })
    },
    flush() {
      return chain
    },
  }
}
