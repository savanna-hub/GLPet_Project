import type { JSX } from 'react'

export type SpikePetMood = 'idle' | 'petted' | 'dragged' | 'listening'

/**
 * S1 预研占位形象（200×200 viewBox，默认显示 140px）。
 * 软萌小动物造型：长耳朵（会抖）、毛茸茸尾巴（会摇）、小爪子、胡须、大眼高光、腮红、呆毛，会眨眼。
 * 正式 PetSprite 8 表情状态在 W1 F1 实现。
 */
export function SpikePet({ mood }: { mood: SpikePetMood }): JSX.Element {
  return (
    <svg
      className={`spike-pet__svg spike-pet__svg--${mood}`}
      viewBox="0 0 200 200"
      role="img"
      aria-label="咕噜（S1 占位形象）"
    >
      {/* 地面小影子 */}
      <ellipse cx="100" cy="189" rx="46" ry="6" fill="var(--ink)" opacity="0.08" />

      {/* 毛茸茸的尾巴（轻轻摇） */}
      <g className="gulu-tail">
        <path
          d="M148 150 C164 134 186 138 185 153 C192 163 180 175 165 170 C156 179 141 173 144 160 Z"
          fill="var(--oat)"
          stroke="var(--bubble-border)"
          strokeWidth="4"
          strokeLinejoin="round"
        />
      </g>

      {/* 长耳朵（时不时抖一下） */}
      <g className="gulu-ear gulu-ear--left">
        <path
          d="M64 78 C50 52 46 22 60 14 C74 8 86 32 88 64 Z"
          fill="var(--oat)"
          stroke="var(--bubble-border)"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M67 66 C59 48 57 28 64 22 C71 19 79 36 81 58 Z"
          fill="var(--peach)"
          opacity="0.8"
        />
      </g>
      <g className="gulu-ear gulu-ear--right">
        <path
          d="M136 78 C150 52 154 22 140 14 C126 8 114 32 112 64 Z"
          fill="var(--oat)"
          stroke="var(--bubble-border)"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M133 66 C141 48 143 28 136 22 C129 19 121 36 119 58 Z"
          fill="var(--peach)"
          opacity="0.8"
        />
      </g>

      {/* 圆滚滚的身体 */}
      <ellipse
        cx="100"
        cy="120"
        rx="72"
        ry="62"
        fill="var(--cream)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
      />
      {/* 头顶小呆毛 */}
      <path
        d="M97 59 Q91 44 101 41 Q112 41 108 54"
        fill="none"
        stroke="var(--bubble-border)"
        strokeWidth="4"
        strokeLinecap="round"
      />

      {/* 小肚子 */}
      <ellipse cx="100" cy="148" rx="40" ry="28" fill="var(--bubble)" opacity="0.95" />

      {/* 小爪子 */}
      <ellipse
        cx="44"
        cy="143"
        rx="11"
        ry="14"
        fill="var(--cream)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
        transform="rotate(24 44 143)"
      />
      <ellipse
        cx="156"
        cy="143"
        rx="11"
        ry="14"
        fill="var(--cream)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
        transform="rotate(-24 156 143)"
      />

      {/* 小脚丫 */}
      <ellipse
        cx="72"
        cy="180"
        rx="18"
        ry="9.5"
        fill="var(--oat)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
      />
      <ellipse
        cx="128"
        cy="180"
        rx="18"
        ry="9.5"
        fill="var(--oat)"
        stroke="var(--bubble-border)"
        strokeWidth="4"
      />

      {/* 嘴套 */}
      <ellipse cx="100" cy="126" rx="17" ry="11" fill="var(--bubble)" opacity="0.92" />

      {/* 腮红 */}
      <ellipse cx="52" cy="132" rx="12" ry="6.5" fill="var(--peach)" opacity="0.7" />
      <ellipse cx="148" cy="132" rx="12" ry="6.5" fill="var(--peach)" opacity="0.7" />

      {/* 小胡须 */}
      <g stroke="var(--ink-soft)" strokeWidth="2.2" strokeLinecap="round" opacity="0.6">
        <path d="M52 122 L30 116" />
        <path d="M50 133 L28 138" />
        <path d="M148 122 L170 116" />
        <path d="M150 133 L172 138" />
      </g>

      {/* 大眼睛（会眨，带高光） */}
      <g className="spike-pet__eyes">
        <circle cx="74" cy="110" r="10" fill="var(--ink)" />
        <circle cx="126" cy="110" r="10" fill="var(--ink)" />
        <circle cx="77.5" cy="106.5" r="3.4" fill="var(--bubble)" />
        <circle cx="129.5" cy="106.5" r="3.4" fill="var(--bubble)" />
        <circle cx="70.5" cy="113.5" r="1.6" fill="var(--bubble)" opacity="0.85" />
        <circle cx="122.5" cy="113.5" r="1.6" fill="var(--bubble)" opacity="0.85" />
      </g>

      {/* 小鼻子 + ω 嘴 */}
      <ellipse cx="100" cy="122" rx="4.6" ry="3.4" fill="var(--ink)" />
      <path
        d="M100 125.5 Q94.5 132.5 88 128"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M100 125.5 Q105.5 132.5 112 128"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  )
}
