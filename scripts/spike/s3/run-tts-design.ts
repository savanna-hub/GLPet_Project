import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { argString, loadEnv, parseArgs, round } from './env'

/**
 * S3 TTS 音色设计（DashScope 音色定制 HTTP API，voice-enrollment / create_voice）：
 * 用自然语言描述生成自定义音色，保存预览音频到 scripts/spike/s3/.out/tts-design/。
 * 用法：pnpm exec tsx scripts/spike/s3/run-tts-design.ts [--batch=1|2] [--only=gulu4] [--model=cosyvoice-v3-flash]
 * 生成的 voice_id 可直接传给 pnpm spike:s3:tts --model=<同模型> --voices=<voice_id> 生成正式试听文件。
 */

const DEFAULT_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/customization'
const PREVIEW_TEXT = '咕噜咕噜…嗯，我听见了。今天辛苦了呀。要不要歇一会儿？'

interface DesignSpec {
  prefix: string
  label: string
  prompt: string
  /** 不填则用 --model（默认 cosyvoice-v3-flash） */
  model?: string
}

/** 第一批（卡通小动物方向） */
const DESIGNS_BATCH1: DesignSpec[] = [
  {
    prefix: 'gulu1',
    label: '卡通小动物·软糯奶音',
    prompt:
      '一只软萌可爱的卡通小动物，不是人类的声音。声音又奶又软，音调偏高，喉咙里带着咕噜咕噜的撒娇感，像小仓鼠或小兔子一样软糯黏人，语速偏慢。',
  },
  {
    prefix: 'gulu2',
    label: '奶猫精灵·哼唧撒娇',
    prompt:
      '一只奶声奶气的小猫精灵，声音软软糯糯，带点撒娇的哼唧声，音调偏高、圆润，像动画片里的小宠物角色，温柔黏人。',
  },
  {
    prefix: 'gulu3',
    label: '动画萌宠·圆圆软软',
    prompt:
      '动画片里的卡通小宠物角色，像吉伊卡哇风格的小可爱，声音软萌、奶声奶气、略带鼻音和咕噜声，语速慢，温柔又有点害羞。',
  },
]

/** 第二批（反馈：第一组还不够可爱 / 不够软萌 / 不够软乎乎） */
const DESIGNS_BATCH2: DesignSpec[] = [
  {
    prefix: 'gulu4',
    label: '奶乎乎·小奶猫撒娇',
    prompt:
      '超级软萌的卡通小动物奶音，绝对不是真人声音。又奶又糯、软乎乎圆滚滚，像刚出生的小奶猫或小奶兔在撒娇，音调高而圆润，带黏糊糊的鼻音和细小的咕噜哼唧声，语速慢，尾音糯糯地拖长。',
  },
  {
    prefix: 'gulu5',
    label: '毛茸茸小团子·奶呼呼',
    prompt:
      '毛茸茸的小团子精灵，声音软乎乎、奶呼呼、甜而不腻，像最小的幼儿用最软最奶的声音撒娇，口齿圆润、字字软糯，会发出咕噜咕噜的小动物哼唧声，语速很慢。',
  },
  {
    prefix: 'gulu6',
    label: '卡通萌宠·软糯俏皮',
    prompt:
      '卡通动画里的小萌宠配音：奶声奶气、音调偏高、声音软糯像棉花糖，像小羊羔或小黄鸭一样软乎乎又俏皮，语气黏人爱撒娇，语速慢，尾音轻轻上扬。',
  },
  {
    prefix: 'gulu7',
    label: '奶乎乎·小奶猫撒娇（v3.5-flash 对照）',
    model: 'cosyvoice-v3.5-flash',
    prompt:
      '超级软萌的卡通小动物奶音，绝对不是真人声音。又奶又糯、软乎乎圆滚滚，像刚出生的小奶猫或小奶兔在撒娇，音调高而圆润，带黏糊糊的鼻音和细小的咕噜哼唧声，语速慢，尾音糯糯地拖长。',
  },
]

/** 第三批（反馈：人味重、要像小婴儿、更奶、语速更慢、尾音更软糯） */
const DESIGNS_BATCH3: DesignSpec[] = [
  {
    prefix: 'gulu8',
    label: '小婴儿·奶声咿呀',
    prompt:
      '一个一岁多的小宝宝，奶声奶气，声音又奶又细又软，咿咿呀呀地撒娇，有点含糊不清的婴儿腔，音调很高，语速很慢，每个字都软糯糯地含着奶音，尾音轻轻拖长上扬。',
  },
  {
    prefix: 'gulu9',
    label: '奶娃娃·软绵绵哼哼',
    prompt:
      '还在吃奶的小婴儿发出的咿呀声，带奶音的童声，音色软绵绵轻飘飘，像小奶猫哼哼，咬字软糯含糊，慢吞吞地一字一字往外蹦，尾音糯糯地拖长。',
  },
  {
    prefix: 'gulu10',
    label: '奶声小宝宝·慢吞吞',
    prompt:
      '超软超奶的小宝宝声音，语气黏糊糊地撒娇，音调高高的细细的，带一点咿呀学语的含混感，语速很慢很慢，句尾轻轻的软软的上扬。',
  },
  {
    prefix: 'gulu11',
    label: '小婴儿·奶声咿呀（v3.5-flash 对照）',
    model: 'cosyvoice-v3.5-flash',
    prompt:
      '一个一岁多的小宝宝，奶声奶气，声音又奶又细又软，咿咿呀呀地撒娇，有点含糊不清的婴儿腔，音调很高，语速很慢，每个字都软糯糯地含着奶音，尾音轻轻拖长上扬。',
  },
]

/** 第四批（以 gulu10 为底：更奶更萌更软、吐字连贯不卡顿、语速慢而流畅） */
const DESIGNS_BATCH4: DesignSpec[] = [
  {
    prefix: 'gulu12',
    label: '奶声小宝宝·连贯软糯版',
    prompt:
      '超软超奶的小宝宝声音，超级可爱软萌，奶声奶气，音色像棉花糖一样软乎乎甜甜的；语气黏糊糊地撒娇，音调高高细细的；吐字圆润连贯，语速慢而流畅，句尾轻轻软软地上扬。',
  },
  {
    prefix: 'gulu13',
    label: '卡通小奶龙·超萌奶音',
    prompt:
      '像动画片里小奶龙一样的卡通小宝宝奶音，超软超奶超萌，圆滚滚软乎乎，声音细细高高甜甜的，奶声奶气黏糊糊地撒娇，吐字圆润连贯，语速慢而流畅，尾音软软上扬。',
  },
  {
    prefix: 'gulu14',
    label: '奶呼呼小宝宝·甜软黏人',
    prompt:
      '超软超奶的小宝宝声音，极致可爱软萌，奶味浓浓，声音软绵绵像奶黄包，咿呀撒娇黏人，音调高高细细甜甜的，吐字圆润连贯，语速慢而流畅，句尾轻轻软软拖长上扬。',
  },
]

/** 第五批（以 gulu10 为底：去电音、更自然、更软更糯更可爱；并对照 v3.5-flash） */
const DESIGNS_BATCH5: DesignSpec[] = [
  {
    prefix: 'gulu15',
    label: '奶呼呼小宝宝·自然版',
    prompt:
      '超软超奶的小宝宝声音，自然真实，像真正的小宝宝在说话，声音软糯奶呼呼、甜甜的、圆润可爱，语气黏糊糊地撒娇，音调高高细细的，吐字清晰流畅，语速慢，句尾轻轻软软地上扬，没有电音和机械感。',
  },
  {
    prefix: 'gulu16',
    label: '棉花糖小宝宝·甜糯可爱',
    prompt:
      '软糯可爱的小宝宝奶音，音色软乎乎像棉花糖，奶声奶气、甜甜的，语气黏人爱撒娇，声音自然流畅、真实亲切，音调偏高偏细，语速慢慢的，尾音软软糯糯地上扬。',
  },
  {
    prefix: 'gulu17',
    label: '奶呼呼小宝宝·自然版（v3.5-flash 对照）',
    model: 'cosyvoice-v3.5-flash',
    prompt:
      '超软超奶的小宝宝声音，自然真实，像真正的小宝宝在说话，声音软糯奶呼呼、甜甜的、圆润可爱，语气黏糊糊地撒娇，音调高高细细的，吐字清晰流畅，语速慢，句尾轻轻软软地上扬，没有电音和机械感。',
  },
]

/** 第六批（gulu10 为底 + 懒洋洋 / 刚睡醒的慵懒感） */
const DESIGNS_BATCH6: DesignSpec[] = [
  {
    prefix: 'gulu18',
    label: '奶声小宝宝·懒洋洋版',
    prompt:
      '超软超奶的小宝宝声音，懒洋洋的，像刚睡醒一样困困的、软绵绵没力气的样子，奶声奶气、甜甜的、黏糊糊地撒娇，音调高高细细的，语速慢而流畅，句尾软软地拖长上扬。',
  },
  {
    prefix: 'gulu19',
    label: '窝被窝小宝宝·慵懒奶音',
    prompt:
      '懒洋洋的小宝宝奶音：软乎乎、奶呼呼、慵慵懒懒的，像窝在被窝里不想起床，声音又轻又软又糯，带点困意的哼唧，慢吞吞的但吐字连贯，尾音软软糯糯地拖长。',
  },
  {
    prefix: 'gulu20',
    label: '奶声小宝宝·懒洋洋版（v3.5-flash 对照）',
    model: 'cosyvoice-v3.5-flash',
    prompt:
      '超软超奶的小宝宝声音，懒洋洋的，像刚睡醒一样困困的、软绵绵没力气的样子，奶声奶气、甜甜的、黏糊糊地撒娇，音调高高细细的，语速慢而流畅，句尾软软地拖长上扬。',
  },
]

/** 第七批（用户要求：结合《喜羊羊与灰太狼》懒羊羊那种又奶又懒、慢吞吞的味道） */
const DESIGNS_BATCH7: DesignSpec[] = [
  {
    prefix: 'gulu21',
    label: '懒羊羊风·懒洋洋奶音',
    prompt:
      '像懒羊羊那样懒洋洋的奶气童声：奶声奶气、软乎乎、懒洋洋的，带点困意和撒娇，说话慢吞吞的但吐字连贯，尾音软软地拖长上扬，声音自然真实，没有电音。',
  },
  {
    prefix: 'gulu22',
    label: '懒羊羊风·懒洋洋奶音（v3.5-flash 对照）',
    model: 'cosyvoice-v3.5-flash',
    prompt:
      '像懒羊羊那样懒洋洋的奶气童声：奶声奶气、软乎乎、懒洋洋的，带点困意和撒娇，说话慢吞吞的但吐字连贯，尾音软软地拖长上扬，声音自然真实，没有电音。',
  },
]

interface DesignResponse {
  output?: {
    voice_id?: string
    preview_audio?: { data?: string; sample_rate?: number; response_format?: string }
  }
  code?: string
  message?: string
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const env = loadEnv()
  const targetModel = argString(args, 'model', 'cosyvoice-v3-flash')
  const batch = argString(args, 'batch', '1')
  const only = argString(args, 'only', '')
  const baseDesigns =
    batch === '7'
      ? DESIGNS_BATCH7
      : batch === '6'
        ? DESIGNS_BATCH6
        : batch === '5'
          ? DESIGNS_BATCH5
          : batch === '4'
            ? DESIGNS_BATCH4
            : batch === '3'
              ? DESIGNS_BATCH3
              : batch === '2'
                ? DESIGNS_BATCH2
                : DESIGNS_BATCH1
  const previewText =
    batch === '7' || batch === '6' || batch === '5' || batch === '4'
      ? '咕噜咕噜，嗯，我听见了呀。今天辛苦了呀，要不要歇一会儿呀？'
      : batch === '3'
        ? '咕噜咕噜……嗯……我听见了呀……今天辛苦了呀……'
        : PREVIEW_TEXT
  const designs = only ? baseDesigns.filter((d) => d.prefix === only) : baseDesigns

  const key = env['DASHSCOPE_API_KEY'] ?? ''
  if (!key) {
    console.error('[tts-design] 缺少 DASHSCOPE_API_KEY（写入 apps/server/.env）')
    process.exitCode = 1
    return
  }
  const endpoint = env['DASHSCOPE_VOICE_DESIGN_URL'] || DEFAULT_ENDPOINT
  const outDir = resolve(process.cwd(), 'scripts/spike/s3/.out/tts-design')
  mkdirSync(outDir, { recursive: true })

  const rows: {
    prefix: string
    label: string
    model: string
    voicePrompt: string
    voiceId: string | null
    file: string | null
    error?: string
    latencyMs: number
  }[] = []

  for (const design of designs) {
    const model = design.model ?? targetModel
    const started = performance.now()
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'voice-enrollment',
          input: {
            action: 'create_voice',
            target_model: model,
            voice_prompt: design.prompt,
            preview_text: previewText,
            prefix: design.prefix,
            language_hints: ['zh'],
          },
          parameters: { sample_rate: 24000, response_format: 'wav' },
        }),
        signal: AbortSignal.timeout(120000),
      })
      const latencyMs = performance.now() - started
      const text = await response.text()
      if (!response.ok) {
        console.warn(
          `[tts-design] ${design.prefix} 失败 HTTP ${response.status}: ${text.slice(0, 300)}`,
        )
        rows.push({
          prefix: design.prefix,
          label: design.label,
          model,
          voicePrompt: design.prompt,
          voiceId: null,
          file: null,
          error: `HTTP ${response.status}`,
          latencyMs,
        })
        continue
      }
      const data = JSON.parse(text) as DesignResponse
      const voiceId = data.output?.voice_id ?? null
      const b64 = data.output?.preview_audio?.data ?? ''
      const format = data.output?.preview_audio?.response_format ?? 'wav'
      if (!voiceId || !b64) {
        const error = `缺少 voice_id 或 preview_audio: ${text.slice(0, 300)}`
        console.warn(`[tts-design] ${design.prefix} 失败 ${error}`)
        rows.push({
          prefix: design.prefix,
          label: design.label,
          model,
          voicePrompt: design.prompt,
          voiceId,
          file: null,
          error,
          latencyMs,
        })
        continue
      }
      const file = resolve(outDir, `designed__${design.prefix}__${design.label}.${format}`)
      writeFileSync(file, Buffer.from(b64, 'base64'))
      rows.push({
        prefix: design.prefix,
        label: design.label,
        model,
        voicePrompt: design.prompt,
        voiceId,
        file,
        latencyMs,
      })
      console.info(
        `[tts-design] ${design.prefix} (${design.label}) model=${model} voice_id=${voiceId} ${round(latencyMs)}ms -> ${file}`,
      )
    } catch (error) {
      const latencyMs = performance.now() - started
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[tts-design] ${design.prefix} 异常: ${message}`)
      rows.push({
        prefix: design.prefix,
        label: design.label,
        model,
        voicePrompt: design.prompt,
        voiceId: null,
        file: null,
        error: message,
        latencyMs,
      })
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const reportPath = resolve(
    process.cwd(),
    'scripts/spike/s3/.out',
    `tts-design-report-${stamp}.json`,
  )
  writeFileSync(
    reportPath,
    JSON.stringify(
      { time: new Date().toISOString(), batch, targetModel, previewText, rows },
      null,
      2,
    ),
    'utf8',
  )
  console.info(`[tts-design] 明细 JSON：${reportPath}`)
}

void main()
