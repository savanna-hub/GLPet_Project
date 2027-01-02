import type { BriefingVideo } from '@gulu/shared'
import { bilibiliFilter } from '../lib/content'
import { UpstreamError, toUpstreamError } from '../lib/errors'
import type { BilibiliProvider, BilibiliRawVideo } from './types'

/**
 * B 站热门公开接口 Provider（实现方案 §4.2）：代理侧带 UA/Referer、超时受 AbortSignal 控制；
 * 只取公开字段 bvid/title/owner/tname/desc；过滤规则来自 content/rules/bilibili-filter.json。
 */
const POPULAR_URL = 'https://api.bilibili.com/x/web-interface/popular?ps=30&pn=1'

interface PopularEntry {
  bvid?: unknown
  title?: unknown
  tname?: unknown
  desc?: unknown
  owner?: { name?: unknown }
}

export function createBilibiliPopular(
  options: { fetchImpl?: typeof fetch } = {},
): BilibiliProvider {
  const fetchImpl = options.fetchImpl ?? fetch
  return {
    id: 'bilibili',
    async fetchPopular(signal: AbortSignal): Promise<BilibiliRawVideo[]> {
      let response: Response
      try {
        response = await fetchImpl(POPULAR_URL, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
            Referer: 'https://www.bilibili.com/',
            Accept: 'application/json',
          },
          signal,
        })
      } catch (error) {
        throw toUpstreamError(error)
      }
      if (!response.ok) throw new UpstreamError('http', `HTTP ${response.status}`)
      let data: { data?: { list?: unknown } }
      try {
        data = (await response.json()) as typeof data
      } catch {
        throw new UpstreamError('shape', 'invalid json')
      }
      const list = data.data?.list
      if (!Array.isArray(list)) throw new UpstreamError('shape', 'missing list')
      const videos: BilibiliRawVideo[] = []
      for (const raw of list as PopularEntry[]) {
        if (typeof raw?.bvid !== 'string' || typeof raw.title !== 'string') continue
        const owner = typeof raw.owner?.name === 'string' ? raw.owner.name : ''
        videos.push({
          bvid: raw.bvid,
          title: raw.title,
          owner,
          tname: typeof raw.tname === 'string' ? raw.tname : '',
          desc: typeof raw.desc === 'string' ? raw.desc : '',
        })
      }
      return videos
    },
  }
}

/** 按 bilibili-filter.json 过滤（屏蔽词剔除 + 安全分类/关键词白名单保留），最多 30 条 */
export function filterBilibiliVideos(items: readonly BilibiliRawVideo[]): BriefingVideo[] {
  const allowed = [...bilibiliFilter.allowedCategories, ...bilibiliFilter.allowKeywords]
  const blocked = bilibiliFilter.blockKeywords
  const result: BriefingVideo[] = []
  for (const item of items) {
    const haystack = `${item.title} ${item.desc ?? ''} ${item.tname}`
    if (blocked.some((word) => haystack.includes(word))) continue
    if (!allowed.some((word) => haystack.includes(word))) continue
    result.push({
      bvid: item.bvid,
      title: item.title,
      owner: item.owner,
      tname: item.tname,
      tag: item.tname,
    })
    if (result.length >= 30) break
  }
  return result
}

export function createMockBilibili(): BilibiliProvider {
  return {
    id: 'mock:bilibili',
    fetchPopular(): Promise<BilibiliRawVideo[]> {
      return Promise.resolve([
        {
          bvid: 'BV1mock0001',
          title: '一只越狱失败的猫猫，搞笑又治愈',
          owner: '咕噜测试',
          tname: '动物圈',
          desc: '萌宠日常',
        },
        {
          bvid: 'BV1mock0002',
          title: '三分钟学会一道家常美食',
          owner: '咕噜测试',
          tname: '美食圈',
          desc: '做饭教程',
        },
      ])
    },
  }
}
