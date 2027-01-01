/**
 * UI 侧装饰性随机（眨眼间隔 / 待机小动作间隔与权重 / 视线）。
 * 核心逻辑与可测试随机一律走 packages/core 的 RandomPort（实现方案 §3.13）；
 * 这里是 UI 视图层唯一接触 Math.random 的地方。
 */
export function nextUnitRandom(): number {
  return Math.random()
}

export function randomBetween(min: number, max: number): number {
  return min + nextUnitRandom() * (max - min)
}

export function randomInt(min: number, max: number): number {
  if (max <= min) return Math.floor(min)
  return Math.floor(nextUnitRandom() * (max - min + 1)) + min
}

export function chance(probability: number): boolean {
  return nextUnitRandom() < probability
}

export function pickOne<T>(items: readonly T[]): T | undefined {
  if (items.length === 0) return undefined
  return items[Math.min(items.length - 1, Math.floor(nextUnitRandom() * items.length))]
}

export function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number): T | undefined {
  if (items.length === 0) return undefined
  const weights = items.map((item) => Math.max(0, weightOf(item)))
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (total <= 0) return items[0]
  let roll = nextUnitRandom() * total
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i] ?? 0
    if (roll < 0) return items[i]
  }
  return items[items.length - 1]
}
