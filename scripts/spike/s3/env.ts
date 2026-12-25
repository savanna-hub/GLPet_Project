import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** 读取 apps/server/.env（如存在）并与 process.env 合并；process.env 优先。 */
export function loadEnv(): Record<string, string> {
  const envPath = resolve(process.cwd(), 'apps/server/.env')
  const fileEnv: Record<string, string> = {}
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq <= 0) continue
      const key = trimmed.slice(0, eq).trim()
      let value = trimmed.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      fileEnv[key] = value
    }
  }
  const merged: Record<string, string> = { ...fileEnv }
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string' && value.length > 0) merged[key] = value
  }
  return merged
}

export function parseArgs(argv: string[]): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {}
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue
    const body = raw.slice(2)
    const eq = body.indexOf('=')
    if (eq === -1) args[body] = true
    else args[body.slice(0, eq)] = body.slice(eq + 1)
  }
  return args
}

export function argString(
  args: Record<string, string | boolean>,
  key: string,
  fallback = '',
): string {
  const value = args[key]
  return typeof value === 'string' ? value : fallback
}

export function argNumber(
  args: Record<string, string | boolean>,
  key: string,
  fallback: number,
): number {
  const value = args[key]
  const parsed = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : fallback
}

export function splitList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms)
  })
}

export interface LatencyStats {
  min: number
  avg: number
  p50: number
  p95: number
  max: number
}

export function summarizeLatency(values: number[]): LatencyStats {
  if (values.length === 0) return { min: 0, avg: 0, p50: 0, p95: 0, max: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const at = (p: number): number =>
    sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] ?? 0
  const sum = sorted.reduce((acc, value) => acc + value, 0)
  return {
    min: sorted[0] ?? 0,
    avg: sum / sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted[sorted.length - 1] ?? 0,
  }
}

export function round(value: number, digits = 1): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
