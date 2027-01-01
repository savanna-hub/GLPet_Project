import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import {
  BLINK_DURATION_MS,
  BLINK_MAX_INTERVAL_MS,
  BLINK_MIN_INTERVAL_MS,
  type BehaviorState,
  type PetExpression,
} from '@gulu/shared'
import { randomInt } from '../utils/random'

/**
 * 咕噜本体 PetSprite —— 200×200 SVG，8 表情（PRD §4.4 / F1）：
 * idle 待机 / happy 开心 / comfort 安慰 / curious 好奇 / wronged 委屈 / sleepy 困 / sign 举牌 / sleeping 睡着。
 *
 * 动画全部走 CSS transform / opacity（≥55fps 性能预算）：
 * - 呼吸 4s 吸 6s 呼（10s 循环；打盹 / 睡着放缓）；
 * - 眨眼每 3–6 秒随机一次、每次 120ms（组件内定时器）；
 * - 耳朵微动（悬停）、视线跟随（外层通过 --eye-x / --eye-y 设置瞳孔偏移）；
 * - 小动作（打哈欠 / 伸懒腰 / 追尾巴 / 看窗外）与一次性动作（挥手 / 跳 / 转圈 / 歪头 / 贴贴等）
 *   由 PetApp 通过 motion / expression 传入，本组件只负责渲染与视觉。
 */

export interface PetSpriteProps {
  expression: PetExpression
  behavior: BehaviorState
  /** 动作类：挥手 / 跳 / 转圈 / 歪头 / 打哈欠 / 伸懒腰 / 追尾巴 / 看窗外 / 落地等（CSS class） */
  motion?: string | null
  /** 显示尺寸（100 / 140 / 180；陪看 110） */
  size: number
  reducedMotion?: boolean
  hovering?: boolean
}

type EyeStyle = 'normal' | 'curious' | 'happy' | 'comfort' | 'sleepy' | 'closed' | 'wronged'

const EXPRESSION_EYES: Record<PetExpression, EyeStyle> = {
  idle: 'normal',
  happy: 'happy',
  comfort: 'comfort',
  curious: 'curious',
  wronged: 'wronged',
  sleepy: 'sleepy',
  sign: 'happy',
  sleeping: 'closed',
}

const EYE_TRACKABLE: ReadonlySet<EyeStyle> = new Set(['normal', 'curious', 'wronged'])

function Pupils({ style }: { style: EyeStyle }): JSX.Element {
  if (style === 'normal') {
    return (
      <g className="gulu-pet-pupils">
        <ellipse cx="80" cy="98" rx="6.5" ry="8.5" fill="#4A3F35" />
        <ellipse cx="120" cy="98" rx="6.5" ry="8.5" fill="#4A3F35" />
        <circle cx="78" cy="95" r="2.2" fill="#FFFDF8" />
        <circle cx="118" cy="95" r="2.2" fill="#FFFDF8" />
      </g>
    )
  }
  if (style === 'curious') {
    return (
      <g className="gulu-pet-pupils">
        <ellipse cx="79" cy="97" rx="8" ry="10" fill="#4A3F35" />
        <ellipse cx="121" cy="97" rx="8" ry="10" fill="#4A3F35" />
        <circle cx="76.5" cy="93.5" r="2.8" fill="#FFFDF8" />
        <circle cx="118.5" cy="93.5" r="2.8" fill="#FFFDF8" />
        <circle cx="82" cy="101" r="1.4" fill="#FFFDF8" opacity="0.7" />
        <circle cx="124" cy="101" r="1.4" fill="#FFFDF8" opacity="0.7" />
      </g>
    )
  }
  if (style === 'wronged') {
    return (
      <g>
        <g className="gulu-pet-pupils">
          <ellipse cx="80" cy="99" rx="6.5" ry="8" fill="#4A3F35" />
          <ellipse cx="120" cy="99" rx="6.5" ry="8" fill="#4A3F35" />
          <circle cx="78" cy="96" r="2.4" fill="#FFFDF8" />
          <circle cx="118" cy="96" r="2.4" fill="#FFFDF8" />
          <circle cx="82" cy="102" r="1.3" fill="#FFFDF8" opacity="0.75" />
          <circle cx="122" cy="102" r="1.3" fill="#FFFDF8" opacity="0.75" />
        </g>
        {/* 委屈的小眉毛（内侧上挑） */}
        <path
          d="M 67 85 Q 74 80 82 84"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M 133 85 Q 126 80 118 84"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* 眼角泪珠 */}
        <path d="M 87 110 q 3.6 5.5 0 8.4 q -3.6 -2.9 0 -8.4 Z" fill="#CFE3EE" />
      </g>
    )
  }
  if (style === 'happy') {
    return (
      <g className="gulu-pet-eyes">
        <path
          d="M 70 101 Q 80 89 90 101"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M 110 101 Q 120 89 130 101"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>
    )
  }
  if (style === 'comfort') {
    return (
      <g className="gulu-pet-eyes">
        <path
          d="M 70 99 Q 80 91 90 99"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M 110 99 Q 120 91 130 99"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        {/* 柔和的眉毛 */}
        <path
          d="M 68 84 Q 76 81 83 85"
          fill="none"
          stroke="#7A6B5C"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M 132 84 Q 124 81 117 85"
          fill="none"
          stroke="#7A6B5C"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    )
  }
  if (style === 'sleepy') {
    return (
      <g className="gulu-pet-eyes">
        {/* 半合的眼皮：下半个深色半圆 */}
        <path d="M 71 98 Q 80 108 89 98 Z" fill="#4A3F35" />
        <path d="M 111 98 Q 120 108 129 98 Z" fill="#4A3F35" />
        <path
          d="M 70 97 L 90 97 M 110 97 L 130 97"
          stroke="#4A3F35"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </g>
    )
  }
  // closed：眨眼 / 睡着
  return (
    <g className="gulu-pet-eyes">
      <path
        d="M 71 99 Q 80 105 89 99"
        fill="none"
        stroke="#4A3F35"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M 111 99 Q 120 105 129 99"
        fill="none"
        stroke="#4A3F35"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </g>
  )
}

function Mouth({
  expression,
  talking,
}: {
  expression: PetExpression
  talking: boolean
}): JSX.Element {
  const className = `gulu-pet-mouth${talking ? ' gulu-pet-mouth--talking' : ''}`
  if (expression === 'happy') {
    return (
      <g className={className} style={{ transformOrigin: '100px 116px' }}>
        <path
          d="M 90 114 Q 100 129 110 114 Z"
          fill="#F2B9A0"
          stroke="#4A3F35"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </g>
    )
  }
  if (expression === 'comfort' || expression === 'sign') {
    return (
      <g className={className} style={{ transformOrigin: '100px 116px' }}>
        <path
          d="M 94 117 Q 100 122 106 117"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
    )
  }
  if (expression === 'curious') {
    return (
      <g className={className} style={{ transformOrigin: '100px 118px' }}>
        <ellipse
          cx="100"
          cy="118"
          rx="4.2"
          ry="5.2"
          fill="#F2B9A0"
          stroke="#4A3F35"
          strokeWidth="2.6"
        />
      </g>
    )
  }
  if (expression === 'wronged') {
    return (
      <g className={className} style={{ transformOrigin: '100px 118px' }}>
        <path
          d="M 93 120 Q 96.5 115 100 119 Q 103.5 123 107 118"
          fill="none"
          stroke="#4A3F35"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
    )
  }
  if (expression === 'sleepy') {
    return (
      <g className={className} style={{ transformOrigin: '100px 119px' }}>
        <ellipse
          cx="100"
          cy="119"
          rx="6"
          ry="7"
          fill="#F2B9A0"
          stroke="#4A3F35"
          strokeWidth="2.8"
        />
      </g>
    )
  }
  if (expression === 'sleeping') {
    return (
      <g className={className} style={{ transformOrigin: '100px 118px' }}>
        <ellipse cx="100" cy="118" rx="3.4" ry="3.8" fill="#E89B84" opacity="0.85" />
      </g>
    )
  }
  // idle：小猫嘴 ω
  return (
    <g className={className} style={{ transformOrigin: '100px 116px' }}>
      <path
        d="M 100 113 C 100 120 92 122 89 117 M 100 113 C 100 120 108 122 111 117"
        fill="none"
        stroke="#4A3F35"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  )
}

export function PetSprite({
  expression,
  behavior,
  motion,
  size,
  reducedMotion = false,
  hovering = false,
}: PetSpriteProps): JSX.Element {
  const [blink, setBlink] = useState(false)

  useEffect(() => {
    if (reducedMotion) return
    if (expression === 'sleeping' || expression === 'sleepy') return
    let cancelled = false
    let blinkTimer = 0
    let openTimer = 0
    const schedule = (): void => {
      blinkTimer = window.setTimeout(
        () => {
          if (cancelled) return
          setBlink(true)
          openTimer = window.setTimeout(() => {
            setBlink(false)
            if (!cancelled) schedule()
          }, BLINK_DURATION_MS)
        },
        randomInt(BLINK_MIN_INTERVAL_MS, BLINK_MAX_INTERVAL_MS),
      )
    }
    schedule()
    return () => {
      cancelled = true
      window.clearTimeout(blinkTimer)
      window.clearTimeout(openTimer)
    }
  }, [expression, reducedMotion])

  const baseEyes = EXPRESSION_EYES[expression]
  const eyeStyle: EyeStyle = blink && EYE_TRACKABLE.has(baseEyes) ? 'closed' : baseEyes
  const tracking = EYE_TRACKABLE.has(eyeStyle)

  const earsDroop = expression === 'wronged'
  const earsSleepy = expression === 'sleepy' || expression === 'sleeping'
  const earsPerk = expression === 'curious' || behavior === 'listening'

  const classes = [
    'gulu-pet-character',
    `gulu-pet-character--${behavior}`,
    `gulu-pet-character--expr-${expression}`,
    motion ? `gulu-pet-motion--${motion}` : '',
    reducedMotion ? 'gulu-pet-character--reduced' : '',
    hovering ? 'gulu-pet-character--hover' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" className="gulu-pet-svg" aria-hidden="true" focusable="false">
        <g className="gulu-pet-breathe">
          <g className="gulu-pet-painted">
            {/* 尾巴 */}
            <g className="gulu-pet-tail">
              <path
                d="M 138 160 C 168 158 180 130 164 110"
                fill="none"
                stroke="#4A3F35"
                strokeWidth="13"
                strokeLinecap="round"
              />
              <path
                d="M 138 160 C 168 158 180 130 164 110"
                fill="none"
                stroke="#FFFDF8"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
            </g>

            {/* 身体 */}
            <path
              d="M 62 178 C 56 148 70 124 100 124 C 130 124 144 148 138 178 C 128 188 72 188 62 178 Z"
              fill="#FFFDF8"
              stroke="#4A3F35"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <ellipse cx="100" cy="160" rx="24" ry="18" fill="#F9EFE0" />
            {/* 小脚丫 */}
            <ellipse
              cx="80"
              cy="184"
              rx="15"
              ry="8"
              fill="#FFFDF8"
              stroke="#4A3F35"
              strokeWidth="4"
            />
            <ellipse
              cx="120"
              cy="184"
              rx="15"
              ry="8"
              fill="#FFFDF8"
              stroke="#4A3F35"
              strokeWidth="4"
            />
            <path
              d="M 76 186 L 76 190 M 84 186 L 84 190 M 116 186 L 116 190 M 124 186 L 124 190"
              stroke="#7A6B5C"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* 头 */}
            <g className="gulu-pet-head">
              <g
                className={`gulu-pet-ear gulu-pet-ear--left${earsDroop ? ' is-droop' : ''}${earsSleepy ? ' is-sleepy' : ''}${earsPerk ? ' is-perk' : ''}`}
              >
                <path
                  d="M 56 68 C 46 44 48 27 57 23 C 67 23 83 35 91 54 Z"
                  fill="#FFFDF8"
                  stroke="#4A3F35"
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
                <path d="M 62 60 C 56 44 58 33 62 31 C 69 33 78 41 83 54 Z" fill="#F2B9A0" />
              </g>
              <g
                className={`gulu-pet-ear gulu-pet-ear--right${earsDroop ? ' is-droop' : ''}${earsSleepy ? ' is-sleepy' : ''}${earsPerk ? ' is-perk' : ''}`}
              >
                <path
                  d="M 144 68 C 154 44 152 27 143 23 C 133 23 117 35 109 54 Z"
                  fill="#FFFDF8"
                  stroke="#4A3F35"
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
                <path d="M 138 60 C 144 44 142 33 138 31 C 131 33 122 41 117 54 Z" fill="#F2B9A0" />
              </g>

              <ellipse
                cx="100"
                cy="96"
                rx="56"
                ry="50"
                fill="#FFFDF8"
                stroke="#4A3F35"
                strokeWidth="4"
              />
              {/* 额头小奶猫纹 */}
              <path
                d="M 92 55 L 90 65 M 100 53 L 100 64 M 108 55 L 110 65"
                stroke="#E7D5BC"
                strokeWidth="3"
                strokeLinecap="round"
              />

              {/* 腮红 */}
              <ellipse
                cx="66"
                cy="116"
                rx="10"
                ry="6"
                fill="#F2B9A0"
                opacity={expression === 'happy' || expression === 'comfort' ? 0.62 : 0.42}
              />
              <ellipse
                cx="134"
                cy="116"
                rx="10"
                ry="6"
                fill="#F2B9A0"
                opacity={expression === 'happy' || expression === 'comfort' ? 0.62 : 0.42}
              />

              {/* 眼睛（视线跟随：外层通过 --eye-x / --eye-y 设置偏移） */}
              <g
                className="gulu-pet-eyes-anchor"
                style={
                  tracking
                    ? { transform: 'translate(var(--eye-x, 0px), var(--eye-y, 0px))' }
                    : undefined
                }
              >
                <Pupils style={eyeStyle} />
              </g>

              {/* 鼻子 */}
              <path
                d="M 95 108 Q 100 106 105 108 Q 102 113 100 113 Q 98 113 95 108 Z"
                fill="#E89B84"
                stroke="#4A3F35"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <Mouth expression={expression} talking={behavior === 'speaking'} />

              {/* 胡须 */}
              <path
                d="M 58 108 L 36 104 M 58 114 L 36 118 M 142 108 L 164 104 M 142 114 L 164 118"
                stroke="#7A6B5C"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.75"
              />

              {/* 睡着的小 z */}
              {expression === 'sleeping' && (
                <g
                  className="gulu-pet-zzz"
                  fill="none"
                  stroke="#A8BFA5"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M 150 62 h 10 l -10 12 h 10" />
                  <path d="M 164 42 h 8 l -8 10 h 8" />
                </g>
              )}
            </g>

            {/* 举牌表情：小木牌 + 两只爪子 */}
            {expression === 'sign' && (
              <g className="gulu-pet-sign">
                <rect
                  x="52"
                  y="132"
                  width="96"
                  height="46"
                  rx="10"
                  fill="#F6D77A"
                  stroke="#4A3F35"
                  strokeWidth="4"
                />
                <path
                  d="M 66 150 L 134 150 M 66 162 L 116 162"
                  stroke="#4A3F35"
                  strokeWidth="3"
                  strokeLinecap="round"
                  opacity="0.38"
                />
                <ellipse
                  cx="62"
                  cy="138"
                  rx="11"
                  ry="8"
                  fill="#FFFDF8"
                  stroke="#4A3F35"
                  strokeWidth="4"
                />
                <ellipse
                  cx="138"
                  cy="138"
                  rx="11"
                  ry="8"
                  fill="#FFFDF8"
                  stroke="#4A3F35"
                  strokeWidth="4"
                />
              </g>
            )}

            {/* 倾听状态：耳朵竖起时的小耳机弧线（强化"竖起耳朵"形态） */}
            {behavior === 'listening' && (
              <g
                className="gulu-pet-listening-mark"
                fill="none"
                stroke="#A8BFA5"
                strokeWidth="3"
                strokeLinecap="round"
              >
                <path d="M 46 68 Q 40 96 46 124" />
                <path d="M 154 68 Q 160 96 154 124" />
              </g>
            )}

            {/* 被摸的开心小星星 */}
            {(expression === 'happy' || behavior === 'petted') && (
              <g className="gulu-pet-sparkle" fill="#F6D77A">
                <path d="M 34 48 l 3 7 l 7 3 l -7 3 l -3 7 l -3 -7 l -7 -3 l 7 -3 Z" />
                <path d="M 170 54 l 2.4 5.6 l 5.6 2.4 l -5.6 2.4 l -2.4 5.6 l -2.4 -5.6 l -5.6 -2.4 l 5.6 -2.4 Z" />
              </g>
            )}
          </g>
        </g>
      </svg>
    </div>
  )
}
