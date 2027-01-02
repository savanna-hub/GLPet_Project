/**
 * 服务端结构化一行日志（实现方案 §3.11 / §8.6）：
 * 只允许 requestId、路由、耗时、上游状态、降级原因、匿名计数等白名单字段；
 * 禁止记录用户输入、转写文本、模型输出、窗口标题、IP（限流计数除外）。
 */
export type LogLevel = 'info' | 'warn' | 'error'
export type LogValue = string | number | boolean | null | undefined

const ORDER: Record<LogLevel, number> = { info: 0, warn: 1, error: 2 }

export interface Logger {
  info(event: string, fields?: Record<string, LogValue>): void
  warn(event: string, fields?: Record<string, LogValue>): void
  error(event: string, fields?: Record<string, LogValue>): void
}

function formatFields(fields: Record<string, LogValue> | undefined): string {
  if (!fields) return ''
  const parts: string[] = []
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue
    parts.push(`${key}=${value === null ? '-' : String(value)}`)
  }
  return parts.length > 0 ? ` ${parts.join(' ')}` : ''
}

export function createLogger(level: LogLevel = 'info', sink?: (line: string) => void): Logger {
  const write = (entryLevel: LogLevel, event: string, fields?: Record<string, LogValue>): void => {
    if (ORDER[entryLevel] < ORDER[level]) return
    const line = `[gulu-server] ${entryLevel} ${event}${formatFields(fields)}`
    if (sink) sink(line)
    else if (entryLevel === 'error') console.error(line)
    else if (entryLevel === 'warn') console.warn(line)
    else console.info(line)
  }
  return {
    info: (event, fields) => write('info', event, fields),
    warn: (event, fields) => write('warn', event, fields),
    error: (event, fields) => write('error', event, fields),
  }
}
