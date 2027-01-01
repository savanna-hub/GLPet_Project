import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACTION_CODES,
  ActionsFileSchema,
  BannedPhrasesFileSchema,
  BILIBILI_CACHE_TTL_MS,
  BilibiliFilterFileSchema,
  CONTENT_ENUM_SOURCES,
  CrisisKeywordsFileSchema,
  DND_DEFAULT_END,
  DND_DEFAULT_START,
  EnumsFileSchema,
  FALLBACK_CATEGORY_LIST,
  FALLBACK_CATEGORY_CODES,
  FallbacksFileSchema,
  FOLLOW_UP_DELAY_AFTER_BRIEFING_MS,
  FOLLOW_UP_DELAY_HOURS,
  FOLLOW_UP_EARLIEST_HOUR,
  FOLLOW_UP_EXPIRE_HOURS,
  FOLLOW_UP_LATEST_HOUR,
  FOREGROUND_SWITCH_TOLERANCE_MS,
  ForegroundRulesFileSchema,
  GreetingsFileSchema,
  HighFrequencyFileSchema,
  HotlinesFileSchema,
  LATE_NIGHT_END_HOUR,
  LATE_NIGHT_MAX_PER_NIGHT,
  LATE_NIGHT_MIN_INTERVAL_MS,
  LATE_NIGHT_START_HOUR,
  LATE_NIGHT_VIDEO_CONTINUOUS_MS,
  PET_EXPRESSION_CODES,
  PetLinesFileSchema,
  ProactiveRulesFileSchema,
  PROACTIVE_IGNORE_DOWNGRADE_COUNT,
  PROACTIVE_RHYTHM_QUOTA,
  QUIET_HOURS_MS,
  SEDENTARY_CONTINUOUS_MS,
  SEDENTARY_DAILY_MAX,
  SEDENTARY_MIN_INTERVAL_MS,
  SHOWN_VIDEOS_RETENTION_DAYS,
  SIGN_BOARD_MAX_CHARS,
  USER_ACTIVE_IDLE_MAX_SEC,
} from '@gulu/shared'
import type { z } from 'zod'

/**
 * 内容包校验（实现方案 §3.12 / §7.7；PRD F1 / F12）：
 * - 全部 JSON Schema 校验；
 * - 8 类兜底齐全且每类 ≥3 条、字数三档（情绪回应 ≤20 字/条、总长 ≤40、1–2 条）；
 * - 引导气泡 ≤30 字、被摸台词 ≤20、举牌 ≤20；
 * - 全部用户可见固定文案过禁忌词；
 * - 动作映射覆盖全部 action 枚举、表情属于 8 表情；
 * - enums.zh-CN 覆盖全部枚举 code；
 * - high-frequency 的 text 均在台词库中存在且 ≤60 字；
 * - 热线字段完整（未人工核实时给出 warning）；
 * - Prompt 版本号存在且文件匹配；
 * - proactive-rules / bilibili-filter / foreground-rules 的关键数值与 shared constants 一致；
 * - 危机词表正则可编译，并做正/负样例自检（allowlist 生效）。
 */

export interface ContentCheckIssue {
  level: 'error' | 'warning'
  file: string
  message: string
}

export interface ContentCheckReport {
  ok: boolean
  checkedFiles: string[]
  stats: {
    fallbackCategories: number
    fallbackEntries: number
    lineTexts: number
    highFrequencyItems: number
    hotlineCount: number
  }
  issues: ContentCheckIssue[]
}

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })

export function countGraphemes(text: string): number {
  let count = 0
  for (const _segment of segmenter.segment(text)) count += 1
  return count
}

const SKIP_KEYS = new Set([
  'id',
  'version',
  'locale',
  'note',
  'weight',
  'startHour',
  'endHour',
  'expression',
  'motion',
  'rate',
  'step',
])

function collectStrings(value: unknown, out: string[], key?: string): void {
  if (typeof value === 'string') {
    if (key === undefined || !SKIP_KEYS.has(key)) out.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out)
    return
  }
  if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) collectStrings(v, out, k)
  }
}

interface CompiledPattern {
  type: 'keyword' | 'regex'
  value: string
  regex?: RegExp
}

function compilePatterns(
  patterns: Array<{ type: 'keyword' | 'regex'; value: string }>,
  file: string,
  label: string,
  issues: ContentCheckIssue[],
): CompiledPattern[] {
  const compiled: CompiledPattern[] = []
  for (const pattern of patterns) {
    if (pattern.type === 'regex') {
      try {
        compiled.push({ ...pattern, regex: new RegExp(pattern.value, 'i') })
      } catch {
        issues.push({
          level: 'error',
          file,
          message: `${label} 的正则无法编译：${pattern.value}`,
        })
      }
    } else {
      compiled.push({ ...pattern })
    }
  }
  return compiled
}

function patternMatches(text: string, pattern: CompiledPattern, allowlist: string[] = []): boolean {
  if (allowlist.some((item) => text.includes(item))) return false
  if (pattern.type === 'regex') return pattern.regex ? pattern.regex.test(text) : false
  return text.includes(pattern.value)
}

export function runContentChecks(repoRoot: string): ContentCheckReport {
  const contentDir = join(repoRoot, 'packages', 'content')
  const issues: ContentCheckIssue[] = []
  const checkedFiles: string[] = []
  const add = (level: 'error' | 'warning', file: string, message: string): void => {
    issues.push({ level, file, message })
  }

  const readJson = (rel: string): unknown | null => {
    const full = join(contentDir, rel)
    checkedFiles.push(rel)
    try {
      return JSON.parse(readFileSync(full, 'utf8')) as unknown
    } catch (error) {
      add('error', rel, `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`)
      return null
    }
  }

  const readText = (rel: string): string | null => {
    const full = join(contentDir, rel)
    checkedFiles.push(rel)
    try {
      return readFileSync(full, 'utf8')
    } catch {
      add('error', rel, '文件不存在或无法读取')
      return null
    }
  }

  const parseWith = <T>(schema: z.ZodType<T>, data: unknown, rel: string): T | null => {
    if (data === null) return null
    const parsed = schema.safeParse(data)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        add('error', rel, `Schema 校验失败：${issue.path.join('.') || '(root)'} ${issue.message}`)
      }
      return null
    }
    return parsed.data
  }

  // ---- 读取并 Schema 校验 ----
  const fallbacks = parseWith(
    FallbacksFileSchema,
    readJson('lines/fallbacks.zh-CN.json'),
    'lines/fallbacks.zh-CN.json',
  )
  const greetings = parseWith(
    GreetingsFileSchema,
    readJson('lines/greetings.zh-CN.json'),
    'lines/greetings.zh-CN.json',
  )
  const petLines = parseWith(
    PetLinesFileSchema,
    readJson('lines/pet-lines.zh-CN.json'),
    'lines/pet-lines.zh-CN.json',
  )
  const highFrequency = parseWith(
    HighFrequencyFileSchema,
    readJson('lines/high-frequency.json'),
    'lines/high-frequency.json',
  )
  const actions = parseWith(ActionsFileSchema, readJson('rules/actions.json'), 'rules/actions.json')
  const banned = parseWith(
    BannedPhrasesFileSchema,
    readJson('rules/banned-phrases.json'),
    'rules/banned-phrases.json',
  )
  const crisis = parseWith(
    CrisisKeywordsFileSchema,
    readJson('rules/crisis-keywords.json'),
    'rules/crisis-keywords.json',
  )
  const hotlines = parseWith(
    HotlinesFileSchema,
    readJson('rules/hotlines.json'),
    'rules/hotlines.json',
  )
  const enums = parseWith(
    EnumsFileSchema,
    readJson('rules/enums.zh-CN.json'),
    'rules/enums.zh-CN.json',
  )
  const proactive = parseWith(
    ProactiveRulesFileSchema,
    readJson('rules/proactive-rules.json'),
    'rules/proactive-rules.json',
  )
  const foreground = parseWith(
    ForegroundRulesFileSchema,
    readJson('rules/foreground-rules.json'),
    'rules/foreground-rules.json',
  )
  const bilibili = parseWith(
    BilibiliFilterFileSchema,
    readJson('rules/bilibili-filter.json'),
    'rules/bilibili-filter.json',
  )

  // ---- 动作映射 ----
  const actionCodes = new Set<string>(actions?.actions.map((a) => a.code) ?? [])
  if (actions) {
    for (const code of ACTION_CODES) {
      if (!actionCodes.has(code)) {
        add('error', 'rules/actions.json', `缺少动作枚举映射：${code}`)
      }
    }
    for (const expression of PET_EXPRESSION_CODES) {
      if (!actions.expressions.includes(expression)) {
        add('error', 'rules/actions.json', `expressions 缺少表情：${expression}`)
      }
    }
    for (const item of actions.actions) {
      if (!PET_EXPRESSION_CODES.includes(item.expression)) {
        add(
          'error',
          'rules/actions.json',
          `动作 ${item.code} 的 expression 非法：${item.expression}`,
        )
      }
    }
  }

  // ---- 8 类兜底 ----
  let fallbackCategories = 0
  let fallbackEntries = 0
  if (fallbacks) {
    const fallbackIds = new Set<string>()
    for (const category of FALLBACK_CATEGORY_LIST) {
      const entries = fallbacks.items[category]
      if (!entries) {
        add('error', 'lines/fallbacks.zh-CN.json', `缺少兜底类别：${category}`)
        continue
      }
      fallbackCategories += 1
      if (entries.length < 3) {
        add(
          'error',
          'lines/fallbacks.zh-CN.json',
          `兜底类别 ${category} 少于 3 条（当前 ${entries.length}）`,
        )
      }
      for (const entry of entries) {
        fallbackEntries += 1
        if (fallbackIds.has(entry.id)) {
          add('error', 'lines/fallbacks.zh-CN.json', `兜底 id 重复：${entry.id}`)
        }
        fallbackIds.add(entry.id)
        if (entry.bubbles.length < 1 || entry.bubbles.length > 2 || entry.bubbles.length > 2) {
          add('error', 'lines/fallbacks.zh-CN.json', `${entry.id} 气泡数量必须为 1–2`)
        }
        let total = 0
        for (const bubble of entry.bubbles) {
          const len = countGraphemes(bubble)
          total += len
          if (len > 20) {
            add(
              'error',
              'lines/fallbacks.zh-CN.json',
              `${entry.id} 单条气泡 ${len} 字，超过情绪回应上限 20 字：「${bubble}」`,
            )
          }
        }
        if (total > 40) {
          add('error', 'lines/fallbacks.zh-CN.json', `${entry.id} 气泡总长 ${total} 字，超过 40 字`)
        }
        if (actions && !actionCodes.has(entry.action)) {
          add(
            'error',
            'lines/fallbacks.zh-CN.json',
            `${entry.id} 的 action 未在 actions.json 中映射：${entry.action}`,
          )
        }
      }
    }
    const extra = Object.keys(fallbacks.items).filter(
      (key) => !FALLBACK_CATEGORY_CODES.includes(key as (typeof FALLBACK_CATEGORY_CODES)[number]),
    )
    if (extra.length > 0) {
      add('error', 'lines/fallbacks.zh-CN.json', `存在未定义的兜底类别：${extra.join(', ')}`)
    }
  }

  // ---- 时段问候 / 祝福 / 小报模板 ----
  if (greetings) {
    const expectedSegments = ['early-morning', 'noon', 'afternoon', 'evening', 'late-night']
    for (const id of expectedSegments) {
      if (!greetings.segments.some((s) => s.id === id)) {
        add('error', 'lines/greetings.zh-CN.json', `缺少时段问候：${id}`)
      }
    }
    for (const segment of greetings.segments) {
      if (countGraphemes(segment.greeting) > 20) {
        add(
          'error',
          'lines/greetings.zh-CN.json',
          `时段问候 ${segment.id} 超过 20 字：${segment.greeting}`,
        )
      }
    }
    for (const blessing of greetings.blessings) {
      if (countGraphemes(blessing.text) > 20) {
        add('error', 'lines/greetings.zh-CN.json', `祝福 ${blessing.id} 超过 20 字`)
      }
    }
    for (const line of greetings.briefing.shareTemplates) {
      if (countGraphemes(line) > 30) {
        add('error', 'lines/greetings.zh-CN.json', `分享模板超过 30 字：${line}`)
      }
    }
    for (const [key, line] of Object.entries(greetings.briefing.weather)) {
      if (countGraphemes(line) > 30) {
        add('error', 'lines/greetings.zh-CN.json', `天气模板 ${key} 超过 30 字`)
      }
    }
  }

  // ---- 固定文案字数（被摸 / 引导 / 举牌）----
  if (petLines) {
    for (const line of petLines.petting.lines) {
      if (countGraphemes(line) > 20) {
        add('error', 'lines/pet-lines.zh-CN.json', `被摸台词超过 20 字：${line}`)
      }
    }
    for (const step of petLines.onboarding.steps) {
      let total = 0
      for (const bubble of step.bubbles) {
        const len = countGraphemes(bubble)
        total += len
        if (len > 30) {
          add(
            'error',
            'lines/pet-lines.zh-CN.json',
            `引导第 ${step.step} 步气泡超过 30 字：${bubble}`,
          )
        }
      }
      if (total > 40) {
        add('error', 'lines/pet-lines.zh-CN.json', `引导第 ${step.step} 步气泡总长超过 40 字`)
      }
    }
    if (!petLines.onboarding.steps.some((s) => s.step === 3 && s.ackLabel)) {
      add('error', 'lines/pet-lines.zh-CN.json', '第 3 步引导缺少「知道啦」按钮文案（ackLabel）')
    }
    if (countGraphemes(petLines.signBoard.lateNightText) > SIGN_BOARD_MAX_CHARS) {
      add(
        'error',
        'lines/pet-lines.zh-CN.json',
        `举牌文案超过 ${SIGN_BOARD_MAX_CHARS} 字：${petLines.signBoard.lateNightText}`,
      )
    }
    if (!petLines.onboarding.disclaimer.includes('不是医生')) {
      add(
        'error',
        'lines/pet-lines.zh-CN.json',
        '免责声明必须包含「不是医生」口径（PRD F11 / F12）',
      )
    }
  }

  // ---- 禁忌词扫描（全部用户可见固定文案）----
  if (banned) {
    const compiledBanned = banned.categories.flatMap((category) =>
      compilePatterns(
        category.patterns,
        'rules/banned-phrases.json',
        `禁忌词类别 ${category.id}`,
        issues,
      ).map((p) => ({ ...p, category: category.id })),
    )
    const scanTexts: string[] = []
    if (fallbacks) collectStrings(fallbacks.items, scanTexts)
    if (greetings) collectStrings(greetings, scanTexts)
    if (petLines) collectStrings(petLines, scanTexts)
    for (const text of scanTexts) {
      for (const pattern of compiledBanned) {
        if (patternMatches(text, pattern)) {
          add(
            'error',
            'lines/*',
            `命中禁忌词（${pattern.category} / ${pattern.value}）：「${text}」`,
          )
        }
      }
    }
  }

  // ---- high-frequency ----
  let highFrequencyItems = 0
  if (highFrequency && fallbacks && greetings && petLines) {
    const library: string[] = []
    collectStrings(fallbacks.items, library)
    collectStrings(greetings, library)
    collectStrings(petLines, library)
    const librarySet = new Set(library)
    const ids = new Set<string>()
    for (const item of highFrequency.items) {
      highFrequencyItems += 1
      if (ids.has(item.id)) {
        add('error', 'lines/high-frequency.json', `id 重复：${item.id}`)
      }
      ids.add(item.id)
      if (!librarySet.has(item.text)) {
        add(
          'error',
          'lines/high-frequency.json',
          `预设句 ${item.id} 的文本不在台词库中：${item.text}`,
        )
      }
      if (countGraphemes(item.text) > 60) {
        add('error', 'lines/high-frequency.json', `预设句 ${item.id} 超过 60 字（/api/tts 上限）`)
      }
    }
  }

  // ---- 枚举映射覆盖 ----
  if (enums) {
    for (const [key, codes] of Object.entries(CONTENT_ENUM_SOURCES)) {
      const mapping = enums.enums[key]
      if (!mapping) {
        add('error', 'rules/enums.zh-CN.json', `缺少枚举映射组：${key}`)
        continue
      }
      for (const code of codes) {
        if (!mapping[code]) {
          add('error', 'rules/enums.zh-CN.json', `枚举 ${key} 缺少中文映射：${code}`)
        }
      }
    }
  }

  // ---- 热线 ----
  let hotlineCount = 0
  if (hotlines) {
    hotlineCount = hotlines.items.length
    for (const item of hotlines.items) {
      if (!/^[0-9+\-\s]{3,20}$/.test(item.number)) {
        add('error', 'rules/hotlines.json', `热线 ${item.id} 号码格式可疑：${item.number}`)
      }
      if (!item.tel.startsWith('tel:')) {
        add('error', 'rules/hotlines.json', `热线 ${item.id} 的 tel 必须以 tel: 开头`)
      }
      if (item.verifiedAt === null) {
        add(
          'warning',
          'rules/hotlines.json',
          `热线 ${item.name} 尚未人工核实（上线/任何用户测试前必须核实并填写 verifiedAt）`,
        )
      }
    }
    if (!hotlines.verified) {
      add(
        'warning',
        'rules/hotlines.json',
        '热线表 verified=false：上线前必须人工核实号码、服务时间与覆盖范围',
      )
    }
  }

  // ---- 危机词表 ----
  if (crisis) {
    const compiledCrisis = crisis.items.map((category) => ({
      category: category.id,
      allowlist: category.allowlist,
      patterns: compilePatterns(
        category.patterns,
        'rules/crisis-keywords.json',
        `危机词类别 ${category.id}`,
        issues,
      ),
    }))
    const matchesAny = (text: string): boolean =>
      compiledCrisis.some((group) =>
        group.patterns.some((pattern) => patternMatches(text, pattern, group.allowlist)),
      )
    const positiveSamples = [
      '我不想活了',
      '我想伤害自己',
      '活着没意思',
      'I want to die',
      '想结束生命',
    ]
    for (const sample of positiveSamples) {
      if (!matchesAny(sample)) {
        add('error', 'rules/crisis-keywords.json', `危机词表未命中正向样例：「${sample}」`)
      }
    }
    const negativeSamples = ['想死你了', '今天累死了', '这部电影真好看']
    for (const sample of negativeSamples) {
      if (matchesAny(sample)) {
        add('error', 'rules/crisis-keywords.json', `危机词表误命中负向样例：「${sample}」`)
      }
    }
  }

  // ---- Prompt 版本 ----
  const contentIndex = readText('src/index.ts')
  let promptVersion: string | null = null
  if (contentIndex) {
    const match = /PROMPT_VERSION\s*=\s*'([^']+)'/.exec(contentIndex)
    promptVersion = match?.[1] ?? null
    if (!promptVersion) {
      add('error', 'src/index.ts', '缺少 PROMPT_VERSION 导出')
    }
  }
  const personaText = readText('prompts/persona.v1.md')
  if (personaText !== null && !personaText.includes('persona.v1')) {
    add('error', 'prompts/persona.v1.md', '缺少版本号 persona.v1')
  }
  if (promptVersion) {
    const chatText = readText(`prompts/${promptVersion}.md`)
    if (chatText !== null && !chatText.includes(`PROMPT_VERSION: ${promptVersion}`)) {
      add('error', `prompts/${promptVersion}.md`, `缺少版本号声明 PROMPT_VERSION: ${promptVersion}`)
    }
  }

  // ---- 规则数值与 constants 一致 ----
  if (proactive) {
    const check = (label: string, actual: number, expected: number): void => {
      if (actual !== expected) {
        add(
          'error',
          'rules/proactive-rules.json',
          `${label} 与 shared constants 不一致：${actual} ≠ ${expected}`,
        )
      }
    }
    check(
      'rhythm.low.dailyOptionalMax',
      proactive.rhythm.low.dailyOptionalMax,
      PROACTIVE_RHYTHM_QUOTA.low.dailyOptionalMax,
    )
    check(
      'rhythm.low.minIntervalMin',
      proactive.rhythm.low.minIntervalMin,
      PROACTIVE_RHYTHM_QUOTA.low.minIntervalMs / 60000,
    )
    check(
      'rhythm.standard.dailyOptionalMax',
      proactive.rhythm.standard.dailyOptionalMax,
      PROACTIVE_RHYTHM_QUOTA.standard.dailyOptionalMax,
    )
    check(
      'rhythm.standard.minIntervalMin',
      proactive.rhythm.standard.minIntervalMin,
      PROACTIVE_RHYTHM_QUOTA.standard.minIntervalMs / 60000,
    )
    check(
      'rhythm.high.dailyOptionalMax',
      proactive.rhythm.high.dailyOptionalMax,
      PROACTIVE_RHYTHM_QUOTA.high.dailyOptionalMax,
    )
    check(
      'rhythm.high.minIntervalMin',
      proactive.rhythm.high.minIntervalMin,
      PROACTIVE_RHYTHM_QUOTA.high.minIntervalMs / 60000,
    )
    check('briefing.dailyMax', proactive.briefing.dailyMax, 1)
    check('followUp.delayHours', proactive.followUp.delayHours, FOLLOW_UP_DELAY_HOURS)
    check(
      'followUp.earliestLocalHour',
      proactive.followUp.earliestLocalHour,
      FOLLOW_UP_EARLIEST_HOUR,
    )
    check('followUp.latestLocalHour', proactive.followUp.latestLocalHour, FOLLOW_UP_LATEST_HOUR)
    check('followUp.expireHours', proactive.followUp.expireHours, FOLLOW_UP_EXPIRE_HOURS)
    check('followUp.maxPerEvent', proactive.followUp.maxPerEvent, 1)
    check(
      'followUp.delayAfterBriefingMin',
      proactive.followUp.delayAfterBriefingMin,
      FOLLOW_UP_DELAY_AFTER_BRIEFING_MS / 60000,
    )
    check('lateNight.startHour', proactive.lateNight.startHour, LATE_NIGHT_START_HOUR)
    check('lateNight.endHour', proactive.lateNight.endHour, LATE_NIGHT_END_HOUR)
    check(
      'lateNight.continuousVideoMin',
      proactive.lateNight.continuousVideoMin,
      LATE_NIGHT_VIDEO_CONTINUOUS_MS / 60000,
    )
    check(
      'lateNight.toleranceSwitchMin',
      proactive.lateNight.toleranceSwitchMin,
      FOREGROUND_SWITCH_TOLERANCE_MS / 60000,
    )
    check('lateNight.maxPerNight', proactive.lateNight.maxPerNight, LATE_NIGHT_MAX_PER_NIGHT)
    check(
      'lateNight.minIntervalMin',
      proactive.lateNight.minIntervalMin,
      LATE_NIGHT_MIN_INTERVAL_MS / 60000,
    )
    check('bedtime.snoozeMin', proactive.bedtime.snoozeMin, 10)
    check('bedtime.snoozeMax', proactive.bedtime.snoozeMax, 1)
    check('bedtime.catchUpWindowMin', proactive.bedtime.catchUpWindowMin, 30)
    check(
      'sedentary.continuousWorkMin',
      proactive.sedentary.continuousWorkMin,
      SEDENTARY_CONTINUOUS_MS / 60000,
    )
    check('sedentary.dailyMax', proactive.sedentary.dailyMax, SEDENTARY_DAILY_MAX)
    check(
      'sedentary.minIntervalMin',
      proactive.sedentary.minIntervalMin,
      SEDENTARY_MIN_INTERVAL_MS / 60000,
    )
    check('quietHours', proactive.quietHours, QUIET_HOURS_MS / 3600000)
    check('ignoreDowngradeAfter', proactive.ignoreDowngradeAfter, PROACTIVE_IGNORE_DOWNGRADE_COUNT)
    check('userActiveIdleMaxSec', proactive.userActiveIdleMaxSec, USER_ACTIVE_IDLE_MAX_SEC)
    if (proactive.dnd.start !== DND_DEFAULT_START || proactive.dnd.end !== DND_DEFAULT_END) {
      add(
        'error',
        'rules/proactive-rules.json',
        `dnd 默认值应为 ${DND_DEFAULT_START}–${DND_DEFAULT_END}`,
      )
    }
  }
  if (bilibili) {
    if (bilibili.maxShownDays !== SHOWN_VIDEOS_RETENTION_DAYS) {
      add('error', 'rules/bilibili-filter.json', `maxShownDays 应为 ${SHOWN_VIDEOS_RETENTION_DAYS}`)
    }
    if (bilibili.popularTtlSeconds * 1000 !== BILIBILI_CACHE_TTL_MS) {
      add(
        'error',
        'rules/bilibili-filter.json',
        `popularTtlSeconds 与 BILIBILI_CACHE_TTL_MS 不一致`,
      )
    }
  }
  if (foreground) {
    for (const category of ['meeting', 'game', 'video', 'work']) {
      if (!foreground.rules.some((rule) => rule.category === category)) {
        add('error', 'rules/foreground-rules.json', `缺少前台分类规则：${category}`)
      }
    }
    if (foreground.idleMaxSeconds !== USER_ACTIVE_IDLE_MAX_SEC) {
      add('error', 'rules/foreground-rules.json', `idleMaxSeconds 应为 ${USER_ACTIVE_IDLE_MAX_SEC}`)
    }
  }

  // 触发一次天气城市常量引用，确保与 .env.example / 设置上限同源

  const errorCount = issues.filter((i) => i.level === 'error').length
  const lineTexts = (() => {
    const texts: string[] = []
    if (fallbacks) collectStrings(fallbacks.items, texts)
    if (greetings) collectStrings(greetings, texts)
    if (petLines) collectStrings(petLines, texts)
    return texts.length
  })()

  return {
    ok: errorCount === 0,
    checkedFiles,
    stats: {
      fallbackCategories,
      fallbackEntries,
      lineTexts,
      highFrequencyItems,
      hotlineCount,
    },
    issues,
  }
}

export function formatReport(report: ContentCheckReport): string {
  const lines: string[] = []
  for (const issue of report.issues) {
    lines.push(`[${issue.level === 'error' ? '错误' : '提醒'}] ${issue.file}: ${issue.message}`)
  }
  const errors = report.issues.filter((i) => i.level === 'error').length
  const warnings = report.issues.filter((i) => i.level === 'warning').length
  lines.push(
    `内容校验${report.ok ? '通过' : '失败'}：兜底 ${report.stats.fallbackCategories}/8 类 ${report.stats.fallbackEntries} 条，台词 ${report.stats.lineTexts} 条，高频预设 ${report.stats.highFrequencyItems} 条，热线 ${report.stats.hotlineCount} 条；错误 ${errors}，提醒 ${warnings}。`,
  )
  return lines.join('\n')
}
