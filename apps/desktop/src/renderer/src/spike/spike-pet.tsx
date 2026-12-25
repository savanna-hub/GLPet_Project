import type { JSX } from 'react'

export type SpikePetMood = 'idle' | 'petted' | 'dragged' | 'listening'

/**
 * S1 预研占位形象（200×200 viewBox，默认显示 140px）。
 * 软糯小奶狗 / 团子风：大头、圆身体、下垂软耳朵、大眼睛高光、腮红、小尾巴，会眨眼/抖耳/摇尾。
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
      <ellipse cx="100" cy="189" rx="50" ry="6.5" fill="var(--ink)" opacity="0.08" />

      {/* 毛茸茸小尾巴（轻轻摇） */}
      <g className="gulu-tail">
        <circle
          cx="149"
          cy="158"
          r="15"
          fill="var(--pet-body)"
          stroke="var(--pet-line)"
          strokeWidth="4.5"
        />
        <path
          d="M143 152 Q149 148 155 152"
          fill="none"
          stroke="var(--pet-line)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.5"
        />
      </g>

      {/* 圆滚滚的身体 */}
      <ellipse
        cx="100"
        cy="160"
        rx="46"
        ry="29"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      {/* 小脚丫 */}
      <ellipse
        cx="76"
        cy="186"
        rx="16"
        ry="8.5"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      <ellipse
        cx="124"
        cy="186"
        rx="16"
        ry="8.5"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />

      {/* 大头 */}
      <ellipse
        cx="100"
        cy="104"
        rx="70"
        ry="58"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      {/* 头顶小绒毛 */}
      <path
        d="M88 50 Q93 36 103 42 Q109 31 119 40 Q128 36 127 48"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* 垂下来的软耳朵 */}
      <g className="gulu-ear gulu-ear--left">
        <ellipse
          cx="38"
          cy="96"
          rx="16"
          ry="31"
          transform="rotate(16 38 96)"
          fill="var(--pet-body)"
          stroke="var(--pet-line)"
          strokeWidth="4.5"
        />
        <ellipse
          cx="39"
          cy="99"
          rx="8"
          ry="20"
          transform="rotate(16 39 99)"
          fill="var(--pet-ear)"
          opacity="0.75"
        />
      </g>
      <g className="gulu-ear gulu-ear--right">
        <ellipse
          cx="162"
          cy="96"
          rx="16"
          ry="31"
          transform="rotate(-16 162 96)"
          fill="var(--pet-body)"
          stroke="var(--pet-line)"
          strokeWidth="4.5"
        />
        <ellipse
          cx="161"
          cy="99"
          rx="8"
          ry="20"
          transform="rotate(-16 161 99)"
          fill="var(--pet-ear)"
          opacity="0.75"
        />
      </g>

      {/* 腮红 */}
      <ellipse cx="52" cy="120" rx="13" ry="7" fill="var(--pet-blush)" opacity="0.6" />
      <ellipse cx="148" cy="120" rx="13" ry="7" fill="var(--pet-blush)" opacity="0.6" />

      {/* 大眼睛（会眨，带高光） */}
      <g className="spike-pet__eyes">
        <circle cx="73" cy="100" r="10.5" fill="var(--ink)" />
        <circle cx="127" cy="100" r="10.5" fill="var(--ink)" />
        <circle cx="76.8" cy="96.2" r="3.8" fill="var(--bubble)" />
        <circle cx="130.8" cy="96.2" r="3.8" fill="var(--bubble)" />
        <circle cx="69.4" cy="103.2" r="1.7" fill="var(--bubble)" opacity="0.9" />
        <circle cx="123.4" cy="103.2" r="1.7" fill="var(--bubble)" opacity="0.9" />
      </g>

      {/* 小鼻子 + ω 嘴 */}
      <ellipse cx="100" cy="112.5" rx="4.8" ry="3.6" fill="var(--ink)" />
      <path
        d="M100 116.5 Q94 124 88 119.5"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M100 116.5 Q106 124 112 119.5"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  )
}
