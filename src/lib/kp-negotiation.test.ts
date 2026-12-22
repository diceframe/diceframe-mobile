import { describe, expect, it } from 'vitest'

import {
  ADOPT_SUMMARY_LIMIT,
  DEFAULT_KP_MAX_APPEALS,
  DEFAULT_KP_MAX_TURNS,
  adoptRulingPayload,
  appealQuotaExhausted,
  canStartNewAppeal,
  isNegotiationClosed,
  KP_NEGOTIATION_TOPICS,
  latestAdoptableRuling,
  latestGmStance,
  negotiationHistory,
  negotiationTurnCounter,
  parseKpAdoptedRuling,
  parseKpNegotiationReply,
  stanceLabelKey,
  type KpNegotiationEntry,
  type KpNegotiationProgress,
} from './kp-negotiation'

function response(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    kind: 'kp_negotiation',
    reply: '我理解你的顾虑，但这次判定依据是沼泽地带带来的劣势。',
    stance: 'open',
    ruling_memo: '',
    condition: '',
    turn_number: 1,
    max_turns: 3,
    turns_remaining: 2,
    appeals_used: 1,
    max_appeals: 2,
    is_multiplayer: false,
    visibility: 'private',
    round_number: 4,
    ...overrides,
  }
}

function gm(overrides: Partial<KpNegotiationEntry> = {}): KpNegotiationEntry {
  return { role: 'gm', text: 'GM 回复', ...overrides }
}

function player(text = '我要求复核这次判定'): KpNegotiationEntry {
  return { role: 'player', text }
}

function progress(overrides: Partial<KpNegotiationProgress> = {}): KpNegotiationProgress {
  return {
    entries: [player(), gm({ stance: 'open' })],
    turnNumber: 1,
    maxTurns: DEFAULT_KP_MAX_TURNS,
    appealsUsed: 1,
    maxAppeals: DEFAULT_KP_MAX_APPEALS,
    adoptedRound: null,
    ...overrides,
  }
}

describe('parseKpNegotiationReply', () => {
  it('归一化服务端协商响应', () => {
    expect(parseKpNegotiationReply(response())).toEqual({
      reply: '我理解你的顾虑，但这次判定依据是沼泽地带带来的劣势。',
      stance: 'open',
      rulingMemo: '',
      condition: '',
      turnNumber: 1,
      maxTurns: 3,
      appealsUsed: 1,
      maxAppeals: 2,
      isMultiplayer: false,
      visibility: 'private',
    })
  })

  it.each([
    ['非对象', null],
    ['失败响应', response({ ok: false })],
    ['kind 不符', response({ kind: 'kp_table_talk' })],
    ['空回复', response({ reply: '   ' })],
    ['回复类型不对', response({ reply: 42 })],
    ['未知立场', response({ stance: 'bargain' })],
    ['turn_number 缺失', response({ turn_number: undefined })],
    ['turn_number 是脏值', response({ turn_number: '第一回合' })],
  ])('%s 一律当坏响应', (_label, payload) => {
    expect(parseKpNegotiationReply(payload)).toBeNull()
  })

  it('缺 max_turns / max_appeals / appeals_used 时退回服务端常量，不把脏值传下去', () => {
    const reply = parseKpNegotiationReply(response({
      max_turns: undefined, max_appeals: -1, appeals_used: '2',
    }))
    expect(reply).toMatchObject({ maxTurns: DEFAULT_KP_MAX_TURNS, maxAppeals: DEFAULT_KP_MAX_APPEALS, appealsUsed: 0 })
  })

  it('只有 rule_path / clarified 的备忘才可能被采纳', () => {
    const memo = { ruling_memo: '下一轮可用侦查替代', condition: '必须在下一轮首次行动使用' }
    expect(parseKpNegotiationReply(response({ stance: 'rule_path', ...memo }))).toMatchObject({
      stance: 'rule_path',
      rulingMemo: '下一轮可用侦查替代',
      condition: '必须在下一轮首次行动使用',
    })
    // 服务端对 open / ruling_stands 会清空备忘；万一没清，客户端也不显示可采纳裁决
    expect(parseKpNegotiationReply(response({ stance: 'open', ...memo }))).toMatchObject({
      rulingMemo: '',
      condition: '',
    })
    expect(parseKpNegotiationReply(response({ stance: 'ruling_stands', ...memo }))).toMatchObject({
      rulingMemo: '',
      condition: '',
    })
    // clarified 只说明事实，没有条件
    expect(parseKpNegotiationReply(response({ stance: 'clarified', ...memo }))).toMatchObject({
      rulingMemo: '下一轮可用侦查替代',
      condition: '',
    })
  })

  it('多人局按 party 处理，缺 visibility 时按私密处理', () => {
    expect(parseKpNegotiationReply(response({ visibility: 'party', is_multiplayer: true }))).toMatchObject({
      visibility: 'party',
      isMultiplayer: true,
    })
    expect(parseKpNegotiationReply(response({ visibility: undefined }))).toMatchObject({
      visibility: 'private',
      isMultiplayer: false,
    })
  })
})

describe('parseKpAdoptedRuling', () => {
  const adopted = {
    ok: true,
    kind: 'kp_negotiation_ruling',
    directive_id: 'd1',
    target_round: 5,
    ruling_memo: '下一轮可用侦查替代',
    condition: '',
    visibility: 'party',
  }

  it('采纳成功要求公开投影与目标轮次', () => {
    expect(parseKpAdoptedRuling(adopted)).toEqual({
      targetRound: 5,
      rulingMemo: '下一轮可用侦查替代',
      condition: '',
    })
  })

  it.each([
    ['非公开投影', { ...adopted, visibility: 'private' }],
    ['可见性缺失', { ...adopted, visibility: undefined }],
    ['ok 不为 true', { ...adopted, ok: false }],
    ['kind 不符', { ...adopted, kind: 'kp_negotiation' }],
    ['目标轮次为 0', { ...adopted, target_round: 0 }],
    ['目标轮次是脏值', { ...adopted, target_round: '五' }],
    ['不是对象', 'ok'],
  ])('%s 当坏响应', (_label, payload) => {
    expect(parseKpAdoptedRuling(payload)).toBeNull()
  })
})

describe('stance 与可采纳裁决', () => {
  it('取最近一次 GM 表态，忽略玩家条目', () => {
    expect(latestGmStance([])).toBe('')
    expect(latestGmStance([player()])).toBe('')
    expect(latestGmStance([gm({ stance: 'open' }), player(), gm({ stance: 'rule_path' })])).toBe('rule_path')
  })

  it('只把 rule_path / clarified 且有备忘的 GM 条目当成可采纳裁决', () => {
    const offer = gm({ stance: 'rule_path', rulingMemo: '可用侦查替代' })
    expect(latestAdoptableRuling([
      gm({ stance: 'clarified', rulingMemo: '这条线索你确实见过' }),
      offer,
      player('再确认一次'),
    ])).toBe(offer)
    expect(latestAdoptableRuling([
      gm({ stance: 'rule_path', rulingMemo: '' }),
      gm({ stance: 'ruling_stands', rulingMemo: '维持原判' }),
      gm({ stance: 'open', rulingMemo: '顺口给的备忘' }),
      player(),
    ])).toBeNull()
  })

  it('立场标签覆盖四种立场与空立场', () => {
    expect(stanceLabelKey('rule_path')).toBe('kpNegotiateStanceRulePath')
    expect(stanceLabelKey('clarified')).toBe('kpNegotiateStanceClarified')
    expect(stanceLabelKey('ruling_stands')).toBe('kpNegotiateStanceRulingStands')
    expect(stanceLabelKey('open')).toBe('kpNegotiateStanceOpen')
    expect(stanceLabelKey('')).toBe('kpNegotiateStanceOpen')
  })

  it('申诉类型表与上游一致，可留空', () => {
    expect(KP_NEGOTIATION_TOPICS.map((choice) => choice.id)).toEqual([
      'explain_ruling', 'alternate_skill', 'clarify_fact', 'rule_resource',
    ])
  })
})

describe('协商关闭判定', () => {
  it('还在谈的时候允许继续', () => {
    expect(isNegotiationClosed(progress())).toBe(false)
  })

  it.each([
    ['玩家回合用尽', { turnNumber: 3 }],
    ['GM 维持原判', { entries: [player(), gm({ stance: 'ruling_stands' })] }],
    ['事实已澄清', { entries: [player(), gm({ stance: 'clarified' })] }],
    ['已采纳裁决', { adoptedRound: 5 }],
    ['配额用尽且还没开谈', { entries: [], appealsUsed: 2 }],
  ])('%s 时关闭', (_label, overrides) => {
    expect(isNegotiationClosed(progress(overrides))).toBe(true)
  })

  it('rule_path 仍可继续，配额用尽但已有对话时由服务端裁决', () => {
    expect(isNegotiationClosed(progress({ entries: [player(), gm({ stance: 'rule_path', rulingMemo: 'x' })] }))).toBe(false)
    expect(isNegotiationClosed(progress({ appealsUsed: 2 }))).toBe(false)
  })

  it('配额边界', () => {
    expect(appealQuotaExhausted([], 1, 2)).toBe(false)
    expect(appealQuotaExhausted([], 2, 2)).toBe(true)
    expect(appealQuotaExhausted([player()], 2, 2)).toBe(false)
    expect(canStartNewAppeal(1, 2)).toBe(true)
    expect(canStartNewAppeal(2, 2)).toBe(false)
  })

  it('缺省的 maxTurns / maxAppeals 时不会误判成已关闭', () => {
    expect(isNegotiationClosed(progress({ turnNumber: 0 }))).toBe(false)
  })
})

describe('轮次、历史与采纳载荷', () => {
  it('轮次提示显示这一次要发的回合号', () => {
    expect(negotiationTurnCounter(0, 3)).toEqual({ turn: 1, max: 3 })
    expect(negotiationTurnCounter(1, 3)).toEqual({ turn: 2, max: 3 })
    expect(negotiationTurnCounter(9, 3)).toEqual({ turn: 3, max: 3 })
    expect(negotiationTurnCounter(0, 0)).toEqual({ turn: 1, max: DEFAULT_KP_MAX_TURNS })
  })

  it('history 只带 role/text，丢掉空文本', () => {
    expect(negotiationHistory([player(' 甲 '), gm({ stance: 'open', text: '乙' }), player('   ')])).toEqual([
      { role: 'player', text: '甲' },
      { role: 'gm', text: '乙' },
    ])
    expect(negotiationHistory([])).toEqual([])
  })

  it('采纳载荷用玩家第一条发言做摘要，超长截断', () => {
    const long = '很'.repeat(ADOPT_SUMMARY_LIMIT + 20)
    const offer = gm({ stance: 'rule_path', rulingMemo: '下一轮可用侦查替代', condition: '下一轮首次行动' })
    expect(adoptRulingPayload([player(long), offer], offer)).toEqual({
      ruling_memo: '下一轮可用侦查替代',
      condition: '下一轮首次行动',
      summary: '很'.repeat(ADOPT_SUMMARY_LIMIT),
    })
  })

  it('没有玩家发言时摘要退回裁决原文，没有备忘时不可采纳', () => {
    const offer = gm({ stance: 'clarified', rulingMemo: '这条线索你确实见过' })
    expect(adoptRulingPayload([offer], offer)).toMatchObject({ summary: '这条线索你确实见过' })
    expect(adoptRulingPayload([], gm({ stance: 'rule_path', rulingMemo: '   ' }))).toBeNull()
    expect(adoptRulingPayload([player()], {} as Partial<KpNegotiationEntry>)).toBeNull()
  })
})