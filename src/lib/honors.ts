/**
 * 荣誉殿堂的纯展示推导（页面只做渲染，逻辑集中在这里好测）。
 *
 * 徽章名/副标题/获取方式是服务端下发的多语言字典（`{ 'zh-CN': …, en: … }`），
 * 不是 i18n key：语言按界面语言取（对齐 `contentLanguage()`），字典里没有该语言时
 * 依次回退英语、中文，再退第一个非空值——绝不因为缺译文把徽章显示成空。
 */
import type {
  HonorsBadgeDefinition,
  HonorsBadgeShape,
  HonorsLocalizedText,
  HonorsPublicCampaign,
  HonorsWallResponse,
} from '@/api/types'
import type { Locale } from '@/lib/locale'

/** 服务端字典里可能出现的语言键（上游有用 zh/en，也有用 zh-CN 的） */
const LANGUAGE_ALIASES: Record<Locale, string[]> = {
  'zh-CN': ['zh-CN', 'zh', 'zh_CN'],
  en: ['en', 'en-US'],
  ja: ['ja', 'ja-JP'],
  de: ['de', 'de-DE'],
}

const FALLBACK_ORDER: Locale[] = ['en', 'zh-CN']

/** 多语言字典取一个值；整段缺失时返回空串（调用方决定怎么兜底） */
export function honorText(text: HonorsLocalizedText | undefined, language: Locale): string {
  if (!text) return ''
  const candidates = [language, ...FALLBACK_ORDER.filter((item) => item !== language)]
  for (const locale of candidates) {
    for (const alias of LANGUAGE_ALIASES[locale]) {
      const value = text[alias]
      if (typeof value === 'string' && value.trim()) return value
    }
  }
  const first = Object.values(text).find((value) => typeof value === 'string' && value.trim())
  return typeof first === 'string' ? first : ''
}

/** 徽章 id → 定义；图鉴里没有的 id（服务端新徽章、旧缓存）直接丢，不造占位 */
export function honorCatalogIndex(catalog: HonorsBadgeDefinition[] | undefined): Map<string, HonorsBadgeDefinition> {
  const index = new Map<string, HonorsBadgeDefinition>()
  for (const badge of catalog ?? []) {
    if (badge?.id) index.set(badge.id, badge)
  }
  return index
}

export interface HonorPin {
  id: string
  name: string
  subtitle: string
  shape: HonorsBadgeShape
  /** 服务端给了 http(s) 图就走图片，否则用外形图标 + 主题令牌配色 */
  imageUrl: string
  owned: boolean
}

/** 一组徽章 id → 展示用铭牌（保持服务端给出的顺序） */
export function honorPinsOf(
  badgeIds: readonly string[] | undefined,
  catalog: Map<string, HonorsBadgeDefinition>,
  language: Locale,
  owned = true,
): HonorPin[] {
  const seen = new Set<string>()
  const pins: HonorPin[] = []
  for (const id of badgeIds ?? []) {
    if (seen.has(id)) continue
    seen.add(id)
    const badge = catalog.get(id)
    if (!badge) continue
    pins.push({
      id,
      name: honorText(badge.name, language) || id,
      subtitle: honorText(badge.subtitle, language),
      shape: badge.shape,
      imageUrl: badge.image_url ?? '',
      owned,
    })
  }
  return pins
}

export interface HonorsWallPage {
  page: number
  /** 服务端已夹取的每页张数（不要用请求时的常量，服务端会夹到 1..100） */
  limit: number
  total: number
  /** 本页第一条在本局的序号（1 起）；没有条目时为 0 */
  from: number
  to: number
  hasPrev: boolean
  hasNext: boolean
}

/** 分页摘要：只认服务端回的 page/limit/total，不在端上重算总页数 */
export function honorWallPageOf(wall: Pick<HonorsWallResponse, 'page' | 'limit' | 'total' | 'items'>): HonorsWallPage {
  const page = Math.max(1, Math.trunc(Number(wall.page) || 1))
  const limit = Math.max(1, Math.trunc(Number(wall.limit) || 1))
  const total = Math.max(0, Math.trunc(Number(wall.total) || 0))
  const count = wall.items?.length ?? 0
  const from = count ? (page - 1) * limit + 1 : 0
  const to = count ? from + count - 1 : 0
  return { page, limit, total, from, to, hasPrev: page > 1 && total > 0, hasNext: to < total }
}

/** 荣誉墙是否处于离线（远程未配置或拉取失败）状态，页面据此换副标题 */
export function honorWallOffline(wall: Pick<HonorsWallResponse, 'source'> | null | undefined): boolean {
  return !wall || wall.source === 'offline'
}

/** 活动标题/说明只有中英两版（上游契约如此），其余语言按英语取 */
export function honorCampaignTitle(campaign: HonorsPublicCampaign, language: Locale): string {
  const zh = language === 'zh-CN'
  return (zh ? campaign.title_zh : campaign.title_en) || campaign.title_en || campaign.title_zh || campaign.slug
}

export function honorCampaignSummary(campaign: HonorsPublicCampaign, language: Locale): string {
  const zh = language === 'zh-CN'
  return (zh ? campaign.summary_zh : campaign.summary_en) || campaign.summary_en || campaign.summary_zh || ''
}