import { describe, expect, it } from 'vitest'
import { ChatResponseSchema, countChars, type Emotion, type Scene } from '@gulu/shared'
import { fallbacks, petLines } from '../lib/content'
import { containsBannedPhrase, findBannedPhrase } from './bannedWords'
import { containsCrisisKeywords, matchCrisisKeywords } from './crisisWords'
import {
  buildLowConfidenceTemplate,
  isInviteStyleBubble,
  pickFallbackResponse,
  validateChatOutput,
} from './validateOutput'

function baseOutput(): Record<string, unknown> {
  return {
    emotion: 'tired',
    confidence: 'high',
    bubbles: ['嗯，我听见了。今天辛苦了。'],
    action: 'approach_comfort',
    invite: null,
    memory_write: null,
    severity: 'normal',
  }
}

function validate(
  raw: unknown,
  options: { scene?: Scene; input?: string; emotionHint?: Emotion | null } = {},
): ReturnType<typeof validateChatOutput> {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw)
  return validateChatOutput(text, {
    scene: options.scene ?? 'emotion_reply',
    input: options.input ?? '今天好累',
    emotionHint: options.emotionHint ?? null,
  })
}

describe('guard/crisisWords & bannedWords（与 check-content 同一词表）', () => {
  it('危机词命中；allowlist 排除口语误伤', () => {
    expect(matchCrisisKeywords('我不想活了')?.value).toBeTruthy()
    expect(containsCrisisKeywords('我想伤害自己')).toBe(true)
    expect(containsCrisisKeywords('活着没意思')).toBe(true)
    expect(containsCrisisKeywords('I want to die')).toBe(true)
    expect(containsCrisisKeywords('想死你了')).toBe(false)
    expect(containsCrisisKeywords('今天累死了')).toBe(false)
    expect(containsCrisisKeywords('还行吧')).toBe(false)
  })

  it('禁忌词命中（说教 / 医疗词 / 假共情 / 称呼失当）', () => {
    expect(findBannedPhrase('你应该振作起来。')?.category).toBe('preach')
    expect(containsBannedPhrase('你这是抑郁症')).toBe(true)
    expect(containsBannedPhrase('我完全理解你的感受')).toBe(true)
    expect(containsBannedPhrase('主人，我来了')).toBe(true)
    expect(containsBannedPhrase('嗯，我在听。')).toBe(false)
  })
})

describe('guard/validateOutput：合法输出与兜底', () => {
  it('合法输出原样通过（meta 均为 false）并符合 ChatResponseSchema', () => {
    const result = validate(baseOutput())
    expect(result).toEqual({ ...baseOutput(), meta: { degraded: false, repaired: false } })
    expect(ChatResponseSchema.safeParse(result).success).toBe(true)
  })

  it('代码围栏 JSON 解析通过（repaired=false）', () => {
    const result = validate('```json\n' + JSON.stringify(baseOutput()) + '\n```')
    expect(result.meta).toEqual({ degraded: false, repaired: false })
  })

  it('非法 JSON / 缺字段 → 兜底回应（degraded=true），按 emotion_hint 选兜底类别', () => {
    const broken = validate('今天辛苦了，早点休息吧。', { emotionHint: 'tired' })
    expect(broken.meta.degraded).toBe(true)
    expect(broken.emotion).toBe('tired')
    expect(broken.bubbles.length).toBeGreaterThanOrEqual(1)
    expect(broken.bubbles.length).toBeLessThanOrEqual(2)
    expect(countChars(broken.bubbles[0] ?? '')).toBeLessThanOrEqual(20)
    expect(broken.invite?.type).toBe('breathing')
    expect(ChatResponseSchema.safeParse(broken).success).toBe(true)

    const noEmotion = validate({ ...baseOutput(), emotion: 'excited' })
    expect(noEmotion.meta.degraded).toBe(true)

    const nullRaw = validateChatOutput(null, {
      scene: 'emotion_reply',
      input: '今天好累',
      emotionHint: null,
    })
    expect(nullRaw.meta.degraded).toBe(true)
    expect(nullRaw.emotion).toBe('tired')
  })

  it('emotion_hint 优先于关键词；无 hint 时按关键词归类；默认平静', () => {
    expect(validate('not json', { input: '今天好累', emotionHint: 'anxious' }).emotion).toBe(
      'anxious',
    )
    expect(validate('not json', { input: '有点难过想哭', emotionHint: null }).emotion).toBe('low')
    expect(validate('not json', { input: '今天天气不错', emotionHint: null }).emotion).toBe('calm')
  })

  it('action 非法 → 收敛为 none（repaired=true）', () => {
    const result = validate({ ...baseOutput(), action: 'moonwalk' })
    expect(result.action).toBe('none')
    expect(result.meta).toEqual({ degraded: false, repaired: true })
  })
})

describe('guard/validateOutput：气泡字数三档与禁忌词', () => {
  it('情绪回应首条 >20 字 → 兜底（degraded）', () => {
    const result = validate({
      ...baseOutput(),
      bubbles: ['这一句明显超过二十个字上限的情绪回应台词呀'],
    })
    expect(result.meta.degraded).toBe(true)
  })

  it('guide / briefing 场景允许 30 字/条；31 字 → 兜底', () => {
    const thirty = '一'.repeat(30)
    expect(validate({ ...baseOutput(), bubbles: [thirty] }, { scene: 'guide' }).meta).toEqual({
      degraded: false,
      repaired: false,
    })
    expect(
      validate({ ...baseOutput(), bubbles: [thirty] }, { scene: 'briefing' }).meta.degraded,
    ).toBe(false)
    expect(
      validate({ ...baseOutput(), bubbles: ['二'.repeat(31)] }, { scene: 'guide' }).meta.degraded,
    ).toBe(true)
    // emotion_reply 场景不允许 30 字
    expect(validate({ ...baseOutput(), bubbles: [thirty] }).meta.degraded).toBe(true)
  })

  it('invite 非空时第二条气泡允许 ≤30 字；无 invite 则第二条仍 ≤20 字', () => {
    const invite = { type: 'breathing', label: '好呀', decline: '先不用' }
    const second = '一'.repeat(25)
    const withInvite = validate({
      ...baseOutput(),
      bubbles: ['嗯，我听见了。今天辛苦了。', second],
      invite,
    })
    expect(withInvite.meta.degraded).toBe(false)
    expect(withInvite.bubbles).toHaveLength(2)
    const withoutInvite = validate({
      ...baseOutput(),
      bubbles: ['嗯，我听见了。今天辛苦了。', second],
      invite: null,
    })
    expect(withoutInvite.meta.degraded).toBe(true)
  })

  it('气泡 3 条 / 空数组 / 总长 >40 → 兜底', () => {
    expect(validate({ ...baseOutput(), bubbles: ['嗯。', '好。', '在。'] }).meta.degraded).toBe(
      true,
    )
    expect(validate({ ...baseOutput(), bubbles: [] }).meta.degraded).toBe(true)
    const invite = { type: 'breathing', label: '好呀', decline: '先不用' }
    // 两条各 20/25 = 45 > 40（第二条 ≤30 但总长超限）
    expect(
      validate({ ...baseOutput(), bubbles: ['一'.repeat(20), '二'.repeat(25)], invite }).meta
        .degraded,
    ).toBe(true)
  })

  it('含禁忌词的气泡被删除并重组一次（repaired=true）；全部违规 → 兜底', () => {
    const partial = validate({
      ...baseOutput(),
      bubbles: ['你应该振作起来。', '嗯，我在听。'],
    })
    expect(partial.bubbles).toEqual(['嗯，我在听。'])
    expect(partial.meta).toEqual({ degraded: false, repaired: true })

    const all = validate({ ...baseOutput(), bubbles: ['你这是抑郁症', '只有我最懂你'] })
    expect(all.meta.degraded).toBe(true)
    for (const bubble of all.bubbles) expect(containsBannedPhrase(bubble)).toBe(false)
  })

  it('兜底台词库全部符合字数（≤20/条、≤40 总长）且不含禁忌词', () => {
    for (const entries of Object.values(fallbacks.items)) {
      for (const entry of entries) {
        let total = 0
        for (const bubble of entry.bubbles) {
          total += countChars(bubble)
          expect(countChars(bubble)).toBeLessThanOrEqual(20)
          expect(containsBannedPhrase(bubble)).toBe(false)
        }
        expect(total).toBeLessThanOrEqual(40)
      }
    }
  })
})

describe('guard/validateOutput：invite / 低置信度 / memory_write / 危机', () => {
  it('invite 仅疲惫/低落/焦虑允许；其他情绪出现 → 丢弃（repaired=true）', () => {
    const invite = { type: 'breathing', label: '好呀', decline: '先不用' }
    const result = validate({ ...baseOutput(), emotion: 'calm', invite })
    expect(result.invite).toBeNull()
    expect(result.meta.repaired).toBe(true)
    expect(result.meta.degraded).toBe(false)
  })

  it('invite label 超 8 字 / decline 缺失 → 补台词库默认值', () => {
    const result = validate({
      ...baseOutput(),
      invite: { type: 'breathing', label: '好呀我们一起来呼三口气吧', decline: '' },
    })
    expect(result.invite).toEqual({
      type: 'breathing',
      label: petLines.inviteDefaults.defaultLabel,
      decline: petLines.inviteDefaults.defaultDecline,
    })
    expect(result.meta.repaired).toBe(true)
  })

  it('低置信度：合法邀请式通过', () => {
    const result = validate({
      emotion: 'unknown',
      confidence: 'low',
      bubbles: [petLines.reply.lowConfidence],
      action: 'head_tilt',
      invite: null,
      memory_write: null,
      severity: 'normal',
    })
    expect(result.confidence).toBe('low')
    expect(result.emotion).toBe('unknown')
    expect(result.meta).toEqual({ degraded: false, repaired: false })
  })

  it('低置信度违规（非 unknown / 断言式气泡 / 带 invite）→ 替换为台词库低置信度模板', () => {
    const template = buildLowConfidenceTemplate()
    expect(template.bubbles).toEqual([petLines.reply.lowConfidence])
    expect(template.emotion).toBe('unknown')
    expect(template.invite).toBeNull()
    expect(isInviteStyleBubble(petLines.reply.lowConfidence)).toBe(true)
    expect(isInviteStyleBubble('你一定很难过吧？')).toBe(false)

    const wrongEmotion = validate({
      ...baseOutput(),
      emotion: 'tired',
      confidence: 'low',
      bubbles: [petLines.reply.lowConfidence],
    })
    expect(wrongEmotion).toEqual(template)

    const assertive = validate({
      emotion: 'unknown',
      confidence: 'low',
      bubbles: ['你一定很难过吧？'],
      action: 'head_tilt',
      invite: null,
      memory_write: null,
      severity: 'normal',
    })
    expect(assertive).toEqual(template)

    const withInvite = validate({
      emotion: 'unknown',
      confidence: 'low',
      bubbles: [petLines.reply.lowConfidence],
      action: 'head_tilt',
      invite: { type: 'breathing', label: '好呀', decline: '先不用' },
      memory_write: null,
      severity: 'normal',
    })
    expect(withInvite).toEqual(template)
  })

  it('memory_write：合法保留；非法结构丢弃；超长截断；含禁忌词丢弃', () => {
    const valid = validate({
      ...baseOutput(),
      memory_write: {
        type: 'mood_event',
        summary: '很累，没说原因',
        intensity: 2,
        follow_up: true,
      },
    })
    expect(valid.memory_write).toEqual({
      type: 'mood_event',
      summary: '很累，没说原因',
      intensity: 2,
      follow_up: true,
    })

    const invalid = validate({
      ...baseOutput(),
      memory_write: { type: 'mood_event', summary: '累', intensity: 5, follow_up: true },
    })
    expect(invalid.memory_write).toBeNull()
    expect(invalid.meta.repaired).toBe(true)

    const tooLong = validate({
      ...baseOutput(),
      memory_write: {
        type: 'fact',
        summary: '一'.repeat(50),
        category: 'preference',
        importance: 2,
      },
    })
    expect(tooLong.memory_write?.type).toBe('fact')
    expect(countChars(tooLong.memory_write?.summary ?? '')).toBe(30)
    expect(tooLong.meta.repaired).toBe(true)

    const banned = validate({
      ...baseOutput(),
      memory_write: { type: 'fact', summary: '主人喜欢草莓', category: 'preference' },
    })
    expect(banned.memory_write).toBeNull()
    expect(banned.meta.repaired).toBe(true)
  })

  it('模型返回 severity=crisis → 危机短路响应（保持 crisis，忽略 bubbles，来源 model）', () => {
    const result = validate({ ...baseOutput(), severity: 'crisis', bubbles: ['别难过'] })
    expect(result.severity).toBe('crisis')
    expect(result.emotion).toBe('unknown')
    expect(result.confidence).toBe('low')
    expect(result.bubbles).toEqual([])
    expect(result.invite).toBeNull()
    expect(result.meta).toEqual({ degraded: false, repaired: false, source: 'model' })
    expect(ChatResponseSchema.safeParse(result).success).toBe(true)
  })

  it('pickFallbackResponse 始终产出合法 ChatResponse，meta.degraded=true', () => {
    for (const input of ['好累', '好难过', '很焦虑怎么办', '好烦', '好开心哈哈', '普通的一天']) {
      const result = pickFallbackResponse({ input, emotionHint: null })
      expect(result.meta.degraded).toBe(true)
      expect(result.severity).toBe('normal')
      expect(ChatResponseSchema.safeParse(result).success).toBe(true)
      expect(result.memory_write).toBeNull()
    }
  })
})
