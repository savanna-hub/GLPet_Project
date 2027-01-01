import { useEffect, useState } from 'react'
import type { JSX } from 'react'

/**
 * 举牌（PRD §4.4 / F6）：约 160×60px，木牌/纸牌质感，轻微摇摆；
 * 文案 ≤20 字（含标点，由内容校验保证）；默认 8s 放下；
 * 深夜刷视频举牌每 ~2s 在牌面上原地更新一个数（1…10），共约 20s（由 countdown 驱动）。
 * 仅牌面接收鼠标（data-hit="sign"），不语音、不出气泡、不抢焦点。
 * 说明：新举牌请以 `key` 重新挂载（PetApp 按文本/次数 key），countdown 变化时计数从 from 重新开始。
 */
export interface SignCountdown {
  from: number
  to: number
  intervalMs: number
}

export interface SignBoardProps {
  text: string
  countdown?: SignCountdown | null
  onTap?: () => void
}

function CountdownBadge({ countdown }: { countdown: SignCountdown }): JSX.Element {
  const [count, setCount] = useState(countdown.from)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCount((current) => Math.min(countdown.to, current + 1))
    }, countdown.intervalMs)
    return () => window.clearInterval(timer)
  }, [countdown.from, countdown.to, countdown.intervalMs])

  return (
    <span className="gulu-sign__count" aria-hidden="true">
      {count}
    </span>
  )
}

export function SignBoard({ text, countdown = null, onTap }: SignBoardProps): JSX.Element {
  return (
    <button type="button" className="gulu-sign" data-hit="sign" onClick={onTap} aria-label={text}>
      {countdown && (
        <CountdownBadge
          key={`${countdown.from}-${countdown.to}-${countdown.intervalMs}`}
          countdown={countdown}
        />
      )}
      <span className="gulu-sign__text">{text}</span>
    </button>
  )
}
