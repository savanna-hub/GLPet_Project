import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'

/**
 * 设计系统演示窗口（GULU_UI_DEMO=1）：
 * 加载 renderer ?mode=ui-demo（DesignDemo：PetSprite 8 表情 / CapsuleButton / Bubble / Toast /
 * SignBoard / QuickMenu / InputPanel / 引导表单 / Design Tokens）。
 * 设置 GULU_SPIKE_SCREENSHOT=<png> 时按页分段截图后自动退出，便于视觉核对。
 */
export function openUiDemoWindow(): void {
  const win = new BrowserWindow({
    width: 1180,
    height: 900,
    show: true,
    backgroundColor: '#FFF9F0',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  const indexHtmlPath = join(__dirname, '../renderer/index.html')
  if (rendererUrl) {
    const target = new URL(rendererUrl)
    target.searchParams.set('mode', 'ui-demo')
    void win.loadURL(target.toString())
  } else {
    void win.loadFile(indexHtmlPath, { query: { mode: 'ui-demo' } })
  }

  win.webContents.once('did-finish-load', () => {
    const shotPath = process.env.GULU_SPIKE_SCREENSHOT
    if (!shotPath) return
    setTimeout(() => {
      void (async () => {
        try {
          const pageHeight = (await win.webContents.executeJavaScript(
            'document.documentElement.scrollHeight',
            true,
          )) as number
          const step = 860
          const pages = Math.max(1, Math.ceil(pageHeight / step))
          for (let i = 0; i < pages; i += 1) {
            await win.webContents.executeJavaScript(`window.scrollTo(0, ${i * step})`, true)
            await new Promise((resolve) => setTimeout(resolve, 400))
            const image = await win.webContents.capturePage()
            const file = i === 0 ? shotPath : shotPath.replace(/\.png$/i, `-${i + 1}.png`)
            writeFileSync(file, image.toPNG())
            console.info(`[gulu][ui-demo] screenshot saved: ${file}`)
          }
        } catch (error) {
          console.error(
            '[gulu][ui-demo] screenshot failed:',
            error instanceof Error ? error.message : error,
          )
        }
        app.quit()
      })()
    }, 1400)
  })
}
