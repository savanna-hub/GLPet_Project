/**
 * 时间工具（纯函数；所有「本地」均指运行环境的本地时区）。
 * 约定：跨午夜「每晚」键 nightKey = localHour < 2 ? 前一日 : 当日（实现方案 §3.5）。
 */

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 本地自然日 YYYY-MM-DD */
export function localDateKey(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** 本地自然月 YYYY-MM */
export function localMonthKey(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

/** 前一日（本地自然日） */
export function previousDateKey(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12, 0, 0)
  return localDateKey(prev)
}

/** 跨午夜的「每晚」键：localHour < 2 → 前一日（实现方案 §3.5） */
export function nightKeyFor(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input
  if (date.getHours() < 2) return previousDateKey(date)
  return localDateKey(date)
}

/** HH:mm 本地时间 */
export function formatHHmm(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export interface ParsedClock {
  hours: number
  minutes: number
}

export function parseHHmm(value: string): ParsedClock | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) return null
  return { hours: Number(match[1]), minutes: Number(match[2]) }
}

export function minutesOfDay(input: Date | number): number {
  const date = typeof input === 'number' ? new Date(input) : input
  return date.getHours() * 60 + date.getMinutes()
}

/**
 * 是否在 [start, end) 时段内；支持跨午夜（如 23:30–08:00）。
 * 相等时：start === end 视为全天。
 */
export function isWithinClockRange(input: Date | number, start: string, end: string): boolean {
  const s = parseHHmm(start)
  const e = parseHHmm(end)
  if (!s || !e) return false
  const startMin = s.hours * 60 + s.minutes
  const endMin = e.hours * 60 + e.minutes
  if (startMin === endMin) return true
  const now = minutesOfDay(input)
  if (startMin < endMin) return now >= startMin && now < endMin
  return now >= startMin || now < endMin
}

const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

export function weekdayZh(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input
  return WEEKDAYS_ZH[date.getDay()] ?? '周日'
}

export type TimeOfDaySegment = 'early-morning' | 'noon' | 'afternoon' | 'evening' | 'late-night'

/** 时段划分（PRD §3.12：05–11 早 / 11–14 中 / 14–18 下 / 18–23 晚 / 23–05 深夜） */
export function timeOfDaySegmentForHour(hour: number): TimeOfDaySegment {
  if (hour >= 5 && hour < 11) return 'early-morning'
  if (hour >= 11 && hour < 14) return 'noon'
  if (hour >= 14 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'late-night'
}

/** 两个时间点相差的本地自然日天数（date 晚于 base 为正；按日历日计算） */
export function calendarDaysBetween(base: Date | number, later: Date | number): number {
  const a = typeof base === 'number' ? new Date(base) : base
  const b = typeof later === 'number' ? new Date(later) : later
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((utcB - utcA) / 86400000)
}

/** 「认识 X 天」：首次见面当天算第 1 天 */
export function daysSinceFirstMet(firstMetAt: number, now: number): number {
  return calendarDaysBetween(firstMetAt, now) + 1
}
