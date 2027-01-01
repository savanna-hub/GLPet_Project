import { useState } from 'react'
import type { JSX } from 'react'
import {
  EnumsFileSchema,
  PET_EXPRESSION_CODES,
  PetLinesFileSchema,
  type BubbleSpec,
  type OnboardingView,
  type PetExpression,
} from '@gulu/shared'
import enumsRaw from '@gulu/content/rules/enums.zh-CN.json'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import { PetSprite } from '../components/PetSprite'
import { CapsuleButton } from '../components/CapsuleButton'
import { BubbleQueue } from '../components/BubbleQueue'
import { ToastStack } from '../components/Toast'
import { SignBoard } from '../components/SignBoard'
import { QuickMenu } from '../components/QuickMenu'
import { InputPanel } from '../components/InputPanel'
import { OnboardingOptional } from '../components/Onboarding'

/**
 * 设计系统演示页（实现方案 §7.2 设计系统：「Storybook 或演示页核对视觉」）：
 * 展示 PetSprite 8 表情、CapsuleButton、Bubble、Toast、SignBoard、QuickMenu、InputPanel、
 * 首次引导可选步骤以及 PRD §4.5 Design Tokens 色板。
 * 被 apps/web-demo（以后的 F13 演示壳）与桌面端 ?mode=ui-demo 共用。
 */
const ENUMS = EnumsFileSchema.parse(enumsRaw)
const PET_LINES = PetLinesFileSchema.parse(petLinesRaw)

const EXPRESSION_BEHAVIOR: Record<
  PetExpression,
  'idle' | 'petted' | 'remind' | 'sleeping' | 'ignored' | 'dozing' | 'listening'
> = {
  idle: 'idle',
  happy: 'petted',
  comfort: 'idle',
  curious: 'listening',
  wronged: 'ignored',
  sleepy: 'dozing',
  sign: 'remind',
  sleeping: 'sleeping',
}

const SWATCHES: Array<{ name: string; value: string }> = [
  { name: '--cream', value: '#FFF9F0' },
  { name: '--bubble', value: '#FFFDF8' },
  { name: '--bubble-border', value: '#EADFCF' },
  { name: '--oat', value: '#F3E7D3' },
  { name: '--ink', value: '#4A3F35' },
  { name: '--ink-soft', value: '#7A6B5C' },
  { name: '--sage', value: '#A8BFA5' },
  { name: '--peach', value: '#F2B9A0' },
  { name: '--honey', value: '#F6D77A' },
  { name: '--night-bg', value: '#2E2822' },
  { name: '--night-text', value: '#EADFCF' },
]

const SAMPLE_BUBBLES: BubbleSpec[] = [
  { id: 'demo-1', kind: 'reply', text: '嗯，我听见了。今天辛苦了。', actions: [] },
  {
    id: 'demo-2',
    kind: 'reply',
    text: '别急，我在这儿。先跟我呼一口气？',
    actions: [
      { id: 'good', label: '好呀，呼三口气', style: 'primary' },
      { id: 'later', label: '先不用', style: 'secondary' },
    ],
  },
]

export function DesignDemo(): JSX.Element {
  const [bubbleIndex, setBubbleIndex] = useState(1)
  const bubble = SAMPLE_BUBBLES[bubbleIndex] ?? null
  const onboardingView: OnboardingView = { step: 4, totalSteps: 4, canSkip: true }
  const expressionLabels = ENUMS.enums['expression'] ?? {}

  return (
    <div className="design-demo">
      <header className="design-demo__header">
        <h1>咕噜 · 设计系统演示</h1>
        <p>
          200×200 SVG 8 表情 · PRD §4.4 组件规范 · PRD §4.5 Design Tokens · 所有文案来自
          packages/content
        </p>
      </header>

      <section className="design-demo__section">
        <h2>咕噜本体 · 8 表情（PetSprite）</h2>
        <div className="design-demo__grid design-demo__grid--expr">
          {PET_EXPRESSION_CODES.map((expression) => (
            <figure key={expression} className="design-demo__tile">
              <PetSprite
                expression={expression}
                behavior={EXPRESSION_BEHAVIOR[expression]}
                size={120}
              />
              <figcaption>
                {expressionLabels[expression] ?? expression}
                <span className="design-demo__code">{expression}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="design-demo__sizes">
          {[100, 140, 180].map((size) => (
            <figure key={size} className="design-demo__tile">
              <PetSprite expression="idle" behavior="idle" size={size} />
              <figcaption>{size}px</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="design-demo__section">
        <h2>胶囊按钮（高 32px / 圆角 16px）</h2>
        <div className="design-demo__row">
          <CapsuleButton variant="primary">好呀</CapsuleButton>
          <CapsuleButton variant="secondary">先不用</CapsuleButton>
          <CapsuleButton variant="primary" disabled>
            禁用
          </CapsuleButton>
          <CapsuleButton variant="secondary">知道啦</CapsuleButton>
        </div>
      </section>

      <section className="design-demo__section">
        <h2>气泡（最大宽 260px · 圆角 18px · 14px/1.6）</h2>
        <div className="design-demo__row">
          <CapsuleButton
            variant="secondary"
            onClick={() => setBubbleIndex((index) => (index + 1) % SAMPLE_BUBBLES.length)}
          >
            切换气泡示例
          </CapsuleButton>
        </div>
        <div className="design-demo__bubble-stage">
          <BubbleQueue bubble={bubble} />
        </div>
        <div className="design-demo__bubble-stage">
          <BubbleQueue
            bubble={{
              id: 'demo-3',
              kind: 'onboarding',
              text: PET_LINES.onboarding.steps[2]?.bubbles[0] ?? '',
              actions: [{ id: 'onboarding-ack', label: '知道啦', style: 'primary' }],
            }}
            footnote={PET_LINES.onboarding.disclaimer}
          />
        </div>
      </section>

      <section className="design-demo__section">
        <h2>举牌 / Toast / 快捷菜单 / 输入面板</h2>
        <div className="design-demo__grid design-demo__grid--widgets">
          <div className="design-demo__widget">
            <SignBoard text={PET_LINES.signBoard.lateNightText} />
            <div className="design-demo__caption">举牌（160×60）</div>
          </div>
          <div className="design-demo__widget">
            <SignBoard
              text={PET_LINES.signBoard.lateNightText}
              countdown={{ from: 1, to: 10, intervalMs: 2000 }}
            />
            <div className="design-demo__caption">深夜数数举牌</div>
          </div>
          <div className="design-demo__widget design-demo__widget--toast">
            <ToastStack items={[{ id: 1, text: PET_LINES.toast.micDenied }]} />
            <div className="design-demo__caption">Toast（≤240px，3 秒消失）</div>
          </div>
          <div className="design-demo__widget design-demo__widget--menu">
            <QuickMenu x={4} y={4} onAction={() => undefined} />
          </div>
          <div className="design-demo__widget design-demo__widget--input">
            <InputPanel onSend={() => undefined} onClose={() => undefined} />
          </div>
          <div className="design-demo__widget design-demo__widget--form">
            <OnboardingOptional
              view={onboardingView}
              onSave={() => undefined}
              onSkip={() => undefined}
            />
          </div>
        </div>
      </section>

      <section className="design-demo__section">
        <h2>Design Tokens（PRD §4.5）</h2>
        <div className="design-demo__swatches">
          {SWATCHES.map((swatch) => (
            <div key={swatch.name} className="design-demo__swatch">
              <span className="design-demo__swatch-chip" style={{ background: swatch.value }} />
              <span className="design-demo__swatch-name">{swatch.name}</span>
              <span className="design-demo__code">{swatch.value}</span>
            </div>
          ))}
        </div>
        <p className="design-demo__note">
          字体：标题 {`var(--font-display)`}（霞鹜文楷 + 系统回退）；正文 {`var(--font-body)`}
          （微软雅黑 / PingFang SC）。辅助文字 --ink-soft 在 --cream 上对比度约 4.9:1（≥4.5:1）。
        </p>
      </section>
    </div>
  )
}
