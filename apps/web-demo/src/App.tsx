import type { JSX } from 'react'
import { DesignDemo } from '@gulu/ui'

/**
 * Web 演示版骨架（W1）：
 * 当前展示设计系统演示页（DesignDemo，与桌面端 ?mode=ui-demo 共用同一套 packages/ui 组件）。
 * F13 完整演示壳（假桌面背景 + 顶部提示条 + DemoShell / DemoConsole / LocalBridge 4 按钮 +
 * 模拟窗口类别切换）在 W3 接入同一套 packages/ui 与 CoreRuntime（实现方案 §7.4）。
 */
export function App(): JSX.Element {
  return (
    <div className="web-demo">
      <div className="web-demo__banner" role="note">
        咕噜 Web 演示版（W1 骨架）· 完整假桌面、手势说明与演示控制台将在 W3
        接入；当前为设计系统演示页
      </div>
      <DesignDemo />
    </div>
  )
}
