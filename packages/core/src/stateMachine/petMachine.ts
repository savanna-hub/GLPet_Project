import { assign, setup } from 'xstate'
import {
  DOZE_IDLE_MS,
  EXPRESSION_BY_BEHAVIOR,
  IGNORED_DURATION_MS,
  PETTED_DURATION_MS,
  RECORDING_MAX_MS,
  STARTUP_INTRO_MS,
  type BehaviorState,
  type OverlayState,
  type PetExpression,
} from '@gulu/shared'

/**
 * 咕噜状态机 petMachine（PRD §4.6 / 实现方案 §3.4）。
 *
 * - 行为状态 behaviorState：startup / idle / dozing / listening / thinking / speaking /
 *   petted / dragged / ignored / remind / breathing / watching / bedtime / sleeping；
 * - overlayState ∈ { none, breathing, bedtime, settings, onboarding } 与 online 作为正交
 *   上下文标志独立于行为状态（任何行为状态都可同时处于某个 overlay / 离线），在快照中
 *   分别导出为 snapshot.overlay / snapshot.online；
 * - 优先级与打断规则硬编码进 guard / 迁移表：
 *   对话/共练/陪看/睡前 > 主动提醒 > 待机小动作 > 打盹；
 *   点击咕噜可打断 TTS（speaking → petted）；进入倾听前先停 TTS（speaking → listening）；
 *   拖动一旦开始（>8px）不会转为录音；倾听中点击咕噜 = 提前结束发送；
 *   举牌展示期点击咕噜/牌子 = 被回应（remind → petted / idle）；超时未回应 → ignored 2s；
 *   同一时刻仅一个对话/共练/陪看/睡前流程（overlay 互斥，不满足 guard 的事件被忽略）。
 */

export interface PetMachineContext {
  overlay: OverlayState
  online: boolean
  /** 用户互动次数（仅测试/埋点参考，不进持久化） */
  interactions: number
}

export type PetMachineEvent =
  | { type: 'pet/click' }
  | { type: 'pet/double-click' }
  | { type: 'pet/longpress-start' }
  | { type: 'pet/longpress-cancel' }
  | { type: 'pet/drag-start' }
  | { type: 'pet/drag-end' }
  | { type: 'listen/start' }
  | { type: 'listening/finish' }
  | { type: 'voice/recorded' }
  | { type: 'voice/too-short' }
  | { type: 'voice/cancel' }
  | { type: 'dialogue/submit' }
  | { type: 'input/open' }
  | { type: 'reply/ready' }
  | { type: 'speech/finished' }
  | { type: 'remind/start' }
  | { type: 'remind/timeout' }
  | { type: 'sign/tapped' }
  | { type: 'overlay/open'; kind: 'breathing' | 'bedtime' | 'settings' }
  | { type: 'overlay/close' }
  | { type: 'breathing/exit'; reason: 'done' | 'manual' | 'esc' }
  | { type: 'bedtime/action'; action: 'sleep' | 'snooze' | 'close' }
  | { type: 'watch/start' }
  | { type: 'watch/exit'; reason: 'manual' | 'left' | 'timeout' }
  | { type: 'onboarding/start' }
  | { type: 'onboarding/done' }
  | { type: 'sleep/start' }
  | { type: 'sleep/wake' }
  | { type: 'net/online' }
  | { type: 'net/offline' }

const INTERACTION_HANDLERS = {
  'pet/click': { target: 'petted', actions: 'countInteraction' },
  'pet/double-click': { target: 'idle', actions: 'countInteraction' },
  'input/open': { target: 'idle', actions: 'countInteraction' },
  'pet/longpress-start': { target: 'listening', actions: 'countInteraction' },
  'listen/start': { target: 'listening', actions: 'countInteraction' },
  'pet/drag-start': { target: 'dragged', actions: 'countInteraction' },
} as const

export const petMachine = setup({
  types: {
    context: {} as PetMachineContext,
    events: {} as PetMachineEvent,
  },
  actions: {
    countInteraction: assign({ interactions: ({ context }) => context.interactions + 1 }),
    setOverlayBreathing: assign({ overlay: 'breathing' as OverlayState }),
    setOverlayBedtime: assign({ overlay: 'bedtime' as OverlayState }),
    setOverlaySettings: assign({ overlay: 'settings' as OverlayState }),
    setOverlayOnboarding: assign({ overlay: 'onboarding' as OverlayState }),
    setOverlayNone: assign({ overlay: 'none' as OverlayState }),
    setOnline: assign({ online: true }),
    setOffline: assign({ online: false }),
  },
  guards: {
    canOpenBreathing: ({ context, event }) =>
      event.type === 'overlay/open' && event.kind === 'breathing' && context.overlay === 'none',
    canOpenBedtime: ({ context, event }) =>
      event.type === 'overlay/open' && event.kind === 'bedtime' && context.overlay === 'none',
    openingSettings: ({ context, event }) =>
      event.type === 'overlay/open' && event.kind === 'settings' && context.overlay === 'none',
    closingSettings: ({ context, event }) =>
      event.type === 'overlay/close' && context.overlay === 'settings',
    overlayIsNone: ({ context }) => context.overlay === 'none',
    overlayIsOnboarding: ({ context }) => context.overlay === 'onboarding',
    bedtimeSleep: ({ event }) => event.type === 'bedtime/action' && event.action === 'sleep',
    bedtimeNotSleep: ({ event }) => event.type === 'bedtime/action' && event.action !== 'sleep',
  },
}).createMachine({
  id: 'pet',
  initial: 'startup',
  context: { overlay: 'none', online: true, interactions: 0 },
  // 正交标志与设置窗（overlay=settings 不阻挡行为，也不阻挡主动引擎）
  on: {
    'net/online': { actions: 'setOnline' },
    'net/offline': { actions: 'setOffline' },
    'onboarding/start': { guard: 'overlayIsNone', actions: 'setOverlayOnboarding' },
    'onboarding/done': { guard: 'overlayIsOnboarding', actions: 'setOverlayNone' },
    'overlay/open': { guard: 'openingSettings', actions: 'setOverlaySettings' },
    'overlay/close': { guard: 'closingSettings', actions: 'setOverlayNone' },
  },
  states: {
    startup: {
      after: { [STARTUP_INTRO_MS]: 'idle' },
    },

    idle: {
      after: { [DOZE_IDLE_MS]: 'dozing' },
      on: {
        ...INTERACTION_HANDLERS,
        'pet/double-click': { target: 'idle', actions: 'countInteraction', reenter: true },
        'input/open': { target: 'idle', actions: 'countInteraction', reenter: true },
        'dialogue/submit': 'thinking',
        'remind/start': 'remind',
        'overlay/open': [
          { guard: 'canOpenBreathing', target: 'breathing', actions: 'setOverlayBreathing' },
          { guard: 'canOpenBedtime', target: 'bedtime', actions: 'setOverlayBedtime' },
        ],
        'watch/start': 'watching',
        'sleep/start': 'sleeping',
      },
    },

    dozing: {
      on: {
        ...INTERACTION_HANDLERS,
        'dialogue/submit': 'thinking',
        'remind/start': 'remind',
        'overlay/open': [
          { guard: 'canOpenBreathing', target: 'breathing', actions: 'setOverlayBreathing' },
          { guard: 'canOpenBedtime', target: 'bedtime', actions: 'setOverlayBedtime' },
        ],
        'watch/start': 'watching',
        'sleep/start': 'sleeping',
      },
    },

    listening: {
      // 最长 30s 自动结束进入思考（PRD §4.6）
      after: { [RECORDING_MAX_MS]: 'thinking' },
      on: {
        'listening/finish': 'thinking',
        'voice/recorded': 'thinking',
        'voice/too-short': 'idle',
        'voice/cancel': 'idle',
        'pet/longpress-cancel': 'idle',
        // 录音中再点咕噜 = 提前结束并发送（PRD F2.1）
        'pet/click': 'thinking',
      },
    },

    thinking: {
      on: {
        'reply/ready': 'speaking',
      },
    },

    speaking: {
      on: {
        'speech/finished': 'idle',
        // 点击咕噜停止 TTS（PRD F1 验收 4）；新对话 / 拖动 / 倾听均先停 TTS
        'pet/click': { target: 'petted', actions: 'countInteraction' },
        'pet/double-click': { target: 'idle', actions: 'countInteraction' },
        'input/open': { target: 'idle', actions: 'countInteraction' },
        'pet/longpress-start': { target: 'listening', actions: 'countInteraction' },
        'listen/start': { target: 'listening', actions: 'countInteraction' },
        'pet/drag-start': { target: 'dragged', actions: 'countInteraction' },
      },
    },

    petted: {
      after: { [PETTED_DURATION_MS]: 'idle' },
      on: {
        ...INTERACTION_HANDLERS,
        'pet/click': { target: 'petted', actions: 'countInteraction', reenter: true },
      },
    },

    dragged: {
      on: {
        'pet/drag-end': 'idle',
      },
    },

    ignored: {
      after: { [IGNORED_DURATION_MS]: 'idle' },
      on: {
        ...INTERACTION_HANDLERS,
      },
    },

    remind: {
      on: {
        // 展示期结束仍无互动 → ignored 2s（绝不发第二条）
        'remind/timeout': 'ignored',
        // 点击牌子 = 被回应
        'sign/tapped': 'idle',
        ...INTERACTION_HANDLERS,
      },
    },

    breathing: {
      on: {
        'breathing/exit': { target: 'idle', actions: 'setOverlayNone' },
        'overlay/close': { target: 'idle', actions: 'setOverlayNone' },
      },
    },

    watching: {
      on: {
        'watch/exit': 'idle',
      },
    },

    bedtime: {
      on: {
        'bedtime/action': [
          { guard: 'bedtimeSleep', target: 'sleeping', actions: 'setOverlayNone' },
          { guard: 'bedtimeNotSleep', target: 'idle', actions: 'setOverlayNone' },
        ],
        'overlay/close': { target: 'idle', actions: 'setOverlayNone' },
      },
    },

    sleeping: {
      on: {
        // 次日早晨 / 勿扰结束唤醒
        'sleep/wake': 'idle',
        ...INTERACTION_HANDLERS,
      },
    },
  },
})

/** 行为状态 → 基础表情（8 表情） */
export function expressionForBehavior(behavior: BehaviorState): PetExpression {
  return EXPRESSION_BY_BEHAVIOR[behavior]
}

export interface PetStateSlice {
  behavior: BehaviorState
  overlay: OverlayState
  online: boolean
}

/** 从 actor 快照提取 { behavior, overlay, online }（供 CoreRuntime / 测试使用） */
export function selectPetSlice(snapshot: {
  value: string
  context: PetMachineContext
}): PetStateSlice {
  return {
    behavior: snapshot.value as BehaviorState,
    overlay: snapshot.context.overlay,
    online: snapshot.context.online,
  }
}
