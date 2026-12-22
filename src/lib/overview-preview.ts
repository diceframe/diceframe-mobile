/**
 * 对局首页卡片的两段服务端投影（`GameSummary.party_preview` / `GameSummary.last_recap`）的消费端。
 *
 * 队伍成员与「最近一句公开叙述」都已由上游 `webui/services/game_queries.py` 的
 * `_party_preview`（默认 limit=4，只含公开字段）与 `_last_public_recap` 算好；
 * 移动端不再从对局详情里自己拼队伍或叙述，否则两边口径必然分叉。
 * 这里只做两件事：把脏数据挡在卡片外（旧存档、手工改过的 save 什么都可能有），
 * 以及按首页卡片的宽度收口文本长度。
 */
import type { CharacterPortrait } from '@/api/types'

/** 与上游 `_party_preview` 的默认 limit 一致：首页卡片最多叠 4 个头像 */
export const OVERVIEW_PARTY_LIMIT = 4

/**
 * 回顾单行上限。卡片正文宽约 320pt、14px 字号：英文一行约 45 字符，汉字一行约 23 字。
 * 取 48 字符——英文一行读完、中文两行读完，和上游「一句话摘要」的语义一致。
 * 截断放在这里而不是交给 `numberOfLines`：同一段话在 1 列 / 2 列 / 3 列卡片上的
 * 可用宽度不同，交给布局截断会让「哪里出现省略号」随列数漂移，也把整段长文
 * 塞给无障碍朗读。
 */
export const OVERVIEW_RECAP_MAX_CHARS = 48

export interface OverviewPartyMember {
  /** 列表 key：优先 user_id，缺少时退回名字（同名重复由调用方补下标） */
  key: string
  name: string
  portrait: CharacterPortrait | null
}

export interface OverviewPartySummary {
  /** 卡片上要画出来的成员，最多 OVERVIEW_PARTY_LIMIT 个 */
  members: OverviewPartyMember[]
  /** 没画出来的成员数；0 表示全员都显示了 */
  overflow: number
}

export interface OverviewRecapLine {
  text: string
  /** recap = 服务端最近一次公开叙述；scene = 没有回顾时退回的当前场景 */
  source: 'recap' | 'scene'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** 折叠空白：回顾和名字都占单行位置，换行会把卡片撑开（与上游 `" ".join(x.split())` 同义） */
function collapse(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function truncateSingleLine(text: string, limit: number): string {
  // 按码点计数：emoji 这类代理对按 UTF-16 切会留下半个字符
  const chars = Array.from(text)
  if (chars.length <= limit) return text
  const head = chars.slice(0, limit).join('')
  const lastSpace = head.lastIndexOf(' ')
  // 拉丁文在词中间截断会切出半个单词：从尾部空白处收回，但不要因此短掉大半个上限
  const kept = lastSpace >= Math.floor(limit / 2) ? head.slice(0, lastSpace) : head
  return `${kept.trimEnd()}…`
}

function portraitValue(value: unknown): CharacterPortrait | null {
  // 契约里是 `CharacterPortrait | null`，但字段来自存档 JSON：只放行普通对象，
  // 数组 / 字符串 / 数字一律当作「没有头像」。
  return isRecord(value) && !Array.isArray(value) ? (value as CharacterPortrait) : null
}

function partyMember(raw: unknown): OverviewPartyMember | null {
  if (!isRecord(raw)) return null
  // 名字为空（或只有空白）的队友直接裁掉：头像组里一个没名字的圈毫无信息量，只会挤掉
  // 真有名字的队友。也不像上游那样退回 user_id——那是一串 id，画在头像旁边只是噪声。
  const name = collapse(raw.character_name)
  if (!name) return null
  return {
    key: collapse(raw.user_id) || name,
    name,
    portrait: portraitValue(raw.portrait),
  }
}

/**
 * 队伍摘要一行。参数按 `unknown` 收：旧服务器根本没有 `party_preview`，
 * 旧存档里的 JSON 也不保证是数组，任何形状都不能把整张卡片打崩。
 */
export function overviewPartySummary(preview: unknown): OverviewPartySummary {
  if (!Array.isArray(preview)) return { members: [], overflow: 0 }
  const valid: OverviewPartyMember[] = []
  for (const raw of preview) {
    const member = partyMember(raw)
    if (member) valid.push(member)
  }
  if (valid.length <= OVERVIEW_PARTY_LIMIT) return { members: valid, overflow: 0 }
  return { members: valid.slice(0, OVERVIEW_PARTY_LIMIT), overflow: valid.length - OVERVIEW_PARTY_LIMIT }
}

/**
 * 卡片的正文行：优先服务端回顾，真没有时才退回当前场景（旧服务器走这条，显示与今天一致）。
 * 两者不拼接——回顾是一句话摘要，拼上场景只会变成两截互不相干的话。
 */
export function overviewRecapLine(game: {
  last_recap?: unknown
  scene?: unknown
}): OverviewRecapLine | null {
  const recap = collapse(game.last_recap)
  if (recap) return { text: truncateSingleLine(recap, OVERVIEW_RECAP_MAX_CHARS), source: 'recap' }
  const scene = collapse(game.scene)
  if (scene) return { text: truncateSingleLine(scene, OVERVIEW_RECAP_MAX_CHARS), source: 'scene' }
  return null
}