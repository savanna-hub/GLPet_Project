import type { JSX } from 'react'

export type SpikePetMood = 'idle' | 'petted' | 'dragged' | 'listening'

/**
 * S1 预研占位形象（200×200 viewBox，默认显示 140px）。
 * 手绘涂鸦风软萌小奶猫：断线描边、大眼高光、腮红小胡须、花斑尾巴、小黄兜帽。
 * （参考图风格临摹的原创形象；正式 PetSprite 8 表情状态在 W1 F1 实现）
 */
export function SpikePet({ mood }: { mood: SpikePetMood }): JSX.Element {
  const sketch = 'gulu-sketch'
  const line = 'var(--pet-line)'
  return (
    <svg
      className={`spike-pet__svg spike-pet__svg--${mood}`}
      viewBox="0 0 200 200"
      role="img"
      aria-label="咕噜（S1 占位形象）"
    >
      {/* 毛茸茸花斑尾巴（轻轻摇） */}
      <g className="gulu-tail">
        <path
          className={sketch}
          d="M22 156 C14 136 28 118 48 120 C64 110 86 122 84 142 C88 160 72 176 54 172 C42 184 24 176 22 156 Z"
          fill="var(--pet-patch)"
          stroke={line}
          strokeWidth="5"
        />
        <path
          className={sketch}
          d="M24 162 C16 172 20 186 36 186 C50 186 56 174 50 164 C42 156 30 156 24 162 Z"
          fill="var(--pet-dark)"
          stroke={line}
          strokeWidth="5"
        />
      </g>

      {/* 小黄兜帽（右后方） */}
      <path
        className={sketch}
        d="M116 22 C142 12 172 26 184 56 C194 82 194 120 184 140 C172 158 148 160 136 144 C124 130 124 108 126 86 C128 60 122 40 116 22 Z"
        fill="var(--pet-hood)"
        stroke={line}
        strokeWidth="5"
      />

      {/* 圆滚滚的小身体 */}
      <path
        className={sketch}
        d="M58 126 C52 146 58 172 84 178 C106 184 134 180 142 160 C148 144 144 130 134 122 C112 112 74 114 58 126 Z"
        fill="var(--pet-body)"
        stroke={line}
        strokeWidth="5"
      />

      {/* 兜帽领口（横在胸前） */}
      <path
        className={sketch}
        d="M42 110 C60 136 118 144 156 118 C158 128 148 140 120 148 C88 156 54 142 40 120 Z"
        fill="var(--pet-hood)"
        stroke={line}
        strokeWidth="5"
      />

      {/* 小脚丫 */}
      <ellipse
        className={sketch}
        cx="82"
        cy="180"
        rx="12"
        ry="6.5"
        fill="var(--pet-body)"
        stroke={line}
        strokeWidth="4.5"
      />
      <ellipse
        className={sketch}
        cx="114"
        cy="180"
        rx="12"
        ry="6.5"
        fill="var(--pet-body)"
        stroke={line}
        strokeWidth="4.5"
      />

      {/* 大头 */}
      <path
        className={sketch}
        d="M62 50 C86 30 122 28 144 48 C160 62 166 92 154 116 C142 136 114 142 92 138 C68 136 46 122 40 100 C34 78 44 62 62 50 Z"
        fill="var(--pet-body)"
        stroke={line}
        strokeWidth="5"
      />

      {/* 左耳（深棕外耳 + 粉内耳） */}
      <g className="gulu-ear gulu-ear--left">
        <path
          className={sketch}
          d="M56 58 C44 38 46 18 60 14 C74 10 86 28 88 52 Z"
          fill="var(--pet-dark)"
          stroke={line}
          strokeWidth="5"
        />
        <path d="M62 48 C56 38 58 28 62 24 C68 22 76 34 78 46 Z" fill="var(--pet-ear-pink)" />
      </g>

      {/* 右侧兜帽上的棕色小耳朵（会轻轻晃） */}
      <g className="gulu-ear gulu-ear--right">
        <ellipse
          className={sketch}
          cx="164"
          cy="74"
          rx="17"
          ry="21"
          transform="rotate(18 164 74)"
          fill="var(--pet-dark)"
          stroke={line}
          strokeWidth="5"
        />
        <path
          d="M156 68 Q164 58 172 68"
          fill="none"
          stroke="var(--pet-line)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.75"
        />
      </g>

      {/* 左脸小绒毛 */}
      <g fill="none" stroke={line} strokeWidth="4.2" strokeLinecap="round">
        <path d="M52 54 L43 48" />
        <path d="M58 44 L51 35" />
      </g>

      {/* 额头小花斑 */}
      <path
        d="M94 52 C97 43 105 43 107 52 C113 60 111 76 104 81 C99 85 95 80 93 73 C89 65 90 58 94 52 Z"
        fill="var(--pet-patch)"
        opacity="0.9"
      />

      {/* 腮红 */}
      <ellipse cx="47" cy="110" rx="12" ry="6.5" fill="var(--pet-pink)" opacity="0.9" />
      <ellipse cx="153" cy="110" rx="12" ry="6.5" fill="var(--pet-pink)" opacity="0.9" />

      {/* 小胡须 */}
      <g fill="none" stroke={line} strokeWidth="3" strokeLinecap="round">
        <path d="M35 105 L26 102" />
        <path d="M33 112 L24 112" />
        <path d="M35 119 L27 122" />
        <path d="M165 105 L174 102" />
        <path d="M167 112 L176 112" />
        <path d="M165 119 L173 122" />
      </g>

      {/* 水汪汪大眼睛（会眨） */}
      <g className="spike-pet__eyes">
        <circle cx="74" cy="94" r="14.5" fill="var(--pet-line)" />
        <circle cx="126" cy="94" r="14.5" fill="var(--pet-line)" />
        <circle cx="79" cy="88.5" r="4.8" fill="var(--bubble)" />
        <circle cx="131" cy="88.5" r="4.8" fill="var(--bubble)" />
        <circle cx="69.5" cy="99" r="2" fill="var(--bubble)" opacity="0.9" />
        <circle cx="121.5" cy="99" r="2" fill="var(--bubble)" opacity="0.9" />
      </g>

      {/* 小鼻子 + 小嘴 */}
      <ellipse cx="100" cy="105" rx="3.6" ry="2.8" fill="var(--pet-dark)" />
      <path
        d="M100 108 L100 111.5"
        fill="none"
        stroke={line}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M100 111.5 Q96 115.5 92 112.5"
        fill="none"
        stroke={line}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M100 111.5 Q104 115.5 108 112.5"
        fill="none"
        stroke={line}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  )
}
