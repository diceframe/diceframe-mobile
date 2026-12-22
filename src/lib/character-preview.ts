/**
 * 角色卡库列表的展示投影（上游 `project_card_preview` 的消费端）。
 *
 * 等级、身份副标题、属性/AC 高亮与一句话简介都由服务端算好（上游
 * `character_card_projection.py`），移动端不再自己拼规则数值：规则怎么取等级、
 * 哪几个属性值得展示，两边各写一份必然会分叉。这里只做两件事——
 * 把脏数据挡在界面外（本机旧卡、手工导入的 JSON 什么都可能有），
 * 以及给缺少 `card_preview` 的旧服务器退化到卡面自有字段。
 */
import type { CharacterCard, CharacterCardPreviewHighlight } from '@/api/types'

export interface CharacterCardHighlight {
  /** 属性/派生值的 code，大写后直接展示（AC、STR…），与上游卡片一致不做本地化 */
  key: string
  value: string
}

export interface CharacterCardPreviewView {
  /** 等级徽章数值；上游上限 100，非正整数一律视为没有等级 */
  level: number | null
  subtitle: string
  highlights: CharacterCardHighlight[]
  tagline: string
}

/** 与上游 MAX_DISPLAY_LEVEL 同值：超过它的不是等级，是坏存档 */
const MAX_DISPLAY_LEVEL = 100
/** 一屏卡片塞不下更多；上游投影本身最多 3 个，这里只防脏数据 */
const MAX_HIGHLIGHTS = 4

function displayLevel(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (!Number.isInteger(value) || value <= 0 || value > MAX_DISPLAY_LEVEL) return null
  return value
}

/** 折叠空白：副标题与简介都是单行位置，换行会把卡片撑开 */
function collapse(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function highlightValue(value: CharacterCardPreviewHighlight['value'] | unknown): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  return collapse(value)
}

function highlightRows(list: unknown): CharacterCardHighlight[] {
  if (!Array.isArray(list)) return []
  const rows: CharacterCardHighlight[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Partial<CharacterCardPreviewHighlight>
    const key = collapse(item.key).toUpperCase()
    const value = highlightValue(item.value)
    if (!key || !value) continue
    rows.push({ key, value })
    if (rows.length >= MAX_HIGHLIGHTS) break
  }
  return rows
}

/**
 * 卡面字段兜底：没有 `card_preview` 的服务器（以及本机卡）仍按原有字段展示
 * 出身·职业与背景摘要；等级能直接读卡面 `level` 就先读。
 */
export function characterCardPreview(card: CharacterCard | null): CharacterCardPreviewView {
  const preview = card?.card_preview
  const identity = [collapse(card?.race), collapse(card?.class)].filter(Boolean).join(' · ')
  return {
    level: displayLevel(preview?.level) ?? displayLevel(card?.level),
    subtitle: collapse(preview?.subtitle) || identity,
    highlights: highlightRows(preview?.highlights),
    tagline: collapse(preview?.tagline) || collapse(card?.background),
  }
}