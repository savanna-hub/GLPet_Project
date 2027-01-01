import type { ButtonHTMLAttributes, JSX } from 'react'

/**
 * 胶囊按钮（PRD §4.4）：高 32px、左右内边距 14px、圆角 16px；
 * 主按钮蜜桃色（--peach）、次按钮奶油白描边；按下缩放 0.97；:focus-visible 焦点环清晰。
 */
export interface CapsuleButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary'
}

export function CapsuleButton({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...rest
}: CapsuleButtonProps): JSX.Element {
  return (
    <button
      type={type}
      className={`gulu-capsule gulu-capsule--${variant}${className ? ` ${className}` : ''}`}
      {...rest}
    />
  )
}
