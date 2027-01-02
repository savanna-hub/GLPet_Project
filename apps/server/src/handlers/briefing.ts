import type { Context } from 'hono'
import {
  BRIEFING_CDN_SMAXAGE_SEC,
  BRIEFING_UPSTREAM_TIMEOUT_MS,
  type BriefingVideo,
} from '@gulu/shared'
import type { AppContext, AppEnv } from '../context'
import { toUpstreamError } from '../lib/errors'
import { filterBilibiliVideos } from '../providers/bilibili'
import { enforceRateLimit } from '../lib/request'

/**
 * GET /api/briefing（实现方案 §4.2）：B 站热门候选池（已按白名单分类 + 屏蔽词过滤）。
 * - 服务端总预算 4s（热门上游 3s），实例内存缓存 15 分钟兜底；
 * - 响应 `Cache-Control: public, s-maxage=900`（与用户无关，可走 CDN 边缘缓存）；
 * - 任何失败返回 HTTP 200 + { videos: [], fetched_at }（客户端跳过分享 / 打开热门页）。
 */
export async function handleBriefing(c: Context<AppEnv>, ctx: AppContext): Promise<Response> {
  const requestId = c.get('requestId')
  enforceRateLimit(c, ctx.limiter, 'briefing', ctx.config.limits.briefing, ctx.now())
  const now = ctx.now()

  let videos: BriefingVideo[] | null = ctx.briefingCache.get(now)
  if (!videos) {
    try {
      const raw = await ctx.providers.bilibili.fetchPopular(
        AbortSignal.timeout(BRIEFING_UPSTREAM_TIMEOUT_MS),
      )
      videos = filterBilibiliVideos(raw)
      ctx.briefingCache.set(videos, now)
      ctx.logger.info('briefing', {
        requestId: requestId.slice(0, 8),
        ok: true,
        count: videos.length,
      })
    } catch (error) {
      const upstream = toUpstreamError(error)
      ctx.logger.warn('briefing', {
        requestId: requestId.slice(0, 8),
        ok: false,
        reason: upstream.kind,
      })
      videos = []
    }
  }

  c.header('Cache-Control', `public, s-maxage=${BRIEFING_CDN_SMAXAGE_SEC}`)
  return c.json({ videos, fetched_at: new Date(now).toISOString() })
}
