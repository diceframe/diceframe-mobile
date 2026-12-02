import { describe, expect, it } from 'vitest'

import type { HonorsBadgeDefinition, HonorsWallResponse } from '@/api/types'

import {
  honorCampaignSummary,
  honorCampaignTitle,
  honorCatalogIndex,
  honorPinsOf,
  honorText,
  honorWallOffline,
  honorWallPageOf,
} from './honors'

const badge = (id: string, extra: Partial<HonorsBadgeDefinition> = {}): HonorsBadgeDefinition => ({
  id,
  shape: 'shield',
  wall_mode: 'listed',
  theme: 'starlight',
  name: { 'zh-CN': `徽章${id}`, en: `Badge ${id}` },
  ...extra,
})

const items = (count: number) => Array.from({ length: count }, (_, index) => ({ id: String(index + 1), name: `p${index + 1}`, badges: [] }))

const wall = (over: Partial<HonorsWallResponse> = {}): HonorsWallResponse => ({
  ok: true,
  source: 'remote',
  page: 1,
  limit: 20,
  total: 0,
  items: [],
  counters: {},
  catalog: [],
  revoked: [],
  campaigns: [],
  ...over,
})

describe('徽章文案取值', () => {
  it('按界面语言取，字典缺该语言时回退英语再回退中文', () => {
    expect(honorText({ 'zh-CN': '启航', en: 'Setting sail' }, 'zh-CN')).toBe('启航')
    expect(honorText({ 'zh-CN': '启航', en: 'Setting sail' }, 'de')).toBe('Setting sail')
    // 上游有的条目用 zh 而不是 zh-CN
    expect(honorText({ zh: '启航', en: 'Setting sail' }, 'zh-CN')).toBe('启航')
    expect(honorText({ ja: '出航' }, 'de')).toBe('出航')
    expect(honorText(undefined, 'en')).toBe('')
    expect(honorText({ en: '   ' }, 'en')).toBe('')
  })
})

describe('铭牌与徽章', () => {
  it('图鉴 index 丢弃没有 id 的脏数据', () => {
    const index = honorCatalogIndex([badge('a'), { ...badge(''), id: '' }])
    expect([...index.keys()]).toEqual(['a'])
  })

  it('按服务端顺序去重出铭牌，图鉴里没有的 id 不造占位', () => {
    const index = honorCatalogIndex([badge('a'), badge('b', { shape: 'coin', image_url: 'https://x/y.png' })])
    const pins = honorPinsOf(['b', 'a', 'b', 'missing'], index, 'en')
    expect(pins.map((pin) => pin.id)).toEqual(['b', 'a'])
    expect(pins[0]).toMatchObject({ name: 'Badge b', shape: 'coin', imageUrl: 'https://x/y.png', owned: true })
    expect(pins[1].imageUrl).toBe('')
    expect(honorPinsOf(undefined, index, 'en')).toEqual([])
  })

  it('徽章名缺失时退回 id，不显示空标签', () => {
    const index = honorCatalogIndex([badge('a', { name: {} })])
    expect(honorPinsOf(['a'], index, 'en')[0].name).toBe('a')
  })
})

describe('荣誉墙分页与离线判定', () => {
  it('只认服务端回的 page/limit/total', () => {
    const info = honorWallPageOf(wall({ page: 2, limit: 20, total: 45, items: [{ id: '1', name: 'x', badges: [] }] }))
    expect(info).toEqual({ page: 2, limit: 20, total: 45, from: 21, to: 21, hasPrev: true, hasNext: true })
  })

  it('首页满页、末页与空结果', () => {
    expect(honorWallPageOf(wall({ page: 1, limit: 20, total: 20, items: items(20) })))
      .toMatchObject({ from: 1, to: 20, hasPrev: false, hasNext: false })
    expect(honorWallPageOf(wall({ page: 1, total: 0 }))).toMatchObject({ from: 0, to: 0, hasPrev: false, hasNext: false })
    // 服务端夹取后的 limit 可能与请求不同，序号与翻页都按回包的 limit/total 算
    expect(honorWallPageOf(wall({ page: 3, limit: 10, total: 25, items: items(5) })))
      .toMatchObject({ from: 21, to: 25, hasPrev: true, hasNext: false })
    expect(honorWallPageOf(wall({ page: 2, limit: 10, total: 25, items: items(10) })))
      .toMatchObject({ from: 11, to: 20, hasPrev: true, hasNext: true })
  })

  it('脏字段不抛错', () => {
    const info = honorWallPageOf({ page: Number.NaN, limit: 0, total: -3, items: [] } as unknown as HonorsWallResponse)
    expect(info).toMatchObject({ page: 1, limit: 1, total: 0 })
  })

  it('缺响应或 source=offline 都算离线', () => {
    expect(honorWallOffline(null)).toBe(true)
    expect(honorWallOffline(wall({ source: 'offline' }))).toBe(true)
    expect(honorWallOffline(wall())).toBe(false)
  })
})

describe('活动文案', () => {
  const campaign = {
    slug: 'spring', badge_id: 'a', badge_ids: ['a'], code: 'CODE',
    title_zh: '春季活动', title_en: 'Spring campaign',
    summary_zh: '领取纪念章', summary_en: 'Claim the badge',
    expires_at: null,
  }

  it('只有中英两版：中文界面取中文，其余语言取英文', () => {
    expect(honorCampaignTitle(campaign, 'zh-CN')).toBe('春季活动')
    expect(honorCampaignTitle(campaign, 'ja')).toBe('Spring campaign')
    expect(honorCampaignSummary(campaign, 'de')).toBe('Claim the badge')
  })

  it('英文缺失时回退中文，标题彻底缺失时用 slug', () => {
    expect(honorCampaignTitle({ ...campaign, title_en: '' }, 'en')).toBe('春季活动')
    expect(honorCampaignTitle({ ...campaign, title_zh: '', title_en: '' }, 'en')).toBe('spring')
  })
})