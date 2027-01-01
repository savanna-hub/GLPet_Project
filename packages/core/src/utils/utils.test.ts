import { describe, expect, it } from 'vitest'
import { countChars, truncateChars } from './charCount'
import { computeContentVersion } from './contentVersion'
import { chance, createSeededRandom, pickOne, randomInt, weightedPick } from './random'
import { sha256Hex } from './sha256'
import {
  calendarDaysBetween,
  daysSinceFirstMet,
  formatHHmm,
  isWithinClockRange,
  localDateKey,
  nightKeyFor,
  parseHHmm,
  timeOfDaySegmentForHour,
  weekdayZh,
} from './time'

describe('charCount（Intl.Segmenter 字素计数）', () => {
  it('中文字符与标点各算 1 个字素', () => {
    expect(countChars('咕噜…')).toBe(3)
    expect(countChars('嗯，我听见了。')).toBe(7)
    expect(countChars('嗯？没听清。')).toBe(6)
  })

  it('emoji 与组合字素按字素计 1', () => {
    expect(countChars('😀')).toBe(1)
    expect(countChars('👨‍👩‍👧')).toBe(1)
    expect(countChars('a😀中')).toBe(3)
  })

  it('truncateChars 截断到不超过上限', () => {
    expect(truncateChars('咕噜咕噜…', 3)).toBe('咕噜咕')
    expect(truncateChars('abc', 10)).toBe('abc')
    expect(truncateChars('abc', 0)).toBe('')
  })
})

describe('sha256Hex / CONTENT_VERSION', () => {
  it('标准测试向量', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
    expect(sha256Hex('The quick brown fox jumps over the lazy dog')).toBe(
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
    )
  })

  it('UTF-8 多字节与跨块输入', () => {
    expect(sha256Hex('中文')).toHaveLength(64)
    expect(sha256Hex('中文')).toBe(sha256Hex('中文'))
    expect(sha256Hex('中文')).not.toBe(sha256Hex('中'))
    expect(sha256Hex('a'.repeat(1000))).toHaveLength(64)
    expect(sha256Hex('a'.repeat(64))).not.toBe(sha256Hex('a'.repeat(65)))
  })

  it('CONTENT_VERSION = sha256(version + items) 前 8 位', () => {
    const base = { version: '1.0.0', items: [{ id: 'a', text: '咕噜咕噜…' }] }
    const v1 = computeContentVersion(base)
    expect(v1).toMatch(/^[0-9a-f]{8}$/)
    expect(computeContentVersion(base)).toBe(v1)
    expect(computeContentVersion({ ...base, version: '1.0.1' })).not.toBe(v1)
    expect(
      computeContentVersion({ ...base, items: [{ id: 'a', text: '嗯…再摸一下。' }] }),
    ).not.toBe(v1)
  })
})

describe('time 工具', () => {
  const at = (y: number, m: number, d: number, h: number, min = 0): number =>
    new Date(y, m - 1, d, h, min, 0, 0).getTime()

  it('localDateKey 与 nightKey 跨午夜 < 2 点归前一日', () => {
    expect(localDateKey(at(2027, 1, 2, 23, 30))).toBe('2027-01-02')
    expect(nightKeyFor(at(2027, 1, 2, 23, 30))).toBe('2027-01-02')
    expect(nightKeyFor(at(2027, 1, 3, 0, 30))).toBe('2027-01-02')
    expect(nightKeyFor(at(2027, 1, 3, 1, 59))).toBe('2027-01-02')
    expect(nightKeyFor(at(2027, 1, 3, 2, 0))).toBe('2027-01-03')
    expect(nightKeyFor(at(2027, 1, 1, 0, 10))).toBe('2026-12-31')
  })

  it('HH:mm 格式化与解析', () => {
    expect(formatHHmm(at(2027, 1, 2, 9, 5))).toBe('09:05')
    expect(parseHHmm('23:30')).toEqual({ hours: 23, minutes: 30 })
    expect(parseHHmm('24:00')).toBeNull()
    expect(parseHHmm('9:5')).toBeNull()
  })

  it('isWithinClockRange 支持跨午夜（勿扰 23:30–08:00）', () => {
    expect(isWithinClockRange(at(2027, 1, 2, 23, 29), '23:30', '08:00')).toBe(false)
    expect(isWithinClockRange(at(2027, 1, 2, 23, 30), '23:30', '08:00')).toBe(true)
    expect(isWithinClockRange(at(2027, 1, 3, 0, 0), '23:30', '08:00')).toBe(true)
    expect(isWithinClockRange(at(2027, 1, 3, 7, 59), '23:30', '08:00')).toBe(true)
    expect(isWithinClockRange(at(2027, 1, 3, 8, 0), '23:30', '08:00')).toBe(false)
    expect(isWithinClockRange(at(2027, 1, 2, 12, 0), '10:00', '21:00')).toBe(true)
    expect(isWithinClockRange(at(2027, 1, 2, 21, 0), '10:00', '21:00')).toBe(false)
  })

  it('weekdayZh / 时段 / 认识天数', () => {
    expect(weekdayZh(at(2027, 1, 1, 12))).toBe('周五')
    expect(timeOfDaySegmentForHour(5)).toBe('early-morning')
    expect(timeOfDaySegmentForHour(10)).toBe('early-morning')
    expect(timeOfDaySegmentForHour(11)).toBe('noon')
    expect(timeOfDaySegmentForHour(14)).toBe('afternoon')
    expect(timeOfDaySegmentForHour(18)).toBe('evening')
    expect(timeOfDaySegmentForHour(23)).toBe('late-night')
    expect(timeOfDaySegmentForHour(2)).toBe('late-night')
    expect(calendarDaysBetween(at(2027, 1, 1, 23), at(2027, 1, 2, 1))).toBe(1)
    expect(daysSinceFirstMet(at(2027, 1, 1, 10), at(2027, 1, 1, 22))).toBe(1)
    expect(daysSinceFirstMet(at(2027, 1, 1, 10), at(2027, 1, 3, 1))).toBe(3)
  })
})

describe('random 工具（RandomPort 可种子化）', () => {
  it('种子随机可复现', () => {
    const a = createSeededRandom(42)
    const b = createSeededRandom(42)
    const seqA = Array.from({ length: 5 }, () => a.next())
    const seqB = Array.from({ length: 5 }, () => b.next())
    expect(seqA).toEqual(seqB)
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
    expect(createSeededRandom(43).next()).not.toBe(seqA[0])
  })

  it('randomInt / chance / pickOne / weightedPick', () => {
    const zero = { next: () => 0 }
    const almostOne = { next: () => 0.999999 }
    expect(randomInt(zero, 3, 10)).toBe(3)
    expect(randomInt(almostOne, 3, 10)).toBe(10)
    expect(chance(zero, 0)).toBe(false)
    expect(chance(zero, 1)).toBe(true)
    expect(chance(zero, 0.3)).toBe(true)
    expect(chance(almostOne, 0.3)).toBe(false)
    expect(pickOne(zero, ['a', 'b'])).toBe('a')
    expect(pickOne(zero, [])).toBeUndefined()
    const items = [
      { id: 'a', w: 0 },
      { id: 'b', w: 1 },
      { id: 'c', w: 2 },
    ]
    expect(weightedPick(zero, items, (i) => i.w)?.id).toBe('b')
    expect(weightedPick(almostOne, items, (i) => i.w)?.id).toBe('c')
    expect(weightedPick(zero, [], () => 1)).toBeUndefined()
  })
})
