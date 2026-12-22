/**
 * 裁决协商（桌外申诉）在 store 里的生命周期：日志与配额按入局代次隔离、
 * 迟到响应不得写回、缺端点只隐藏入口、采纳载荷取自玩家原话。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { configureApiClient } from '@/api/client'
import type { PlayerIdentity } from '@/lib/player-identity'
import { useSettingsStore } from '@/stores/settings'
import { createGameStream } from '@/stream/gameStream'
import { selectKpNegotiationClosed, selectKpNegotiationOffer, useGameStore } from './game'

vi.mock('@/stream/gameStream', () => ({
  createGameStream: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })),
}))
vi.mock('@/stores/settings', async () => {
  const { create } = await import('zustand')
  return {
    useSettingsStore: create(() => ({
      baseUrl: 'https://table.example', token: null,
      serverSessionTokens: { 'https://table.example': 'session' }, shares: {}, activeShareGame: null,
    })),
    activeIdentityOf: (state: { shares: Record<string, unknown>; activeShareGame: string | null }) => state.shares[state.activeShareGame ?? ''] ?? null,
  }
})

const exchange = {
  id: 'q1', actor_uid: 'u1', actor_name: '调查员', question: '问题', answer: '公开回答',
  round: 3, created_at: '2026-09-08T00:00:00Z', visibility: 'party',
}

function negotiateResponse(overrides: Record<string, unknown> = {}) {
  return {
    ok: true, kind: 'kp_negotiation', reply: '维持原判：沼泽地形带来劣势。',
    stance: 'open', ruling_memo: '', condition: '',
    turn_number: 1, max_turns: 3, turns_remaining: 2,
    appeals_used: 1, max_appeals: 2, is_multiplayer: false,
    visibility: 'private', round_number: 3,
    ...overrides,
  }
}

const adoptedResponse = {
  ok: true, kind: 'kp_negotiation_ruling', directive_id: 'd1', target_round: 4,
  ruling_memo: '下一轮可用侦查替代', condition: '下一轮首次行动使用', visibility: 'party',
}

const fetchMock = vi.fn()
let negotiateStatus: number
let negotiatePayload: unknown
let negotiateReply: () => Promise<Response>
let adoptReply: () => Promise<Response>
let setTableTalk: (value: unknown) => void

function json(data: unknown, status = 200) { return new Response(JSON.stringify(data), { status }) }
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
async function settle() {
  for (let index = 0; index < 100; index += 1) await Promise.resolve()
}
function pathOf(call: unknown[]): string {
  return new URL(call[0] as string).pathname
}
function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as { body: string }).body) as Record<string, unknown>
}
function negotiateCalls(): unknown[][] {
  return fetchMock.mock.calls.filter((call) => pathOf(call).endsWith('/kp-negotiate'))
}
function adoptCalls(): unknown[][] {
  return fetchMock.mock.calls.filter((call) => pathOf(call).endsWith('/kp-negotiate/adopt'))
}

beforeEach(() => {
  useGameStore.getState().leave()
  useSettingsStore.setState({
    baseUrl: 'https://table.example', token: null,
    serverSessionTokens: { 'https://table.example': 'session' }, shares: {}, activeShareGame: null,
  })
  configureApiClient({
    baseUrl: 'https://table.example', token: null, sessionToken: 'session',
    share: { game: 'g', user: 'u1' }, onUnauthorized: undefined,
  })
  let tableTalk: unknown = { ok: true, exchanges: [] }
  setTableTalk = (value) => { tableTalk = value }
  negotiateStatus = 200
  negotiatePayload = undefined
  vi.mocked(createGameStream).mockClear()
  negotiateReply = async () => json(negotiatePayload ?? negotiateResponse())
  adoptReply = async () => json(adoptedResponse)
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string, init?: { body?: string }) => {
    void init
    const path = new URL(url).pathname
    if (path.endsWith('/config')) return json({})
    if (path.endsWith('/characters')) return json({ players: [{ user_id: 'u1' }, { user_id: 'u2' }] })
    if (path.endsWith('/private-log')) return json({ messages: [] })
    if (path.endsWith('/table-talk')) return json(tableTalk)
    if (path.endsWith('/kp-negotiate/adopt')) return adoptReply()
    if (path.endsWith('/kp-negotiate')) return negotiateReply()
    if (path.endsWith('/kp-question')) return json({ ok: true, kind: 'kp_table_talk', answer: '私密回答', visibility: 'private', advanced: false, action_consumed: false })
    if (path.endsWith('/log')) return json({ log: [{ round: 3 }], total_pages: 1 })
    if (path.endsWith('/map')) return json({ locations: [] })
    return json({ state: 'active_input', round_number: 3 })
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  useGameStore.getState().leave()
  vi.unstubAllGlobals()
})

async function enter() {
  useGameStore.getState().enter('g')
  await settle()
  fetchMock.mockClear()
}

describe('协商回合', () => {
  it('一问一答写进本地日志，并同步服务端给的轮次与配额', async () => {
    await enter()
    await useGameStore.getState().negotiateKp('我要求复核这次判定')
    const state = useGameStore.getState()
    expect(state.kpNegotiateLog).toEqual([
      { role: 'player', text: '我要求复核这次判定' },
      { role: 'gm', text: '维持原判：沼泽地形带来劣势。', stance: 'open', rulingMemo: '', condition: '' },
    ])
    expect(state).toMatchObject({
      kpNegotiateTurn: 1, kpNegotiateMaxTurns: 3, kpNegotiateAppealsUsed: 1,
      kpNegotiateMaxAppeals: 2, kpNegotiateMultiplayer: false, kpNegotiateError: '',
      kpNegotiateSupported: true,
    })
    // history 只回传文本，且首回合为空
    expect(bodyOf(negotiateCalls()[0])).toMatchObject({ history: [], topic: '' })
  })

  it('第二回合把已有对话当 history 传上去，且不消耗行动、不动回合日志', async () => {
    await enter()
    negotiateReply = async () => {
      negotiateReply = async () => json(negotiateResponse({ turn_number: 2, appeals_used: 1 }))
      return json(negotiateResponse())
    }
    await useGameStore.getState().negotiateKp('我要求复核这次判定')
    await useGameStore.getState().negotiateKp('那换成侦查呢')
    expect(bodyOf(negotiateCalls()[1]).history).toEqual([
      { role: 'player', text: '我要求复核这次判定' },
      { role: 'gm', text: '维持原判：沼泽地形带来劣势。' },
    ])
    expect(pathOf(negotiateCalls()[1])).toBe('/api/games/g/kp-negotiate')
    expect(fetchMock.mock.calls.some((call) => pathOf(call).includes('/action'))).toBe(false)
    expect(useGameStore.getState().log).toEqual([{ round: 3 }])
  })

  it('同一时刻只发一次', async () => {
    await enter()
    const pending = deferred<Response>()
    negotiateReply = () => pending.promise
    const first = useGameStore.getState().negotiateKp('我要求复核')
    await useGameStore.getState().negotiateKp('重复提交')
    expect(useGameStore.getState().kpNegotiateBusy).toBe(true)
    expect(negotiateCalls()).toHaveLength(1)
    pending.resolve(json(negotiateResponse()))
    await first
    expect(useGameStore.getState().kpNegotiateBusy).toBe(false)
  })

  it('GM 定论后不再发包', async () => {
    await enter()
    negotiateReply = async () => json(negotiateResponse({ stance: 'ruling_stands' }))
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(selectKpNegotiationClosed(useGameStore.getState())).toBe(true)
    fetchMock.mockClear()
    await useGameStore.getState().negotiateKp('再问一次')
    expect(negotiateCalls()).toHaveLength(0)
  })

  it('多人局按 party 只刷新桌边频道', async () => {
    await enter()
    negotiateReply = async () => json(negotiateResponse({ visibility: 'party', is_multiplayer: true, exchange }))
    setTableTalk({ ok: true, exchanges: [exchange] })
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(fetchMock.mock.calls.map(pathOf)).toEqual([
      '/api/games/g/kp-negotiate', '/api/games/g/table-talk',
    ])
    expect(useGameStore.getState()).toMatchObject({
      kpNegotiateMultiplayer: true, tableTalk: [exchange],
    })
  })

  it('坏响应保留可见错误但不写日志，也不误判成不支持', async () => {
    await enter()
    negotiateReply = async () => json({ ok: true, kind: 'kp_negotiation', reply: '', stance: 'open' })
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(useGameStore.getState().kpNegotiateLog).toEqual([])
    expect(useGameStore.getState().kpNegotiateError).not.toBe('')
    expect(useGameStore.getState().kpNegotiateSupported).not.toBe(false)
  })

  it('服务端限制（400）保留错误，配额不变', async () => {
    await enter()
    negotiateReply = async () => json({ ok: false, code: 'appeal_round_limit_reached' }, 400)
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(useGameStore.getState()).toMatchObject({ kpNegotiateError: expect.any(String), kpNegotiateAppealsUsed: 0, kpNegotiateBusy: false })
    expect(useGameStore.getState().kpNegotiateError).not.toBe('')
  })

  it('没有认领角色不发包', async () => {
    await enter()
    useGameStore.setState({ players: [] })
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(useGameStore.getState().kpNegotiateError).not.toBe('')
  })
})

describe('采纳裁决', () => {
  it('用玩家第一条发言做摘要，采纳后记下目标轮次并刷新桌边频道', async () => {
    await enter()
    negotiateReply = async () => json(negotiateResponse({
      stance: 'rule_path', ruling_memo: '下一轮可用侦查替代', condition: '下一轮首次行动使用',
    }))
    await useGameStore.getState().negotiateKp('我要求复核这次判定')
    const offer = selectKpNegotiationOffer(useGameStore.getState())
    expect(offer).toMatchObject({ stance: 'rule_path', rulingMemo: '下一轮可用侦查替代' })
    expect(selectKpNegotiationClosed(useGameStore.getState())).toBe(false)

    fetchMock.mockClear()
    setTableTalk({ ok: true, exchanges: [exchange] })
    await useGameStore.getState().adoptKpRuling()
    expect(bodyOf(adoptCalls()[0])).toEqual({
      ruling_memo: '下一轮可用侦查替代',
      condition: '下一轮首次行动使用',
      summary: '我要求复核这次判定',
    })
    expect(fetchMock.mock.calls.map(pathOf)).toEqual([
      '/api/games/g/kp-negotiate/adopt', '/api/games/g/table-talk',
    ])
    const state = useGameStore.getState()
    expect(state).toMatchObject({ kpNegotiateAdoptedRound: 4, kpNegotiateAdoptBusy: false })
    expect(selectKpNegotiationClosed(state)).toBe(true)
  })

  it('没有可采纳裁决或已采纳时什么都不发', async () => {
    await enter()
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(selectKpNegotiationOffer(useGameStore.getState())).toBeNull()
    await useGameStore.getState().adoptKpRuling()
    expect(adoptCalls()).toHaveLength(0)

    useGameStore.setState({ kpNegotiateAdoptedRound: 4 })
    await useGameStore.getState().adoptKpRuling()
    expect(adoptCalls()).toHaveLength(0)
  })

  it('采纳失败保留错误，不写目标轮次', async () => {
    await enter()
    negotiateReply = async () => json(negotiateResponse({ stance: 'clarified', ruling_memo: '这条线索你确实见过' }))
    await useGameStore.getState().negotiateKp('我要求复核')
    adoptReply = async () => json({ ok: false, code: 'ruling_round_limit_reached' }, 400)
    await useGameStore.getState().adoptKpRuling()
    expect(useGameStore.getState()).toMatchObject({ kpNegotiateAdoptedRound: null, kpNegotiateAdoptBusy: false })
    expect(useGameStore.getState().kpNegotiateError).not.toBe('')
  })
})

describe('协商的生命周期隔离', () => {
  it('离局清空对话与忙碌态', async () => {
    await enter()
    await useGameStore.getState().negotiateKp('我要求复核')
    useGameStore.getState().leave()
    expect(useGameStore.getState()).toMatchObject({
      kpNegotiateLog: [], kpNegotiateTurn: 0, kpNegotiateBusy: false,
      kpNegotiateAdoptedRound: null, kpNegotiateError: '',
    })
  })

  it('离局后重进同一局，旧请求不能把对话写回来', async () => {
    await enter()
    const pending = deferred<Response>()
    negotiateReply = () => pending.promise
    const request = useGameStore.getState().negotiateKp('旧申诉')
    useGameStore.getState().leave()
    await enter()
    pending.resolve(json(negotiateResponse()))
    await request
    expect(useGameStore.getState().kpNegotiateLog).toEqual([])
    expect(useGameStore.getState().kpNegotiateBusy).toBe(false)
  })

  it('换身份清空对话并丢弃旧身份的响应', async () => {
    await enter()
    const pending = deferred<Response>()
    negotiateReply = () => pending.promise
    const request = useGameStore.getState().negotiateKp('旧申诉')
    const identity = { game: 'g', user: 'u2' } as PlayerIdentity
    useSettingsStore.setState({ shares: { g: identity }, activeShareGame: 'g' })
    expect(useGameStore.getState()).toMatchObject({ kpNegotiateLog: [], kpNegotiateBusy: false, userId: '' })
    configureApiClient({ share: identity })
    await settle()
    pending.resolve(json(negotiateResponse()))
    await request
    expect(useGameStore.getState()).toMatchObject({ userId: 'u2', kpNegotiateLog: [] })
  })

  it('reset/restart 清空进行中的协商', async () => {
    await enter()
    for (const action of ['resetGame', 'restartGame'] as const) {
      await useGameStore.getState().negotiateKp('我要求复核')
      expect(useGameStore.getState().kpNegotiateLog).not.toEqual([])
      await useGameStore.getState()[action]()
      expect(useGameStore.getState().kpNegotiateLog).toEqual([])
    }
  })

  it('resetKpNegotiation 只清本次对话，保留已用配额', async () => {
    await enter()
    await useGameStore.getState().negotiateKp('我要求复核')
    useGameStore.getState().resetKpNegotiation()
    expect(useGameStore.getState()).toMatchObject({
      kpNegotiateLog: [], kpNegotiateTurn: 0, kpNegotiateAppealsUsed: 1, kpNegotiateMaxAppeals: 2,
    })
  })

  it('回合推进后申诉配额与已采纳轮次归零，但已谈好的对话保留', async () => {
    await enter()
    negotiateReply = async () => json(negotiateResponse({
      stance: 'rule_path', ruling_memo: '下一轮可用侦查替代', condition: '下一轮首次行动',
    }))
    await useGameStore.getState().negotiateKp('我要求复核')
    await useGameStore.getState().adoptKpRuling()
    expect(useGameStore.getState()).toMatchObject({ kpNegotiateAppealsUsed: 1, kpNegotiateAdoptedRound: 4 })

    // 服务端按回合记账：新一轮的配额是新的，上一轮“已采纳”也不该继续拦住采纳
    fetchMock.mockImplementation(async (url: string) => {
      const path = new URL(url).pathname
      if (path.endsWith('/config')) return json({})
      if (path.endsWith('/characters')) return json({ players: [{ user_id: 'u1' }, { user_id: 'u2' }] })
      if (path.endsWith('/private-log')) return json({ messages: [] })
      if (path.endsWith('/table-talk')) return json({ ok: true, exchanges: [] })
      if (path.endsWith('/log')) return json({ log: [{ round: 4 }], total_pages: 1 })
      if (path.endsWith('/map')) return json({ locations: [] })
      return json({ state: 'active_input', round_number: 4 })
    })
    await useGameStore.getState().refresh()
    expect(useGameStore.getState()).toMatchObject({
      kpNegotiateAppealsUsed: 0, kpNegotiateAdoptedRound: null,
      // 备忘录还在：下一轮采纳仍然是合法动作，不必重谈
      kpNegotiateLog: [
        { role: 'player', text: '我要求复核' },
        { role: 'gm', text: '维持原判：沼泽地形带来劣势。', stance: 'rule_path', rulingMemo: '下一轮可用侦查替代', condition: '下一轮首次行动' },
      ],
    })
  })
})

describe('缺端点与提问共存', () => {
  it('404 隐藏协商入口且不报错，提问照常可用', async () => {
    await enter()
    negotiateStatus = 404
    negotiateReply = async () => json({}, negotiateStatus)
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(useGameStore.getState()).toMatchObject({
      kpNegotiateSupported: false, kpNegotiateError: '', kpNegotiateBusy: false,
    })
    fetchMock.mockClear()
    await useGameStore.getState().askKp('问题')
    expect(useGameStore.getState().kpQuestionAnswer).toBe('私密回答')
  })

  it('提问缺端点不影响协商端点已探测到的能力', async () => {
    await enter()
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(useGameStore.getState().kpNegotiateSupported).toBe(true)
    expect(useGameStore.getState().kpQuestionSupported).toBeNull()
  })

  it('协商端点 405 与 404 同样按缺功能处理', async () => {
    await enter()
    negotiateReply = async () => json({}, 405)
    await useGameStore.getState().negotiateKp('我要求复核')
    expect(useGameStore.getState().kpNegotiateSupported).toBe(false)
  })
})