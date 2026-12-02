import type { GameDetail, LogEntry } from '@/api/types'

export type GameStateTone = 'default' | 'secondary' | 'success' | 'warning' | 'info'

const STATE_LABELS: Record<string, string> = {
  setup: '准备中',
  waiting: '等待行动',
  action: '行动阶段',
  active_action: '行动阶段',
  resolving: '结算中',
  active_judgment: 'GM 思考中',
  paused: '已暂停',
  ended: '已结束',
}

const STATE_TONES: Record<string, GameStateTone> = {
  active_action: 'success',
  action: 'success',
  active_judgment: 'warning',
  resolving: 'warning',
  waiting: 'secondary',
  setup: 'info',
  paused: 'secondary',
  ended: 'default',
}

export function gameStateLabel(state?: string): string {
  if (!state) return '未知状态'
  return STATE_LABELS[state] ?? state
}

export function gameStateTone(state?: string): GameStateTone {
  return STATE_TONES[state ?? ''] ?? 'secondary'
}

/**
 * 判断两次拉取之间是否写入了新回合：按最新条目的 round 比较。
 * log 第一页满员后，新条目会把旧条目挤到下一页、数组长度不再增长，
 * 不能用长度判断——否则流式“GM 思考中”气泡在正式输出落地后不会清除。
 */
export function hasNewRound(
  previous: LogEntry[] | undefined,
  next: LogEntry[] | undefined,
): boolean {
  const lastRound = (entries: LogEntry[] | undefined) => entries?.[entries.length - 1]?.round
  return lastRound(next) !== lastRound(previous)
}

/**
 * 本局是否只读（对齐上游 PlayView 的 runReadOnly）。
 *
 * GM 准备结团时对局 state 仍停在 active_action / paused，但服务端中间件已拒收全部写请求
 * （409 RUN_READ_ONLY），只看 state 会把输入框留给玩家白白提交，必须同时看 run_lifecycle。
 * 最低服务器版本 3.3.3 已含结团流程，但旧存档的投影里仍可能没有 `run_lifecycle`，
 * 缺省即进行中，与上游默认 {status:'playing'} 一致。
 */
export type RunReadOnly = 'preparing' | 'ended' | null

export function runReadOnlyOf(detail?: Pick<GameDetail, 'state' | 'run_lifecycle'> | null): RunReadOnly {
  const status = detail?.run_lifecycle?.status
  if (status === 'preparing') return 'preparing'
  if (detail?.state === 'ended' || status === 'ended') return 'ended'
  return null
}
