import {
  NICKNAME_MAX_CHARS,
  WEATHER_CITY_MAX_CHARS,
  type ActionCode,
  type BedtimeCard,
  type CrisisCard,
  type FallbackCategory,
  type FallbackEntry,
  type GreetingSegment,
  type HighFrequencyItem,
  type OnboardingStepText,
} from '@gulu/shared'
import { countChars, truncateChars } from '../utils/charCount'
import { chance, pickOne, weightedPick } from '../utils/random'
import type { RandomPort } from '../ports'
import { contentBundle, type ContentBundle } from './bundle'

export function getActionMapping(
  code: ActionCode,
  bundle: ContentBundle = contentBundle,
): ContentBundle['actions']['actions'][number] {
  return bundle.actions.actions.find((item) => item.code === code) ?? bundle.actions.actions[0]!
}

/** 被摸台词（30% 概率冒一句，PRD F1） */
export function pickPettingLine(
  random: RandomPort,
  probability: number,
  bundle: ContentBundle = contentBundle,
): string | null {
  if (!chance(random, probability)) return null
  return pickOne(random, bundle.petLines.petting.lines) ?? null
}

/** 兜底回应（8 类，每类 ≥3 条；实现方案 §3.6） */
export function pickFallback(
  category: FallbackCategory,
  random: RandomPort,
  bundle: ContentBundle = contentBundle,
): FallbackEntry {
  const entries = bundle.fallbacks.items[category]
  const picked = pickOne(random, entries)
  if (picked) return picked
  return bundle.fallbacks.items.calm[0]!
}

/** 待机小动作（20–40 秒加权；PRD §4.6 / 实现方案 §3.4） */
export function pickIdleAction(
  random: RandomPort,
  bundle: ContentBundle = contentBundle,
): ContentBundle['petLines']['idleActions'][number] | undefined {
  return weightedPick(random, bundle.petLines.idleActions, (action) => action.weight)
}

/** 时段问候（05–11 早 / 11–14 中 / 14–18 下 / 18–23 晚 / 23–05 深夜） */
export function getGreetingSegment(
  hour: number,
  bundle: ContentBundle = contentBundle,
): GreetingSegment {
  const normalized = ((hour % 24) + 24) % 24
  const found = bundle.greetings.segments.find((segment) => {
    if (segment.startHour < segment.endHour) {
      return normalized >= segment.startHour && normalized < segment.endHour
    }
    return normalized >= segment.startHour || normalized < segment.endHour
  })
  return found ?? bundle.greetings.segments[0]!
}

export function getOnboardingStepText(
  step: 1 | 2 | 3,
  bundle: ContentBundle = contentBundle,
): OnboardingStepText {
  return (
    bundle.petLines.onboarding.steps.find((item) => item.step === step) ??
    bundle.petLines.onboarding.steps[0]!
  )
}

/** 危机支持卡片内容（文案来自 pet-lines.json，热线来自 hotlines.json；PRD F2.7） */
export function buildCrisisCard(bundle: ContentBundle = contentBundle): CrisisCard {
  return {
    title: bundle.petLines.crisis.title,
    lines: [...bundle.petLines.crisis.lines],
    hotlines: bundle.hotlines.items.map((item) => ({
      id: item.id,
      name: item.name,
      number: item.number,
      tel: item.tel,
      serviceHours: item.serviceHours,
    })),
    closeLabel: bundle.petLines.crisis.closeLabel,
  }
}

/** 睡前卡片（PRD F9；贪睡用尽后仅一个按钮由调用方裁剪 actions） */
export function buildBedtimeCard(
  allowSnooze: boolean,
  bundle: ContentBundle = contentBundle,
): BedtimeCard {
  const actions: BedtimeCard['actions'] = [
    { id: 'bedtime-sleep', label: bundle.petLines.bedtime.sleepButton, style: 'primary' },
  ]
  if (allowSnooze) {
    actions.push({
      id: 'bedtime-snooze',
      label: bundle.petLines.bedtime.snoozeButton,
      style: 'secondary',
    })
  }
  return {
    title: bundle.petLines.bedtime.title,
    body: bundle.petLines.bedtime.body,
    actions,
  }
}

/** 填写模板占位符（如 {days} / {summary}）；缺失值保持空串 */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = values[key]
    return value === undefined ? '' : String(value)
  })
}

/** 规范化称呼：去空白、最多 8 个字素（PRD F11） */
export function normalizeNickname(raw: string): string {
  return truncateChars(raw.trim(), NICKNAME_MAX_CHARS)
}

/** 规范化城市：去空白、最多 20 字（与 /api/weather 入参上限一致） */
export function normalizeCity(raw: string): string {
  return raw.trim().slice(0, WEATHER_CITY_MAX_CHARS)
}

/** 汇总所有「用户可见固定文案」集合（check-content 的禁忌词扫描范围与此同源） */
export function collectLineLibraryTexts(
  bundle: ContentBundle,
  source: 'all' | 'fallbacks' | 'greetings' | 'petLines' = 'all',
): Set<string> {
  const texts = new Set<string>()
  const add = (value: string): void => {
    texts.add(value)
  }
  if (source === 'all' || source === 'fallbacks') {
    for (const entries of Object.values(bundle.fallbacks.items)) {
      for (const entry of entries) for (const line of entry.bubbles) add(line)
    }
  }
  if (source === 'all' || source === 'greetings') {
    for (const segment of bundle.greetings.segments) add(segment.greeting)
    for (const blessing of bundle.greetings.blessings) add(blessing.text)
    for (const line of Object.values(bundle.greetings.briefing.weather)) add(line)
    add(bundle.greetings.briefing.weatherFallback)
    for (const line of bundle.greetings.briefing.shareTemplates) add(line)
    add(bundle.greetings.briefing.yesterdayFactTemplate)
    add(bundle.greetings.briefing.buttons.watch)
    add(bundle.greetings.briefing.buttons.later)
  }
  if (source === 'all' || source === 'petLines') {
    const p = bundle.petLines
    for (const line of p.petting.lines) add(line)
    add(p.inviteDefaults.defaultLabel)
    add(p.inviteDefaults.defaultDecline)
    add(p.quickMenu.title)
    for (const line of Object.values(p.quickMenu.items)) add(line)
    for (const line of Object.values(p.trayMenu)) add(line)
    add(p.input.placeholder)
    add(p.input.send)
    add(p.input.close)
    add(p.listening.title)
    add(p.listening.send)
    add(p.listening.cancel)
    for (const step of p.onboarding.steps) {
      for (const line of step.bubbles) add(line)
      if (step.ackLabel) add(step.ackLabel)
    }
    add(p.onboarding.disclaimer)
    add(p.onboarding.skip)
    const optional = p.onboarding.optional
    add(optional.title)
    add(optional.nicknameLabel)
    add(optional.nicknamePlaceholder)
    add(optional.cityLabel)
    add(optional.cityPlaceholder)
    add(optional.save)
    add(optional.skipLabel)
    add(p.onboarding.firstTalkHint)
    add(p.signBoard.lateNightText)
    add(p.signBoard.ackLine)
    for (const line of Object.values(p.toast)) add(line)
    add(p.reply.tooShort)
    add(p.reply.lowConfidence)
    add(p.reply.thinkingHum)
    add(p.companion.metDays)
    add(p.companion.summary)
    for (const line of Object.values(p.breathing)) add(line)
    for (const line of Object.values(p.bedtime)) add(line)
    add(p.watch.exitButton)
    add(p.crisis.title)
    for (const line of p.crisis.lines) add(line)
    add(p.crisis.closeLabel)
  }
  return texts
}

export function getHighFrequencyItem(
  id: string,
  bundle: ContentBundle = contentBundle,
): HighFrequencyItem | undefined {
  return bundle.highFrequency.items.find((item) => item.id === id)
}

/** 文本是否出现在台词库（high-frequency.json 校验用） */
export function textExistsInLineLibrary(
  text: string,
  bundle: ContentBundle = contentBundle,
): boolean {
  return collectLineLibraryTexts(bundle).has(text)
}

export type { OnboardingStepText }
export { countChars }
