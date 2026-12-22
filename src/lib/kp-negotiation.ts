/**
 * KP 裁决协商（桌外申诉）的契约解析与状态推导，对齐上游
 * frontend-v2/src/components/play/KpQuestionDialog.vue 与主仓库
 * src/commands/kp_questions.py、src/webui/services/kp_questions.py。
 *
 * POST /games/{key}/kp-negotiate        —— 一次一问；history 只回传文本，服务端按其中的
 *                                          player 条数推 turn_number（min(3, 已问回合 + 1)）
 * POST /games/{key}/kp-negotiate/adopt  —— 把 ruling_memo 变成下一轮的临时裁决指令，
 *                                          同时公开写进桌边频道
 *
 * 协商不消耗行动、不推进回合、不改回合状态。服务端限位：每轮申诉 2 次
 * （MAX_APPEALS_PER_ROUND）、每次申诉 3 个玩家回合（MAX_NEGOTIATION_TURNS）、
 * 采纳每轮每席 2 次。客户端只把这些限位换算成「还能不能继续」的显示，
 * 真正的拒绝仍由服务端 400 兜底——不要用本地判定替代服务端判定。
 */
import type { KpNegotiateResponse, KpAdoptRulingResponse, KpNegotiationStance } from '@/api/types'
import type { TKey } from '@/i18n/keyset'

/** 服务端 MAX_NEGOTIATION_TURNS；响应缺 max_turns 时用它显示轮次上限。 */
export const DEFAULT_KP_MAX_TURNS = 3
/** 服务端 MAX_APPEALS_PER_ROUND；响应缺 max_appeals 时用它显示配额。 */
export const DEFAULT_KP_MAX_APPEALS = 2
/** 采纳摘要上限：服务端只取前 160 字，这里按上游组件截 140 字，留出省略号余量。 */
export const ADOPT_SUMMARY_LIMIT = 140

export type KpNegotiationTopic =
  | 'explain_ruling'
  | 'alternate_skill'
  | 'clarify_fact'
  | 'rule_resource'

export interface KpNegotiationTopicChoice {
  id: KpNegotiationTopic
  labelKey: TKey
}

/** 申诉类型只是提示模型的标签，可留空；选项与顺序对齐上游 topicChoices。 */
export const KP_NEGOTIATION_TOPICS: readonly KpNegotiationTopicChoice[] = [
  { id: 'explain_ruling', labelKey: 'kpNegotiateTopicExplainRuling' },
  { id: 'alternate_skill', labelKey: 'kpNegotiateTopicAlternateSkill' },
  { id: 'clarify_fact', labelKey: 'kpNegotiateTopicClarifyFact' },
  { id: 'rule_resource', labelKey: 'kpNegotiateTopicRuleResource' },
]

/** 一条协商记录：玩家发言，或 GM 带立场/裁决备忘的回应。 */
export interface KpNegotiationEntry {
  role: 'player' | 'gm'
  text: string
  /** 只有服务端表态的 GM 条目有立场；玩家条目永远没有。 */
  stance?: KpNegotiationStance
  /** 仅 rule_path / clarified 会带可用裁决备忘 */
  rulingMemo?: string
  condition?: string
}

/** 协商响应的干净投影：字段已校验并归一，缺省值取服务端常量。 */
export interface KpNegotiationReply {
  reply: string
  stance: KpNegotiationStance
  rulingMemo: string
  condition: string
  turnNumber: number
  maxTurns: number
  appealsUsed: number
  maxAppeals: number
  isMultiplayer: boolean
  /** party = 多人局：服务端已把这条申诉公开写进桌边频道 */
  visibility: 'private' | 'party'
}

export interface KpAdoptedRuling {
  targetRound: number
  rulingMemo: string
  condition: string
}

/** 采纳请求体：字段名与服务端一致（Web 端也直接透传）。 */
export interface KpAdoptRulingPayload {
  ruling_memo: string
  condition: string
  summary: string
}

const NEGOTIATION_STANCES: readonly KpNegotiationStance[] = [
  'open',
  'ruling_stands',
  'rule_path',
  'clarified',
]

/** 服务端只把 open / ruling_stands / rule_path / clarified 之外的值归一到 ruling_stands。 */
function stanceOf(value: unknown): KpNegotiationStance | null {
  return NEGOTIATION_STANCES.includes(value as KpNegotiationStance)
    ? (value as KpNegotiationStance)
    : null
}

/** 计数类字段：非有限数或负数一律当缺失，绝不把脏值传给界面。 */
function countOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined
}

/**
 * 解析协商响应；形状不对返回 null（由 API 层抛 ApiError INVALID_RESPONSE）。
 * ruling_memo/condition 只在服务端认可的立场下保留：open / ruling_stands 的备忘
 * 不可能是可采纳裁决，留着只会让界面弹出一个点了也没用的「采纳」按钮。
 */
export function parseKpNegotiationReply(raw: unknown): KpNegotiationReply | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<KpNegotiateResponse>
  if (value.ok !== true || value.kind !== 'kp_negotiation') return null
  if (typeof value.reply !== 'string' || !value.reply.trim()) return null
  const stance = stanceOf(value.stance)
  const turnNumber = countOf(value.turn_number)
  if (!stance || turnNumber === undefined) return null
  const maxTurns = countOf(value.max_turns)
  const maxAppeals = countOf(value.max_appeals)
  const memo = typeof value.ruling_memo === 'string' ? value.ruling_memo.trim() : ''
  const condition = typeof value.condition === 'string' ? value.condition.trim() : ''
  const adoptable = stance === 'rule_path' || stance === 'clarified'
  return {
    reply: value.reply.trim(),
    stance,
    rulingMemo: adoptable ? memo : '',
    condition: stance === 'rule_path' ? condition : '',
    turnNumber,
    maxTurns: maxTurns && maxTurns > 0 ? maxTurns : DEFAULT_KP_MAX_TURNS,
    appealsUsed: countOf(value.appeals_used) ?? 0,
    maxAppeals: maxAppeals && maxAppeals > 0 ? maxAppeals : DEFAULT_KP_MAX_APPEALS,
    isMultiplayer: value.is_multiplayer === true,
    visibility: value.visibility === 'party' ? 'party' : 'private',
  }
}

/**
 * 解析采纳响应；visibility 必须是 party——采纳的裁决要公开进桌边频道，
 * 非公开投影说明服务端契约变了，按坏响应处理而不是静默当成私密成功。
 */
export function parseKpAdoptedRuling(raw: unknown): KpAdoptedRuling | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<KpAdoptRulingResponse>
  if (value.ok !== true || value.kind !== 'kp_negotiation_ruling') return null
  if (value.visibility !== 'party') return null
  const targetRound = countOf(value.target_round)
  if (targetRound === undefined || targetRound < 1) return null
  return {
    targetRound,
    rulingMemo: typeof value.ruling_memo === 'string' ? value.ruling_memo.trim() : '',
    condition: typeof value.condition === 'string' ? value.condition.trim() : '',
  }
}

/** 立场徽章文案；空立场（还没有 GM 表态）显示「澄清中」。 */
export function stanceLabelKey(stance: KpNegotiationStance | ''): TKey {
  if (stance === 'rule_path') return 'kpNegotiateStanceRulePath'
  if (stance === 'clarified') return 'kpNegotiateStanceClarified'
  if (stance === 'ruling_stands') return 'kpNegotiateStanceRulingStands'
  return 'kpNegotiateStanceOpen'
}

/** GM 最近一次表态；用于判断协商是否已经被一锤定音。 */
export function latestGmStance(entries: readonly KpNegotiationEntry[]): KpNegotiationStance | '' {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry.role === 'gm' && entry.stance) return entry.stance
  }
  return ''
}

/** 可采纳的裁决：最近一条带备忘、且立场为 rule_path / clarified 的 GM 发言。 */
export function latestAdoptableRuling(entries: readonly KpNegotiationEntry[]): KpNegotiationEntry | null {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry.role !== 'gm' || !entry.rulingMemo) continue
    if (entry.stance === 'rule_path' || entry.stance === 'clarified') return entry
  }
  return null
}

/**
 * 本轮申诉配额是否已用尽。服务端只在「本次申诉的第一回合」计数并拦截，
 * 所以开过一轮之后服务端才知道超没超；这里只负责还没开始的空日志，
 * 避免重置后又发一个注定 400 的请求。
 */
export function appealQuotaExhausted(
  entries: readonly KpNegotiationEntry[],
  appealsUsed: number,
  maxAppeals: number,
): boolean {
  return entries.length === 0 && appealsUsed >= maxAppeals
}

/** 还能不能再开一轮申诉（重置按钮的可用性，对齐上游 `appealsUsed < maxAppeals`）。 */
export function canStartNewAppeal(appealsUsed: number, maxAppeals: number): boolean {
  return appealsUsed < maxAppeals
}

export interface KpNegotiationProgress {
  entries: readonly KpNegotiationEntry[]
  turnNumber: number
  maxTurns: number
  appealsUsed: number
  maxAppeals: number
  /** 已采纳的轮次；非 null 表示这次协商已经落成裁决，不能再谈 */
  adoptedRound: number | null
}

/**
 * 协商是否已关闭（关闭后只能采纳/关闭面板，不再收输入）。
 * 四条关闭理由与上游一致：已采纳、玩家回合用尽、GM 已定论（ruling_stands / clarified）、
 * 本轮申诉配额用尽。rule_path 与 open 都还能继续谈。
 */
export function isNegotiationClosed(progress: KpNegotiationProgress): boolean {
  if (progress.adoptedRound !== null) return true
  if (progress.turnNumber >= progress.maxTurns) return true
  const stance = latestGmStance(progress.entries)
  if (stance === 'ruling_stands' || stance === 'clarified') return true
  return appealQuotaExhausted(progress.entries, progress.appealsUsed, progress.maxAppeals)
}

/** 输入框旁的轮次提示：显示的是这一次要发的回合号（1..max）。 */
export function negotiationTurnCounter(turnNumber: number, maxTurns: number): { turn: number; max: number } {
  const max = maxTurns > 0 ? Math.floor(maxTurns) : DEFAULT_KP_MAX_TURNS
  const done = turnNumber > 0 ? Math.floor(turnNumber) : 0
  return { turn: Math.min(done + 1, max), max }
}

/**
 * history 载荷：服务端只认 { role, text }，且只取最后 6 条；
 * 空文本条目直接丢掉（服务端同样过滤），避免历史里混进空行占位。
 */
export function negotiationHistory(
  entries: readonly KpNegotiationEntry[],
): { role: 'player' | 'gm'; text: string }[] {
  return entries.flatMap((entry) => {
    const text = entry.text.trim()
    return text ? [{ role: entry.role, text }] : []
  })
}

/**
 * 采纳载荷：summary 用玩家第一条发言（全队桌边记录里的摘要），超出 140 字截断；
 * 没有玩家发言时退回裁决原文，保证摘要永远非空。
 */
export function adoptRulingPayload(
  entries: readonly KpNegotiationEntry[],
  offer: Pick<KpNegotiationEntry, 'rulingMemo' | 'condition'>,
): KpAdoptRulingPayload | null {
  const memo = (offer.rulingMemo ?? '').trim()
  if (!memo) return null
  const firstPitch = entries.find((entry) => entry.role === 'player')?.text.trim() ?? ''
  return {
    ruling_memo: memo,
    condition: (offer.condition ?? '').trim(),
    summary: (firstPitch || memo).slice(0, ADOPT_SUMMARY_LIMIT),
  }
}