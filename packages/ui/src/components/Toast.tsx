import type { JSX } from 'react'

/**
 * 轻提示 Toast（PRD §4.4）：位于咕噜上方，宽 ≤240px，3 秒自动消失（PetApp 定时）；
 * 语气仍为人设化（文案来自台词库 toast.*）；不拦截鼠标。
 */
export interface ToastItem {
  id: number
  text: string
}

export interface ToastStackProps {
  items: ToastItem[]
}

export function ToastStack({ items }: ToastStackProps): JSX.Element | null {
  if (items.length === 0) return null
  return (
    <div className="gulu-toasts" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className="gulu-toast" role="status">
          {item.text}
        </div>
      ))}
    </div>
  )
}
