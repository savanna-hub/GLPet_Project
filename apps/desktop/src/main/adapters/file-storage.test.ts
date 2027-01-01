import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FileStorage } from './file-storage'

const dirs: string[] = []

function createStorage(): { storage: FileStorage; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'gulu-storage-'))
  dirs.push(root)
  return { storage: new FileStorage(root), root }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('FileStorage（实现方案 §3.10 基础版）', () => {
  it('写入后读取一致；并发写入按队列串行（最后一次胜出）', async () => {
    const { storage, root } = createStorage()
    expect(await storage.read('settings')).toBeNull()
    await Promise.all([
      storage.write('settings', { v: 1 }),
      storage.write('settings', { v: 2 }),
      storage.write('settings', { v: 3 }),
    ])
    expect(await storage.read('settings')).toEqual({ v: 3 })
    const text = readFileSync(join(root, 'data', 'settings.json'), 'utf8')
    expect(JSON.parse(text)).toEqual({ v: 3 })
    const files = readdirSync(join(root, 'data'))
    expect(files).not.toContain('settings.json.tmp')
  })

  it('主文件损坏时回退 .bak 并恢复主文件', async () => {
    const { storage, root } = createStorage()
    await storage.write('demo', { v: 1 })
    await storage.write('demo', { v: 2 })
    // 第二次写入前已把 v1 备份为 .bak
    writeFileSync(join(root, 'data', 'demo.json'), '{broken', 'utf8')
    expect(await storage.read('demo')).toEqual({ v: 1 })
    expect(JSON.parse(readFileSync(join(root, 'data', 'demo.json'), 'utf8'))).toEqual({ v: 1 })
  })

  it('主文件与 .bak 均损坏：另存 .corrupt-<ts> 并返回 null（上层用默认值重建）', async () => {
    const { storage, root } = createStorage()
    await storage.write('demo', { v: 1 })
    await storage.write('demo', { v: 2 })
    writeFileSync(join(root, 'data', 'demo.json'), '{broken', 'utf8')
    writeFileSync(join(root, 'data', 'demo.json.bak'), 'also broken', 'utf8')
    expect(await storage.read('demo')).toBeNull()
    const files = readdirSync(join(root, 'data'))
    expect(files.some((name) => name.startsWith('demo.json.corrupt-'))).toBe(true)
    expect(files).not.toContain('demo.json')
  })

  it('事件按本地月份追加到 events/events-YYYY-MM.jsonl，只写白名单字段', async () => {
    const { storage, root } = createStorage()
    const ts = new Date(2027, 0, 2, 12, 0, 0).getTime()
    await storage.appendEvent({ event: 'app_launch', ts, props: { firstToday: true } })
    await storage.appendEvent({ event: 'pet_touch', ts, props: { area: 'body' } })
    const file = join(root, 'events', 'events-2027-01.jsonl')
    const lines = readFileSync(file, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0] ?? '{}')).toEqual({
      event: 'app_launch',
      ts,
      props: { firstToday: true },
    })
    const events = await storage.readEvents()
    expect(events.map((event) => event.event)).toEqual(['app_launch', 'pet_touch'])
  })
})
