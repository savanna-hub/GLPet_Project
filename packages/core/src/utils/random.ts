import type { RandomPort } from '../ports'

/**
 * 随机工具（实现方案 §3.13）：Math.random 一律经 RandomPort 包装，测试可种子化。
 */

/** 运行时默认实现（唯一允许调用 Math.random 的地方） */
export function createMathRandom(): RandomPort {
  return {
    next: () => Math.random(),
  }
}

/** 可复现的种子随机（mulberry32）：测试 / 演示用 */
export function createSeededRandom(seed: number): RandomPort {
  let state = seed >>> 0
  return {
    next: () => {
      state = (state + 0x6d2b79f5) >>> 0
      let t = state
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
  }
}

/** [min, max] 闭区间整数 */
export function randomInt(port: RandomPort, min: number, max: number): number {
  if (max <= min) return Math.floor(min)
  return Math.floor(port.next() * (max - min + 1)) + min
}

/** [min, max) 浮点 */
export function randomBetween(port: RandomPort, min: number, max: number): number {
  return min + port.next() * (max - min)
}

export function chance(port: RandomPort, probability: number): boolean {
  if (probability <= 0) return false
  if (probability >= 1) return true
  return port.next() < probability
}

export function pickOne<T>(port: RandomPort, items: readonly T[]): T | undefined {
  if (items.length === 0) return undefined
  const index = Math.min(items.length - 1, Math.floor(port.next() * items.length))
  return items[index]
}

/** 加权随机（权重必须为正；空数组返回 undefined） */
export function weightedPick<T>(
  port: RandomPort,
  items: readonly T[],
  weightOf: (item: T) => number,
): T | undefined {
  if (items.length === 0) return undefined
  const weights = items.map((item) => Math.max(0, weightOf(item)))
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (total <= 0) return items[0]
  let roll = port.next() * total
  for (let i = 0; i < items.length; i += 1) {
    const weight = weights[i] ?? 0
    roll -= weight
    if (roll < 0) return items[i]
  }
  return items[items.length - 1]
}
