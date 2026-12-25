import type { JSX } from 'react'

export type SpikePetMood = 'idle' | 'petted' | 'dragged' | 'listening'

/**
 * S1 预研占位形象（200×200 viewBox，默认显示 140px）。
 * 三丽鸥风：干净粗线条、圆润极简轮廓、垂垂长耳朵、豆豆眼、小腮红、蝴蝶结。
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
      <ellipse cx="100" cy="190" rx="44" ry="6" fill="var(--ink)" opacity="0.08" />

      {/* 小毛球尾巴（轻轻摇） */}
      <g className="gulu-tail">
        <circle
          cx="136"
          cy="166"
          r="11"
          fill="var(--pet-body)"
          stroke="var(--pet-line)"
          strokeWidth="4.5"
        />
      </g>

      {/* 小身体 + 小手 + 小脚 */}
      <ellipse
        cx="100"
        cy="160"
        rx="38"
        ry="27"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      <ellipse
        cx="61"
        cy="158"
        rx="9"
        ry="12"
        transform="rotate(20 61 158)"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      <ellipse
        cx="139"
        cy="158"
        rx="9"
        ry="12"
        transform="rotate(-20 139 158)"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      <ellipse
        cx="80"
        cy="184"
        rx="13"
        ry="8"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />
      <ellipse
        cx="120"
        cy="184"
        rx="13"
        ry="8"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />

      {/* 垂垂的长耳朵（会偶尔抖一下） */}
      <g className="gulu-ear gulu-ear--left">
        <ellipse
          cx="36"
          cy="96"
          rx="17"
          ry="44"
          transform="rotate(32 36 96)"
          fill="var(--pet-body)"
          stroke="var(--pet-line)"
          strokeWidth="4.5"
        />
        <ellipse
          cx="36"
          cy="99"
          rx="8"
          ry="28"
          transform="rotate(32 36 99)"
          fill="var(--pet-ear)"
          opacity="0.8"
        />
      </g>
      <g className="gulu-ear gulu-ear--right">
        <ellipse
          cx="164"
          cy="96"
          rx="17"
          ry="44"
          transform="rotate(-32 164 96)"
          fill="var(--pet-body)"
          stroke="var(--pet-line)"
          strokeWidth="4.5"
        />
        <ellipse
          cx="164"
          cy="99"
          rx="8"
          ry="28"
          transform="rotate(-32 164 99)"
          fill="var(--pet-ear)"
          opacity="0.8"
        />
      </g>

      {/* 圆滚滚的大头 */}
      <ellipse
        cx="100"
        cy="100"
        rx="62"
        ry="56"
        fill="var(--pet-body)"
        stroke="var(--pet-line)"
        strokeWidth="4.5"
      />

      {/* 蝴蝶结（右耳根） */}
      <g>
        <ellipse
          cx="146"
          cy="58"
          rx="11"
          ry="7"
          transform="rotate(-24 146 58)"
          fill="var(--peach)"
          stroke="var(--pet-line)"
          strokeWidth="3.5"
        />
        <ellipse
          cx="163"
          cy="70"
          rx="11"
          ry="7"
          transform="rotate(36 163 70)"
          fill="var(--peach)"
          stroke="var(--pet-line)"
          strokeWidth="3.5"
        />
        <circle
          cx="154"
          cy="63"
          r="4.8"
          fill="var(--peach)"
          stroke="var(--pet-line)"
          strokeWidth="3.5"
        />
      </g>

      {/* 腮红 */}
      <ellipse cx="48" cy="118" rx="12" ry="6.5" fill="var(--pet-blush)" opacity="0.9" />
      <ellipse cx="152" cy="118" rx="12" ry="6.5" fill="var(--pet-blush)" opacity="0.9" />

      {/* 豆豆眼 + 高光（会眨） */}
      <g className="spike-pet__eyes">
        <ellipse cx="74" cy="102" rx="6.8" ry="9" fill="var(--ink)" />
        <ellipse cx="126" cy="102" rx="6.8" ry="9" fill="var(--ink)" />
        <circle cx="76.5" cy="98.5" r="2.4" fill="var(--bubble)" />
        <circle cx="128.5" cy="98.5" r="2.4" fill="var(--bubble)" />
      </g>

      {/* 小鼻子 + 小嘴 */}
      <ellipse cx="100" cy="112" rx="4.2" ry="3.2" fill="var(--ink)" />
      <path
        d="M100 115.5 Q95 121.5 90 118"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M100 115.5 Q105 121.5 110 118"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
