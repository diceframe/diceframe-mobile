import { api, ApiError } from './client'
import {
  negotiationHistory,
  parseKpAdoptedRuling,
  parseKpNegotiationReply,
  type KpAdoptRulingPayload,
  type KpAdoptedRuling,
  type KpNegotiationEntry,
  type KpNegotiationReply,
  type KpNegotiationTopic,
} from '@/lib/kp-negotiation'

/**
 * 与提问同一上限（服务端 MAX_ACTION_CHARS 也按这个量级拦 QUESTION_TOO_LONG）；
 * 申诉独立于行动端点，不消耗行动。
 */
export const MAX_KP_NEGOTIATION_LENGTH = 1000

function gamePath(gameKey: string): string {
  return `/games/${encodeURIComponent(gameKey)}/kp-negotiate`
}

/**
 * 一次协商回合。history 只回传文本：服务端据此推 turn_number 与已用玩家回合数，
 * 立场与裁决备忘不参与后续推理，所以不往上传。
 * 响应形状不对就抛 502 INVALID_RESPONSE，不让半截数据进界面。
 */
export async function negotiateKp(
  gameKey: string,
  message: string,
  history: readonly KpNegotiationEntry[],
  topic: KpNegotiationTopic | '',
): Promise<KpNegotiationReply> {
  const text = message.trim()
  if (!text || text.length > MAX_KP_NEGOTIATION_LENGTH) {
    throw new ApiError('Invalid negotiation message', 400, text ? 'QUESTION_TOO_LONG' : 'EMPTY_QUESTION')
  }
  const raw = await api<unknown>(gamePath(gameKey), {
    method: 'POST',
    body: JSON.stringify({ message: text, history: negotiationHistory(history), topic }),
  })
  const reply = parseKpNegotiationReply(raw)
  if (!reply) throw new ApiError('Invalid KP negotiation response', 502, 'INVALID_RESPONSE')
  return reply
}

/** 把 GM 的裁决备忘采纳成下一轮的临时指令；成功即公开到桌边频道。 */
export async function adoptKpNegotiationRuling(
  gameKey: string,
  payload: KpAdoptRulingPayload,
): Promise<KpAdoptedRuling> {
  if (!payload.ruling_memo.trim()) {
    throw new ApiError('Empty ruling memo', 400, 'ruling_memo_required')
  }
  const raw = await api<unknown>(`${gamePath(gameKey)}/adopt`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  const adopted = parseKpAdoptedRuling(raw)
  if (!adopted) throw new ApiError('Invalid KP ruling response', 502, 'INVALID_RESPONSE')
  return adopted
}