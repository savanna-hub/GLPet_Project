import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createActor } from 'xstate'
import {
  DOZE_IDLE_MS,
  IGNORED_DURATION_MS,
  PETTED_DURATION_MS,
  RECORDING_MAX_MS,
  STARTUP_INTRO_MS,
} from '@gulu/shared'
import { petMachine, selectPetSlice, type PetMachineEvent, type PetStateSlice } from './petMachine'

function createPet(): {
  slice: () => PetStateSlice
  send: (event: PetMachineEvent) => void
  advance: (ms: number) => Promise<void>
  stop: () => void
} {
  const actor = createActor(petMachine)
  actor.start()
  return {
    slice: () => selectPetSlice(actor.getSnapshot()),
    send: (event) => actor.send(event),
    advance: async (ms) => {
      await vi.advanceTimersByTimeAsync(ms)
    },
    stop: () => actor.stop(),
  }
}

/** 启动并跳过 startup 1.5s，进入 idle */
async function createIdlePet(): Promise<ReturnType<typeof createPet>> {
  const pet = createPet()
  await pet.advance(STARTUP_INTRO_MS)
  expect(pet.slice().behavior).toBe('idle')
  return pet
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2027, 0, 2, 12, 0, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('petMachine · 启动 / 待机 / 打盹（PRD §4.6）', () => {
  it('startup 1.5s 后进入 idle；启动中忽略交互', async () => {
    const pet = createPet()
    expect(pet.slice()).toEqual({ behavior: 'startup', overlay: 'none', online: true })
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('startup')
    await pet.advance(STARTUP_INTRO_MS - 1)
    expect(pet.slice().behavior).toBe('startup')
    await pet.advance(1)
    expect(pet.slice().behavior).toBe('idle')
    pet.stop()
  })

  it('idle 15 分钟无互动进入 dozing；dozing 被点击唤醒为 petted', async () => {
    const pet = await createIdlePet()
    await pet.advance(DOZE_IDLE_MS - 1)
    expect(pet.slice().behavior).toBe('idle')
    await pet.advance(1)
    expect(pet.slice().behavior).toBe('dozing')
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')
    pet.stop()
  })

  it('petted 1.5s 后回 idle；期间再次点击会重置 1.5s', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')
    await pet.advance(PETTED_DURATION_MS - 100)
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')
    await pet.advance(PETTED_DURATION_MS - 100)
    expect(pet.slice().behavior).toBe('petted')
    await pet.advance(100)
    expect(pet.slice().behavior).toBe('idle')
    pet.stop()
  })

  it('ignored 2s 后自动回 idle；期间点击 → petted', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'remind/start' })
    pet.send({ type: 'remind/timeout' })
    expect(pet.slice().behavior).toBe('ignored')
    await pet.advance(IGNORED_DURATION_MS - 1)
    expect(pet.slice().behavior).toBe('ignored')
    await pet.advance(1)
    expect(pet.slice().behavior).toBe('idle')
    pet.send({ type: 'remind/start' })
    pet.send({ type: 'remind/timeout' })
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')
    pet.stop()
  })
})

describe('petMachine · 倾听 / 思考 / 说话（PRD §4.6 / F1 / F2.1）', () => {
  it('倾听 → 思考 → 说话 → 待机', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/longpress-start' })
    expect(pet.slice().behavior).toBe('listening')
    pet.send({ type: 'listening/finish' })
    expect(pet.slice().behavior).toBe('thinking')
    pet.send({ type: 'reply/ready' })
    expect(pet.slice().behavior).toBe('speaking')
    pet.send({ type: 'speech/finished' })
    expect(pet.slice().behavior).toBe('idle')
    pet.stop()
  })

  it('倾听 <0.8s 误触 / 取消 / 菜单开始均正确收尾', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'voice/too-short' })
    expect(pet.slice().behavior).toBe('idle')
    pet.send({ type: 'listen/start' })
    expect(pet.slice().behavior).toBe('listening')
    pet.send({ type: 'voice/cancel' })
    expect(pet.slice().behavior).toBe('idle')
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'pet/longpress-cancel' })
    expect(pet.slice().behavior).toBe('idle')
    pet.stop()
  })

  it('录音中再点咕噜 = 提前结束发送 → thinking', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('thinking')
    pet.stop()
  })

  it('倾听最长 30s 自动结束进入 thinking', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/longpress-start' })
    await pet.advance(RECORDING_MAX_MS - 1)
    expect(pet.slice().behavior).toBe('listening')
    await pet.advance(1)
    expect(pet.slice().behavior).toBe('thinking')
    pet.stop()
  })

  it('voice/recorded 进入 thinking（W2 语音链路入口）', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'voice/recorded' })
    expect(pet.slice().behavior).toBe('thinking')
    pet.stop()
  })

  it('说话中：点击咕噜 → petted；双击 → idle；长按 → listening；拖动 → dragged', async () => {
    const pet = await createIdlePet()
    const speak = (): void => {
      pet.send({ type: 'input/open' })
      pet.send({ type: 'dialogue/submit' })
      pet.send({ type: 'reply/ready' })
      expect(pet.slice().behavior).toBe('speaking')
    }
    speak()
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')

    speak()
    pet.send({ type: 'pet/double-click' })
    expect(pet.slice().behavior).toBe('idle')

    speak()
    pet.send({ type: 'pet/longpress-start' })
    expect(pet.slice().behavior).toBe('listening')
    pet.send({ type: 'listening/finish' })
    pet.send({ type: 'reply/ready' })

    pet.send({ type: 'pet/drag-start' })
    expect(pet.slice().behavior).toBe('dragged')
    pet.stop()
  })

  it('thinking 中忽略点击 / 双击 / 拖动 / 长按 / 举牌 / 浮层', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'dialogue/submit' })
    expect(pet.slice().behavior).toBe('thinking')
    for (const event of [
      { type: 'pet/click' },
      { type: 'pet/double-click' },
      { type: 'pet/drag-start' },
      { type: 'pet/longpress-start' },
      { type: 'remind/start' },
      { type: 'overlay/open', kind: 'breathing' },
      { type: 'watch/start' },
    ] as PetMachineEvent[]) {
      pet.send(event)
      expect(pet.slice().behavior).toBe('thinking')
    }
    pet.stop()
  })
})

describe('petMachine · 拖动 / 举牌 / 陪看 / 睡觉（PRD F1 / F6 / F7 / F9）', () => {
  it('拖动：>8px 进入 dragged；拖动中不录音；松手回 idle', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/drag-start' })
    expect(pet.slice().behavior).toBe('dragged')
    // 拖动期间禁止录音：长按 / 倾听结束 / 录音上报均被忽略
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'listening/finish' })
    pet.send({ type: 'voice/recorded' })
    expect(pet.slice().behavior).toBe('dragged')
    pet.send({ type: 'pet/drag-end' })
    expect(pet.slice().behavior).toBe('idle')
    pet.stop()
  })

  it('倾听中移动（drag-start）被忽略，仍保持 listening', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'pet/drag-start' })
    expect(pet.slice().behavior).toBe('listening')
    pet.stop()
  })

  it('举牌 remind：超时 → ignored；点牌子 → idle；点咕噜 → petted；可被拖动打断', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'remind/start' })
    expect(pet.slice().behavior).toBe('remind')
    pet.send({ type: 'sign/tapped' })
    expect(pet.slice().behavior).toBe('idle')

    pet.send({ type: 'remind/start' })
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')

    await pet.advance(PETTED_DURATION_MS)
    pet.send({ type: 'remind/start' })
    pet.send({ type: 'pet/drag-start' })
    expect(pet.slice().behavior).toBe('dragged')
    pet.stop()
  })

  it('waiting：remind 期间忽略浮层 / 陪看 / 重复 remind', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'remind/start' })
    for (const event of [
      { type: 'remind/start' },
      { type: 'overlay/open', kind: 'breathing' },
      { type: 'watch/start' },
    ] as PetMachineEvent[]) {
      pet.send(event)
      expect(pet.slice().behavior).toBe('remind')
    }
    pet.stop()
  })

  it('petted 期间忽略主动提醒（1.5s 后回 idle 再评估）；idle 接受 remind/start', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'pet/click' })
    pet.send({ type: 'remind/start' })
    expect(pet.slice().behavior).toBe('petted')
    await pet.advance(PETTED_DURATION_MS)
    expect(pet.slice().behavior).toBe('idle')
    pet.send({ type: 'remind/start' })
    expect(pet.slice().behavior).toBe('remind')
    pet.stop()
  })

  it('陪看 watching：进入与退出；期间忽略点击 / 浮层', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'watch/start' })
    expect(pet.slice().behavior).toBe('watching')
    pet.send({ type: 'pet/click' })
    pet.send({ type: 'overlay/open', kind: 'breathing' })
    expect(pet.slice().behavior).toBe('watching')
    pet.send({ type: 'watch/exit', reason: 'manual' })
    expect(pet.slice().behavior).toBe('idle')
    pet.stop()
  })

  it('睡觉 sleeping：进入、点击唤醒、sleep/wake、忽略主动提醒', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'sleep/start' })
    expect(pet.slice().behavior).toBe('sleeping')
    pet.send({ type: 'remind/start' })
    expect(pet.slice().behavior).toBe('sleeping')
    pet.send({ type: 'sleep/wake' })
    expect(pet.slice().behavior).toBe('idle')

    pet.send({ type: 'sleep/start' })
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')
    pet.stop()
  })
})

describe('petMachine · overlay / 网络正交 / 输入面板', () => {
  it('呼吸共练：打开 / 退出 / 关闭浮层；期间忽略交互', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'overlay/open', kind: 'breathing' })
    expect(pet.slice()).toEqual({ behavior: 'breathing', overlay: 'breathing', online: true })
    pet.send({ type: 'pet/click' })
    pet.send({ type: 'pet/longpress-start' })
    pet.send({ type: 'remind/start' })
    expect(pet.slice().behavior).toBe('breathing')
    pet.send({ type: 'breathing/exit', reason: 'esc' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'none', online: true })

    pet.send({ type: 'overlay/open', kind: 'breathing' })
    pet.send({ type: 'overlay/close' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'none', online: true })
    pet.stop()
  })

  it('睡前 bedtime：sleep → sleeping；snooze / close → idle；均关闭浮层', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'overlay/open', kind: 'bedtime' })
    expect(pet.slice()).toEqual({ behavior: 'bedtime', overlay: 'bedtime', online: true })
    pet.send({ type: 'bedtime/action', action: 'sleep' })
    expect(pet.slice()).toEqual({ behavior: 'sleeping', overlay: 'none', online: true })

    pet.send({ type: 'sleep/wake' })
    pet.send({ type: 'overlay/open', kind: 'bedtime' })
    pet.send({ type: 'bedtime/action', action: 'snooze' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'none', online: true })

    pet.send({ type: 'overlay/open', kind: 'bedtime' })
    pet.send({ type: 'bedtime/action', action: 'close' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'none', online: true })
    pet.stop()
  })

  it('dozing 也可被主动提醒 / 浮层 / 陪看 / 睡觉唤起', async () => {
    const pet = await createIdlePet()
    await pet.advance(DOZE_IDLE_MS)
    expect(pet.slice().behavior).toBe('dozing')
    pet.send({ type: 'remind/start' })
    expect(pet.slice().behavior).toBe('remind')
    pet.send({ type: 'sign/tapped' })
    await pet.advance(DOZE_IDLE_MS)
    pet.send({ type: 'overlay/open', kind: 'breathing' })
    expect(pet.slice()).toEqual({ behavior: 'breathing', overlay: 'breathing', online: true })
    pet.stop()
  })

  it('onboarding overlay：阻止打开呼吸/睡前浮层；完成后可打开', async () => {
    const pet = createPet()
    pet.send({ type: 'onboarding/start' })
    expect(pet.slice().overlay).toBe('onboarding')
    await pet.advance(STARTUP_INTRO_MS)
    expect(pet.slice().behavior).toBe('idle')
    pet.send({ type: 'overlay/open', kind: 'breathing' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'onboarding', online: true })
    pet.send({ type: 'overlay/open', kind: 'bedtime' })
    expect(pet.slice().behavior).toBe('idle')
    pet.send({ type: 'onboarding/done' })
    expect(pet.slice().overlay).toBe('none')
    pet.send({ type: 'overlay/open', kind: 'breathing' })
    expect(pet.slice().behavior).toBe('breathing')
    pet.stop()
  })

  it('设置窗 overlay 可在任意行为状态打开、不改变行为、不阻止交互', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'overlay/open', kind: 'settings' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'settings', online: true })
    pet.send({ type: 'overlay/close' })
    expect(pet.slice().overlay).toBe('none')

    pet.send({ type: 'dialogue/submit' })
    pet.send({ type: 'reply/ready' })
    pet.send({ type: 'overlay/open', kind: 'settings' })
    expect(pet.slice()).toEqual({ behavior: 'speaking', overlay: 'settings', online: true })
    pet.send({ type: 'overlay/close' })
    expect(pet.slice()).toEqual({ behavior: 'speaking', overlay: 'none', online: true })
    pet.stop()
  })

  it('online 与行为状态正交：离线 / 恢复不影响迁移', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'net/offline' })
    expect(pet.slice()).toEqual({ behavior: 'idle', overlay: 'none', online: false })
    pet.send({ type: 'pet/click' })
    expect(pet.slice().behavior).toBe('petted')
    expect(pet.slice().online).toBe(false)
    pet.send({ type: 'net/online' })
    expect(pet.slice().online).toBe(true)
    pet.stop()
  })

  it('input/open：speaking / dozing / petted / ignored → idle；breathing 中忽略', async () => {
    const pet = await createIdlePet()
    pet.send({ type: 'dialogue/submit' })
    pet.send({ type: 'reply/ready' })
    pet.send({ type: 'input/open' })
    expect(pet.slice().behavior).toBe('idle')

    pet.send({ type: 'overlay/open', kind: 'breathing' })
    pet.send({ type: 'input/open' })
    expect(pet.slice().behavior).toBe('breathing')
    pet.stop()
  })
})
