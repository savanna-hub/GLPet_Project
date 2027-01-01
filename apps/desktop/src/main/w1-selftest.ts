import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { CoreRuntime } from '@gulu/core'
import { contentBundle } from '@gulu/core'
import { GESTURE_LONG_PRESS_MS, STARTUP_INTRO_MS } from '@gulu/shared'
import type { PetAppWindowController } from './windows/pet-app-window'

/**
 * W1 自检（GULU_W1_SELFTEST=1，配 GULU_USER_DATA 指向空目录使用）：
 * 用 sendInputEvent 驱动真实主窗 + CoreRuntime + renderer，验证：
 * F12 首次引导 → 提示气泡 → 单击被摸 / 穿透切换 → 双击输入面板 → 占位回应 + 占位 TTS →
 * 点击咕噜停 TTS（F1 验收 4 占位验证）→ 长按倾听（≥0.8s 有效 / <0.8s 误触 / 拖出 80px 取消）→
 * 按住移动 >8px 变拖动且不录音（F1 验收 3）→ 右键快捷菜单与菜单动作 → 托盘 → 本地存储落盘。
 * 真实 OS 级点击穿透 / 托盘点击仍需人工按验收清单验证（S1 已验证穿透底层）。
 */

interface SelfTestStep {
  name: string
  ok: boolean
  detail?: string
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface RendererProbe {
  behavior: string
  overlay: string
  tts: string
  inputOpen: boolean
  bubbleTextDom: string | null
  menuOpen: boolean
  inputPanelOpen: boolean
  petRect: Rect | null
  petHit: string | null
  blankHit: string | null
  toastText: string | null
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function probe(controller: PetAppWindowController): Promise<RendererProbe> {
  const win = controller.getBrowserWindow()
  const script = `(() => {
    const q = (sel) => document.querySelector(sel)
    const root = q('.gulu-window')
    const pet = q('.gulu-pet-character')
    const rect = pet ? pet.getBoundingClientRect() : null
    const hitAt = (x, y) => {
      const el = document.elementFromPoint(x, y)
      const hit = el && el.closest('[data-hit]')
      return hit ? hit.dataset.hit : null
    }
    const bubbleText = q('.gulu-bubble__text')
    const toast = q('.gulu-toast')
    return {
      behavior: root ? root.getAttribute('data-gulu-behavior') : '',
      overlay: root ? root.getAttribute('data-gulu-overlay') : '',
      tts: root ? root.getAttribute('data-gulu-tts') : '',
      inputOpen: root ? root.getAttribute('data-gulu-input-open') === 'true' : false,
      bubbleTextDom: bubbleText ? bubbleText.textContent : null,
      menuOpen: Boolean(q('.gulu-menu')),
      inputPanelOpen: Boolean(q('.gulu-input')),
      petRect: rect ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height } : null,
      petHit: rect ? hitAt(rect.left + rect.width / 2, rect.top + rect.height / 2) : null,
      blankHit: hitAt(6, 412),
      toastText: toast ? toast.textContent : null,
    }
  })()`
  return (await win.webContents.executeJavaScript(script, true)) as RendererProbe
}

export interface W1SelfTestOptions {
  hasTray: () => boolean
  userDataDir: string
}

export async function runW1SelfTest(
  controller: PetAppWindowController,
  runtime: CoreRuntime,
  options: W1SelfTestOptions,
): Promise<void> {
  const win = controller.getBrowserWindow()
  const steps: SelfTestStep[] = []
  const record = (name: string, ok: boolean, detail?: string): void => {
    steps.push({ name, ok, detail })
  }

  const move = (x: number, y: number): void => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) })
  }
  const mouseDown = (x: number, y: number, button: 'left' | 'right' = 'left'): void => {
    win.webContents.sendInputEvent({
      type: 'mouseDown',
      x: Math.round(x),
      y: Math.round(y),
      button,
      clickCount: 1,
    })
  }
  const mouseUp = (x: number, y: number, button: 'left' | 'right' = 'left'): void => {
    win.webContents.sendInputEvent({
      type: 'mouseUp',
      x: Math.round(x),
      y: Math.round(y),
      button,
      clickCount: 1,
    })
  }
  const click = async (x: number, y: number): Promise<void> => {
    mouseDown(x, y)
    await sleep(40)
    mouseUp(x, y)
  }
  const rightClick = async (x: number, y: number): Promise<void> => {
    mouseDown(x, y, 'right')
    await sleep(40)
    mouseUp(x, y, 'right')
  }
  const shot = async (suffix = ''): Promise<void> => {
    const base = process.env['GULU_SPIKE_SCREENSHOT']
    if (!base) return
    try {
      const image = await win.webContents.capturePage()
      const file = suffix ? base.replace(/\.png$/i, `-${suffix}.png`) : base
      writeFileSync(file, image.toPNG())
      console.info(`[gulu][selftest] screenshot saved: ${file}`)
    } catch (error) {
      console.warn(
        '[gulu][selftest] screenshot failed:',
        error instanceof Error ? error.message : error,
      )
    }
  }
  const dismissBubble = async (): Promise<void> => {
    const bubble = runtime.getSnapshot().bubble
    if (bubble) await runtime.dispatch({ type: 'bubble/dismiss', id: bubble.id })
    await sleep(80)
  }

  const finish = (): void => {
    const failed = steps.filter((step) => !step.ok)
    console.info(
      `[gulu][selftest] W1 self-test: ${steps.length - failed.length}/${steps.length} passed`,
    )
    for (const step of steps) {
      console.info(
        `[gulu][selftest] ${step.ok ? 'PASS' : 'FAIL'} ${step.name}${step.detail ? ` (${step.detail})` : ''}`,
      )
    }
    app.exit(failed.length === 0 ? 0 : 1)
  }

  const guard = setTimeout(() => {
    console.error('[gulu][selftest] timeout')
    app.exit(1)
  }, 60000)

  try {
    // ---- 1. 首次启动：startup → idle + 首次引导第 1 步 ----
    await sleep(STARTUP_INTRO_MS + 500)
    let state = await probe(controller)
    let snap = runtime.getSnapshot()
    record(
      'F12 首次引导出现：overlay=onboarding + 第 1 步气泡',
      state.overlay === 'onboarding' &&
        state.behavior === 'idle' &&
        snap.bubble?.text === contentBundle.petLines.onboarding.steps[0]?.bubbles[0],
      `overlay=${state.overlay} behavior=${state.behavior}`,
    )
    record(
      '窗口 360×420 透明置顶且不可缩放',
      win.isAlwaysOnTop() &&
        !win.isResizable() &&
        win.getBounds().width === 360 &&
        win.getBounds().height === 420,
    )
    if (state.petRect) {
      record(
        '宠物默认 140×140（中号）',
        Math.round(state.petRect.width) === 140 && Math.round(state.petRect.height) === 140,
        `${state.petRect.width}x${state.petRect.height}`,
      )
      const cx = state.petRect.x + state.petRect.width / 2
      const cy = state.petRect.y + state.petRect.height / 2
      move(cx, cy)
      await sleep(150)
      record('宠物身体命中 → 可交互（ignore=false）', controller.getIgnoreState() === false)
      move(6, 412)
      await sleep(150)
      record('透明空白区域 → 穿透（ignore=true）', controller.getIgnoreState() === true)
      record(
        'DOM 命中判定：宠物=pet / 空白=null',
        state.petHit === 'pet' && state.blankHit === null,
      )
    } else {
      record('宠物元素存在', false)
    }
    await shot()

    // ---- 2. 完成引导（称呼/城市）→ 首次说话提示气泡 ----
    await runtime.dispatch({
      type: 'onboarding/step',
      step: 4,
      data: { nickname: '测试', city: '杭州' },
    })
    await sleep(350)
    state = await probe(controller)
    snap = runtime.getSnapshot()
    record(
      '引导完成：overlay=none + 「按住我，说句话试试」提示气泡 + 昵称生效',
      state.overlay === 'none' &&
        snap.onboarding === null &&
        snap.nickname === '测试' &&
        snap.bubble?.text === contentBundle.petLines.onboarding.firstTalkHint,
      `overlay=${state.overlay} bubble=${snap.bubble?.text ?? 'null'} nickname=${snap.nickname}`,
    )
    // 提示气泡按停留时长（4s + 0.15s/字）自然消失
    await sleep(6000)
    record('提示气泡自然消失', runtime.getSnapshot().bubble === null)

    // ---- 3. 单击被摸（等待双击窗口 350ms 后触发）----
    state = await probe(controller)
    const petRect = state.petRect
    if (!petRect) throw new Error('pet rect missing')
    const petCx = petRect.x + petRect.width / 2
    const petCy = petRect.y + petRect.height / 2
    move(petCx, petCy)
    await sleep(80)
    await click(petCx, petCy)
    await sleep(480)
    state = await probe(controller)
    snap = runtime.getSnapshot()
    record('单击咕噜 → petted（被摸）', state.behavior === 'petted' && snap.behavior === 'petted')
    await sleep(1700)
    record('被摸 1.5s 后回待机', runtime.getSnapshot().behavior === 'idle')
    await dismissBubble()

    // ---- 4. 双击 → 输入面板 → 发送 → thinking → speaking（占位回应 + 占位 TTS）----
    await click(petCx, petCy)
    await sleep(90)
    await click(petCx, petCy)
    await sleep(300)
    state = await probe(controller)
    record('双击咕噜 → 打开打字输入面板', state.inputOpen && state.inputPanelOpen)
    await win.webContents.executeJavaScript(
      `(() => {
        const el = document.querySelector('.gulu-input__field')
        if (!el) return false
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
        setter.call(el, '在吗')
        el.dispatchEvent(new Event('input', { bubbles: true }))
        return true
      })()`,
      true,
    )
    await sleep(80)
    await win.webContents.executeJavaScript(
      `(() => {
        const btn = document.querySelector('.gulu-input button[type="submit"]')
        if (btn) btn.click()
      })()`,
      true,
    )
    await sleep(120)
    state = await probe(controller)
    record(
      '发送文字 → 关闭输入面板并进入 thinking',
      !state.inputOpen && state.behavior === 'thinking',
    )
    await sleep(900)
    state = await probe(controller)
    snap = runtime.getSnapshot()
    record(
      '占位回应到达 → speaking + 气泡 + 占位 TTS 播放',
      state.behavior === 'speaking' && state.tts === 'playing' && snap.bubble?.kind === 'reply',
      `behavior=${state.behavior} tts=${state.tts}`,
    )
    await shot('speaking')
    // F1 验收 4：点击咕噜，TTS 正在播放 → 立即停止（占位验证）
    await click(petCx, petCy)
    await sleep(480)
    state = await probe(controller)
    snap = runtime.getSnapshot()
    record(
      'F1-4 占位验证：点击咕噜 → 停止 TTS 并收起回应气泡',
      state.behavior === 'petted' &&
        state.tts === 'idle' &&
        (snap.bubble === null || snap.bubble.kind === 'pet'),
      `behavior=${state.behavior} tts=${state.tts} bubble=${snap.bubble?.kind ?? 'null'}`,
    )
    await sleep(1700)
    await dismissBubble()

    // ---- 5. 长按倾听：<0.8s 误触 / ≥0.8s 有效 / 拖出 80px 取消 ----
    mouseDown(petCx, petCy)
    await sleep(GESTURE_LONG_PRESS_MS + 150)
    state = await probe(controller)
    record('按住不动 ≥0.4s → listening（涟漪 + 我在听…）', state.behavior === 'listening')
    await shot('listening')
    mouseUp(petCx, petCy)
    await sleep(300)
    snap = runtime.getSnapshot()
    record(
      '<0.8s 误触 → 不调 AI，气泡「嗯？我刚刚没听清。」',
      snap.behavior === 'idle' && snap.bubble?.text === contentBundle.petLines.reply.tooShort,
      `bubble=${snap.bubble?.text ?? 'null'}`,
    )
    await dismissBubble()

    mouseDown(petCx, petCy)
    await sleep(1000)
    mouseUp(petCx, petCy)
    await sleep(950)
    snap = runtime.getSnapshot()
    record(
      'F1-3 按住 1 秒松开 → 有效倾听流程（thinking → speaking 占位回应）',
      snap.behavior === 'speaking' && snap.bubble?.kind === 'reply',
      `behavior=${snap.behavior}`,
    )
    await runtime.dispatch({ type: 'pet/click' })
    await sleep(1700)
    await dismissBubble()

    mouseDown(petCx, petCy)
    await sleep(GESTURE_LONG_PRESS_MS + 150)
    move(petCx + 100, petCy)
    await sleep(200)
    state = await probe(controller)
    record('倾听中拖出 80px → 取消（回 idle）', state.behavior === 'idle')
    mouseUp(petCx, petCy)
    await sleep(150)
    await dismissBubble()

    // ---- 6. 按住移动 >8px → 拖动（不录音）----
    mouseDown(petCx, petCy)
    await sleep(50)
    move(petCx + 40, petCy)
    await sleep(200)
    state = await probe(controller)
    record(
      'F1-3 按住移动 >8px → dragged（拖动期间不进入 listening）',
      state.behavior === 'dragged' && runtime.getSnapshot().behavior === 'dragged',
      `behavior=${state.behavior}`,
    )
    mouseUp(petCx + 40, petCy)
    await sleep(250)
    record('松手 → 落地回 idle', runtime.getSnapshot().behavior === 'idle')
    const windowStateFile = join(options.userDataDir, 'data', 'window-state.json')
    record('拖动结束保存窗口位置（data/window-state.json）', existsSync(windowStateFile))

    // ---- 7. 右键快捷菜单 + 点击外部关闭 + 菜单动作 ----
    move(petCx, petCy)
    await sleep(80)
    await rightClick(petCx, petCy)
    await sleep(200)
    state = await probe(controller)
    record(
      '右键咕噜 → 快捷菜单打开（保持可交互）',
      state.menuOpen && controller.getIgnoreState() === false,
    )
    await shot('menu')
    move(8, 406)
    await sleep(120)
    await click(8, 406)
    await sleep(200)
    state = await probe(controller)
    record(
      '点击菜单外部 → 菜单关闭并恢复穿透',
      !state.menuOpen && controller.getIgnoreState() === true,
    )

    await rightClick(petCx, petCy)
    await sleep(200)
    await win.webContents.executeJavaScript(
      `(() => {
        const items = Array.from(document.querySelectorAll('.gulu-menu__item'))
        const target = items.find((el) => el.textContent === ${JSON.stringify(contentBundle.petLines.quickMenu.items['quiet-1h'])})
        if (target) target.click()
        return Boolean(target)
      })()`,
      true,
    )
    await sleep(250)
    state = await probe(controller)
    snap = runtime.getSnapshot()
    record(
      '菜单「安静 1 小时」→ 菜单关闭 + quietUntil 写入 + Toast',
      !state.menuOpen &&
        snap.quietUntil !== null &&
        state.toastText === contentBundle.petLines.toast.quiet1h,
      `quietUntil=${snap.quietUntil ?? 'null'} toast=${state.toastText ?? 'null'}`,
    )

    // ---- 8. 托盘 + 本地存储 ----
    record('系统托盘已创建', options.hasTray())
    const runtimeStateFile = join(options.userDataDir, 'data', 'runtime-state.json')
    let onboardingDone = false
    try {
      const parsed = JSON.parse(readFileSync(runtimeStateFile, 'utf8')) as {
        onboardingDone?: boolean
      }
      onboardingDone = parsed.onboardingDone === true
    } catch {
      onboardingDone = false
    }
    record('runtime-state.json 落盘且 onboardingDone=true', onboardingDone)
    const settingsFile = join(options.userDataDir, 'data', 'settings.json')
    let nicknameSaved = false
    try {
      const parsed = JSON.parse(readFileSync(settingsFile, 'utf8')) as { nickname?: string }
      nicknameSaved = parsed.nickname === '测试'
    } catch {
      nicknameSaved = false
    }
    record('settings.json 落盘（引导可选步骤写入称呼）', nicknameSaved)

    clearTimeout(guard)
    finish()
  } catch (error) {
    clearTimeout(guard)
    console.error('[gulu][selftest] failed:', error instanceof Error ? error.message : error)
    app.exit(1)
  }
}
