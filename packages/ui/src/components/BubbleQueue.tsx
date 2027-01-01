import { useEffect, useMemo, useState } from 'react'
import type { JSX } from 'react'
import { BUBBLE_TYPING_STEP_MS, type BubbleSpec } from '@gulu/shared'
import { CapsuleButton } from './CapsuleButton'

/**
 * 气泡（PRD §4.4 / 实现方案 §3.6）：
 * - 最大宽 260px、圆角 18px、字号 14px、行高 1.6，--bubble 底 + --bubble-border 细描边 + 小尾巴；
 * - 180ms 上浮淡入（CSS）；逐字显示；停留时长由 CoreRuntime 控制（4s + 0.15s/字，上限 10s）；
 * - 同一时刻仅渲染 1 个气泡（队列与停留由 CoreRuntime 派发）；
 * - 仅按钮区接收鼠标（data-hit="bubble-button"），气泡本体不拦截点击（透明区域穿透）；
 * - 文字始终显示，等同字幕（语音可关闭且功能等价）。
 * 按 PRD 规则直接用 Intl.Segmenter 切分字素（不依赖 core）。
 */

export interface BubbleQueueProps {
  bubble: BubbleSpec | null
  reducedMotion?: boolean
  onAction?: (bubbleId: string, actionId: string) => void
  /** 气泡下方的小字（引导第 3 步免责声明等） */
  footnote?: string | null
}

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })

function toGraphemes(text: string): string[] {
  const result: string[] = []
  for (const segment of segmenter.segment(text)) result.push(segment.segment)
  return result
}

/** 单条气泡：按 bubble.id 重新挂载（key），逐字显示状态随之重置 */
function BubbleView({
  bubble,
  reducedMotion,
  onAction,
}: {
  bubble: BubbleSpec
  reducedMotion: boolean
  onAction?: (bubbleId: string, actionId: string) => void
}): JSX.Element {
  const graphemes = useMemo(() => toGraphemes(bubble.text), [bubble.text])
  const [visible, setVisible] = useState(() => (reducedMotion ? graphemes.length : 0))

  useEffect(() => {
    if (reducedMotion || visible >= graphemes.length) return
    const timer = window.setTimeout(() => {
      setVisible((count) => Math.min(graphemes.length, count + 1))
    }, BUBBLE_TYPING_STEP_MS)
    return () => window.clearTimeout(timer)
  }, [visible, graphemes.length, reducedMotion])

  return (
    <div
      className={`gulu-bubble gulu-bubble--${bubble.kind}`}
      role="status"
      aria-live="polite"
      aria-label={bubble.text}
    >
      <p className="gulu-bubble__text" aria-hidden="true">
        {graphemes.slice(0, visible).join('')}
      </p>
      {bubble.actions.length > 0 && (
        <div className="gulu-bubble__actions">
          {bubble.actions.map((action) => (
            <CapsuleButton
              key={action.id}
              data-hit="bubble-button"
              variant={action.style}
              onClick={() => onAction?.(bubble.id, action.id)}
            >
              {action.label}
            </CapsuleButton>
          ))}
        </div>
      )}
    </div>
  )
}

export function BubbleQueue({
  bubble,
  reducedMotion = false,
  onAction,
  footnote = null,
}: BubbleQueueProps): JSX.Element | null {
  if (!bubble && !footnote) return null

  return (
    <div className="gulu-bubble-anchor">
      {bubble && (
        <BubbleView
          key={bubble.id}
          bubble={bubble}
          reducedMotion={reducedMotion}
          onAction={onAction}
        />
      )}
      {footnote && <p className="gulu-bubble-footnote">{footnote}</p>}
    </div>
  )
}
