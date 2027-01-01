import type { ClockPort, Disposable } from '@gulu/core'

/** ClockPort 的系统实现（主进程）：时间与定时器能力的唯一来源 */
export function createSystemClock(): ClockPort {
  return {
    now: () => Date.now(),
    setTimeout(fn: () => void, ms: number): Disposable {
      const timer = setTimeout(fn, ms)
      return {
        dispose: () => clearTimeout(timer),
      }
    },
  }
}
