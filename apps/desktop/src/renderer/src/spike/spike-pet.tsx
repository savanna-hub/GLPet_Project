import type { JSX } from 'react'

export type SpikePetMood = 'idle' | 'petted' | 'dragged' | 'listening'

/**
 * S1 预研占位形象（200×200 viewBox，默认显示 140px）。
 * 正式 PetSprite 8 表情状态在 W1 F1 实现，这里只用于验证点击穿透 / 拖动。
 */
export function SpikePet({ mood }: { mood: SpikePetMood }): JSX.Element {
  return (
    <svg
      className={`spike-pet__svg spike-pet__svg--${mood}`}
      viewBox="0 0 200 200"
      role="img"
      aria-label="咕噜（S1 占位形象）"
    >
      {/* 耳朵 */}
      <path
        d="M56 78 C40 30 50 22 78 44 Z"
        fill="var(--oat)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M144 78 C160 30 150 22 122 44 Z"
        fill="var(--oat)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* 身体 */}
      <ellipse
        cx="100"
        cy="112"
        rx="78"
        ry="70"
        fill="var(--cream)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
      />
      {/* 脸颊 */}
      <ellipse cx="60" cy="124" rx="11" ry="6" fill="var(--peach)" opacity="0.65" />
      <ellipse cx="140" cy="124" rx="11" ry="6" fill="var(--peach)" opacity="0.65" />
      {/* 眼睛 */}
      <g className="spike-pet__eyes">
        <circle cx="76" cy="104" r="7.5" fill="var(--ink)" />
        <circle cx="124" cy="104" r="7.5" fill="var(--ink)" />
        <circle cx="78.5" cy="101.5" r="2.2" fill="var(--bubble)" />
        <circle cx="126.5" cy="101.5" r="2.2" fill="var(--bubble)" />
      </g>
      {/* 嘴 */}
      <path
        d="M91 122 Q100 132 109 122"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* 小脚 */}
      <ellipse
        cx="72"
        cy="178"
        rx="18"
        ry="9"
        fill="var(--oat)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
      />
      <ellipse
        cx="128"
        cy="178"
        rx="18"
        ry="9"
        fill="var(--oat)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
      />
    </svg>
  )
}
