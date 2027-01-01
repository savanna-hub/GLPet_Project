import { useEffect, useRef, useState } from 'react'
import type { FormEvent, JSX, KeyboardEvent } from 'react'
import { CHAT_INPUT_MAX_CHARS, INPUT_PANEL_MAX_LINES, PetLinesFileSchema } from '@gulu/shared'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import { CapsuleButton } from './CapsuleButton'

/**
 * 打字输入面板（PRD §4.4 / F2.6）：宽 240px、1–3 行自适应、回车发送、Esc 关闭、空内容不发送、
 * 中文输入法兼容（compositionstart/end + isComposing 时不发送）。
 * 打开时宿主把主窗临时设为可聚焦并 focus；关闭 / 失焦后恢复不抢焦点（实现方案 §3.8 第 8 步）。
 */
const INPUT_TEXT = PetLinesFileSchema.parse(petLinesRaw).input
const LINE_HEIGHT_PX = 20

export interface InputPanelProps {
  onSend: (text: string) => void
  onClose: () => void
}

export function InputPanel({ onSend, onClose }: InputPanelProps): JSX.Element {
  const [value, setValue] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const composingRef = useRef(false)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  const autoSize = (): void => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const maxHeight = LINE_HEIGHT_PX * INPUT_PANEL_MAX_LINES + 16
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`
  }

  const submit = (): void => {
    const text = value.trim()
    if (text.length === 0) return
    onSend(text.slice(0, CHAT_INPUT_MAX_CHARS))
    setValue('')
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    submit()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      if (composingRef.current || event.nativeEvent.isComposing) return
      event.preventDefault()
      submit()
    }
  }

  return (
    <form className="gulu-input" data-hit="input" onSubmit={handleSubmit}>
      <textarea
        ref={textareaRef}
        className="gulu-input__field"
        value={value}
        rows={1}
        // 输入法组合态由 composition 事件跟踪；maxLength 以字素上限宽松限制（服务端最终按 2000 字截断）
        maxLength={CHAT_INPUT_MAX_CHARS * 2}
        placeholder={INPUT_TEXT.placeholder}
        aria-label={INPUT_TEXT.placeholder}
        onChange={(event) => {
          setValue(event.target.value)
          autoSize()
        }}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
        }}
        onKeyDown={handleKeyDown}
      />
      <div className="gulu-input__actions">
        <CapsuleButton variant="primary" type="submit" disabled={value.trim().length === 0}>
          {INPUT_TEXT.send}
        </CapsuleButton>
        <CapsuleButton variant="secondary" onClick={onClose} aria-label={INPUT_TEXT.close}>
          ×
        </CapsuleButton>
      </div>
    </form>
  )
}
