import { writeFileSync } from 'node:fs'
import { app } from 'electron'
import type { BrowserWindow } from 'electron'

/**
 * S1 技术预研自检（GULU_S1_SELFTEST=1 时运行）：
 * 用 sendInputEvent 模拟鼠标移动 / 点击，验证「renderer 命中测试 → IPC → setIgnoreMouseEvents」
 * 整条链路与基础手势。真实 OS 级穿透需人工按 docs/w1-技术预研-S1-验证清单.md 验证。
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

interface RendererState {
  hasBridge: boolean
  hasHud: boolean
  petRect: Rect | null
  buttonRect: Rect | null
  menuOpen: boolean
  hudText: string
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function readRendererState(win: BrowserWindow): Promise<RendererState> {
  const script = `(() => {
    const rectOf = (selector) => {
      const el = document.querySelector(selector)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height }
    }
    const gulu = window.gulu
    return {
      hasBridge:
        typeof gulu === 'object' &&
        gulu !== null &&
        typeof gulu.invoke === 'function' &&
        typeof gulu.on === 'function' &&
        typeof gulu.off === 'function',
      hasHud: !!document.querySelector('.spike-hud'),
      petRect: rectOf('.spike-pet'),
      buttonRect: rectOf('[data-hit="bubble-button"]'),
      menuOpen: !!document.querySelector('.spike-menu'),
      hudText: document.querySelector('.spike-hud')?.textContent ?? '',
    }
  })()`
  return (await win.webContents.executeJavaScript(script, true)) as RendererState
}

export async function runS1SelfTest(
  win: BrowserWindow,
  getIgnoreState: () => boolean,
): Promise<void> {
  const steps: SelfTestStep[] = []
  const record = (name: string, ok: boolean, detail?: string): void => {
    steps.push({ name, ok, detail })
  }
  const move = (x: number, y: number): void => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) })
  }
  const click = async (x: number, y: number): Promise<void> => {
    const px = Math.round(x)
    const py = Math.round(y)
    win.webContents.sendInputEvent({
      type: 'mouseDown',
      x: px,
      y: py,
      button: 'left',
      clickCount: 1,
    })
    await sleep(30)
    win.webContents.sendInputEvent({ type: 'mouseUp', x: px, y: py, button: 'left', clickCount: 1 })
    await sleep(80)
  }
  const finish = (): void => {
    const failed = steps.filter((s) => !s.ok)
    console.info(
      `[gulu][selftest] S1 self-test: ${steps.length - failed.length}/${steps.length} passed`,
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
  }, 15000)

  try {
    await sleep(700)
    let state = await readRendererState(win)
    const shotPath = process.env['GULU_SPIKE_SCREENSHOT']
    if (shotPath) {
      const image = await win.webContents.capturePage()
      writeFileSync(shotPath, image.toPNG())
      console.info(`[gulu][selftest] screenshot saved: ${shotPath}`)
    }
    record('preload 暴露 window.gulu{invoke,on,off}', state.hasBridge)
    record('renderer 渲染 S1 HUD', state.hasHud && state.hudText.includes('S1'))
    record(
      '宠物容器存在且为 140×140',
      state.petRect !== null &&
        Math.round(state.petRect.width) === 140 &&
        Math.round(state.petRect.height) === 140,
      state.petRect ? `${state.petRect.width}x${state.petRect.height}` : 'null',
    )
    record('窗口 alwaysOnTop 且不可缩放', win.isAlwaysOnTop() && !win.isResizable())
    if (!state.petRect || !state.buttonRect) {
      clearTimeout(guard)
      finish()
      return
    }

    // 左下角空白（窗口内，非任何 data-hit 区域）
    const blankX = 12
    const blankY = 408

    move(blankX, blankY)
    await sleep(120)
    record('空白区域 → ignore=true（穿透）', getIgnoreState() === true)

    const petCx = state.petRect.x + state.petRect.width / 2
    const petCy = state.petRect.y + state.petRect.height / 2
    move(petCx, petCy)
    await sleep(150)
    record('宠物身体 → ignore=false（可交互）', getIgnoreState() === false)

    move(blankX, blankY)
    await sleep(150)
    record('离开交互区域 → 恢复穿透', getIgnoreState() === true)

    const buttonCx = state.buttonRect.x + state.buttonRect.width / 2
    const buttonCy = state.buttonRect.y + state.buttonRect.height / 2
    move(buttonCx, buttonCy)
    await sleep(150)
    record('气泡按钮 → ignore=false', getIgnoreState() === false)
    await click(buttonCx, buttonCy)
    state = await readRendererState(win)
    record('点击气泡按钮 → 计数 ×1', state.hudText.includes('按钮×1'))

    move(petCx, petCy)
    await sleep(150)
    await click(petCx, petCy)
    state = await readRendererState(win)
    record('单击宠物 → pet/click（摸头×1）', state.hudText.includes('摸头×1'))

    // 右键宠物 → 快捷菜单打开且保持可交互
    const petPx = Math.round(petCx)
    const petPy = Math.round(petCy)
    win.webContents.sendInputEvent({
      type: 'mouseDown',
      x: petPx,
      y: petPy,
      button: 'right',
      clickCount: 1,
    })
    await sleep(40)
    win.webContents.sendInputEvent({
      type: 'mouseUp',
      x: petPx,
      y: petPy,
      button: 'right',
      clickCount: 1,
    })
    await sleep(100)
    state = await readRendererState(win)
    record('右键宠物 → 菜单打开', state.menuOpen)
    record('菜单打开期间保持 ignore=false', getIgnoreState() === false)

    move(blankX, blankY)
    await sleep(120)
    await click(blankX, blankY)
    state = await readRendererState(win)
    record('点击菜单外部 → 菜单关闭', !state.menuOpen)
    record('关闭菜单后空白处恢复穿透', getIgnoreState() === true)

    clearTimeout(guard)
    finish()
  } catch (error) {
    clearTimeout(guard)
    console.error('[gulu][selftest] failed:', error instanceof Error ? error.message : error)
    app.exit(1)
  }
}
