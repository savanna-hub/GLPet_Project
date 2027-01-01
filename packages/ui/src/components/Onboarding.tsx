import { useEffect, useRef, useState } from 'react'
import type { JSX, KeyboardEvent } from 'react'
import {
  NICKNAME_MAX_CHARS,
  PetLinesFileSchema,
  WEATHER_CITY_MAX_CHARS,
  type OnboardingData,
  type OnboardingView,
} from '@gulu/shared'
import petLinesRaw from '@gulu/content/lines/pet-lines.zh-CN.json'
import { CapsuleButton } from './CapsuleButton'

/**
 * 首次引导 F12（PRD F12）：
 * - 第 1–3 步气泡由 BubbleQueue 渲染（文案来自 pet-lines.onboarding.steps）；
 * - 第 3 步气泡下方一行免责声明（ONBOARDING_DISCLAIMER）；
 * - 第 4 步可选：称呼（≤8 字）/ 城市（≤20 字）+ [好啦] [先跳过]；
 * - **麦克风权限不在引导里申请**（首次真正「竖起耳朵」时再申请）。
 */
const ONB = PetLinesFileSchema.parse(petLinesRaw).onboarding

export const ONBOARDING_DISCLAIMER = ONB.disclaimer
export const ONBOARDING_ACK_LABEL = ONB.steps.find((step) => step.step === 3)?.ackLabel ?? ''

export interface OnboardingOptionalProps {
  view: OnboardingView
  onSave: (data: OnboardingData) => void
  onSkip: () => void
}

export function OnboardingOptional({
  view,
  onSave,
  onSkip,
}: OnboardingOptionalProps): JSX.Element | null {
  const [nickname, setNickname] = useState('')
  const [city, setCity] = useState('')
  const nicknameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (view.step === 4) nicknameRef.current?.focus()
  }, [view.step])

  if (view.step !== 4) return null

  const save = (): void => {
    onSave({ nickname: nickname.trim(), city: city.trim() })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      save()
    }
  }

  return (
    <section className="gulu-onboarding" data-hit="onboarding" aria-label={ONB.optional.title}>
      <h2 className="gulu-onboarding__title">{ONB.optional.title}</h2>
      <label className="gulu-onboarding__field">
        <span>{ONB.optional.nicknameLabel}</span>
        <input
          ref={nicknameRef}
          type="text"
          value={nickname}
          maxLength={NICKNAME_MAX_CHARS}
          placeholder={ONB.optional.nicknamePlaceholder}
          onChange={(event) => setNickname(event.target.value)}
          onKeyDown={handleKeyDown}
        />
      </label>
      <label className="gulu-onboarding__field">
        <span>{ONB.optional.cityLabel}</span>
        <input
          type="text"
          value={city}
          maxLength={WEATHER_CITY_MAX_CHARS}
          placeholder={ONB.optional.cityPlaceholder}
          onChange={(event) => setCity(event.target.value)}
          onKeyDown={handleKeyDown}
        />
      </label>
      <p className="gulu-onboarding__note">{ONB.disclaimer}</p>
      <div className="gulu-onboarding__actions">
        <CapsuleButton variant="primary" onClick={save}>
          {ONB.optional.save}
        </CapsuleButton>
        <CapsuleButton variant="secondary" onClick={onSkip}>
          {ONB.optional.skipLabel}
        </CapsuleButton>
      </div>
    </section>
  )
}
