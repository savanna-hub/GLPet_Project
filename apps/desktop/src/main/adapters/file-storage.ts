import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { StoragePort } from '@gulu/core'
import {
  ATOMIC_WRITE_RETRIES,
  ATOMIC_WRITE_RETRY_DELAY_MS,
  eventsFileNameFor,
  type TelemetryEvent,
} from '@gulu/shared'

/**
 * 本地文件存储（实现方案 §3.10；W1 先落基础能力，W2 补齐全部 store 的迁移与事件轮转）：
 * - 目录：<userData>/data/<name>.json、<userData>/events/events-YYYY-MM.jsonl；
 * - 原子写：写 .tmp → fsync → 备份 .bak → rename；Windows EPERM/EBUSY 重试 3 次 × 50ms；
 * - per-file Promise 队列串行，防止并发覆盖；
 * - 读取失败依次回退 .bak → 另存 .corrupt-<ts> 并返回 null（由上层用默认值重建），不崩溃。
 */
export class FileStorage implements StoragePort {
  private readonly dataDir: string
  private readonly eventsDir: string
  private readonly writeQueues = new Map<string, Promise<void>>()
  private eventQueue: Promise<void> = Promise.resolve()

  constructor(rootDir: string) {
    this.dataDir = join(rootDir, 'data')
    this.eventsDir = join(rootDir, 'events')
  }

  private fileFor(name: string): string {
    return join(this.dataDir, `${name}.json`)
  }

  private async tryParse<T>(
    file: string,
  ): Promise<{ ok: true; value: T } | { ok: false; missing: boolean }> {
    try {
      const text = await fs.readFile(file, 'utf8')
      return { ok: true, value: JSON.parse(text) as T }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      return { ok: false, missing: code === 'ENOENT' }
    }
  }

  async read<T = unknown>(name: string): Promise<T | null> {
    const file = this.fileFor(name)
    const primary = await this.tryParse<T>(file)
    if (primary.ok) return primary.value
    if (primary.missing) return null

    // 主文件损坏：回退 .bak，成功后恢复主文件
    const backup = await this.tryParse<T>(`${file}.bak`)
    if (backup.ok) {
      try {
        await fs.copyFile(`${file}.bak`, file)
      } catch {
        // 恢复失败不影响本次读取
      }
      console.warn(`[gulu][storage] ${name}.json corrupted, restored from .bak`)
      return backup.value
    }

    // 仍失败：另存损坏副本，交给上层用默认值重建
    try {
      await fs.rename(file, `${file}.corrupt-${Date.now()}`)
    } catch {
      // 忽略
    }
    console.warn(`[gulu][storage] ${name}.json corrupted, moved aside and reset`)
    return null
  }

  private async writeAtomic(name: string, data: unknown): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true })
    const file = this.fileFor(name)
    const tmp = `${file}.tmp`
    const text = JSON.stringify(data, null, 2)
    const handle = await fs.open(tmp, 'w')
    try {
      await handle.writeFile(text, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (existsSync(file)) {
      try {
        await fs.copyFile(file, `${file}.bak`)
      } catch {
        // 备份失败继续写主文件
      }
    }
    for (let attempt = 0; attempt <= ATOMIC_WRITE_RETRIES; attempt += 1) {
      try {
        await fs.rename(tmp, file)
        return
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if ((code === 'EPERM' || code === 'EBUSY') && attempt < ATOMIC_WRITE_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, ATOMIC_WRITE_RETRY_DELAY_MS))
          continue
        }
        console.warn(`[gulu][storage] write ${name}.json failed (${code ?? 'unknown'})`)
        return
      }
    }
  }

  async write<T = unknown>(name: string, data: T): Promise<void> {
    const previous = this.writeQueues.get(name) ?? Promise.resolve()
    const next = previous.then(() => this.writeAtomic(name, data)).catch(() => undefined)
    this.writeQueues.set(name, next)
    await next
  }

  async appendEvent(event: TelemetryEvent): Promise<void> {
    const line = `${JSON.stringify({ event: event.event, ts: event.ts, props: event.props })}\n`
    const file = join(this.eventsDir, eventsFileNameFor(event.ts))
    this.eventQueue = this.eventQueue
      .then(async () => {
        await fs.mkdir(this.eventsDir, { recursive: true })
        await fs.appendFile(file, line, 'utf8')
      })
      .catch(() => undefined)
    await this.eventQueue
  }

  /** 等待所有待写入队列落盘（退出前可选调用） */
  async flush(): Promise<void> {
    await Promise.all([...this.writeQueues.values(), this.eventQueue])
  }

  /** 读取全部本地埋点（W2 导出本地使用统计用；损坏行忽略） */
  async readEvents(): Promise<TelemetryEvent[]> {
    try {
      const files = (await fs.readdir(this.eventsDir))
        .filter((file) => /^events-\d{4}-\d{2}\.jsonl$/.test(file))
        .sort()
      const events: TelemetryEvent[] = []
      for (const file of files) {
        const text = await fs.readFile(join(this.eventsDir, file), 'utf8')
        for (const line of text.split('\n')) {
          if (line.trim().length === 0) continue
          try {
            events.push(JSON.parse(line) as TelemetryEvent)
          } catch {
            // 跳过损坏行
          }
        }
      }
      return events
    } catch {
      return []
    }
  }
}
