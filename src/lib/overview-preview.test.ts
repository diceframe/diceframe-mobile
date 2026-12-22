import { describe, expect, it } from 'vitest'

import {
  OVERVIEW_PARTY_LIMIT,
  OVERVIEW_RECAP_MAX_CHARS,
  overviewPartySummary,
  overviewRecapLine,
} from './overview-preview'

describe('overviewPartySummary', () => {
  it('旧服务器没有 party_preview（undefined）→ 空结果', () => {
    expect(overviewPartySummary(undefined)).toEqual({ members: [], overflow: 0 })
    expect(overviewPartySummary(null)).toEqual({ members: [], overflow: 0 })
  })

  it('非数组的脏数据 → 空结果，不抛错', () => {
    expect(overviewPartySummary('a,b')).toEqual({ members: [], overflow: 0 })
    expect(overviewPartySummary({ user_id: 'u1' })).toEqual({ members: [], overflow: 0 })
    expect(overviewPartySummary(42)).toEqual({ members: [], overflow: 0 })
  })

  it('正常成员保留名字与头像，key 优先 user_id', () => {
    const summary = overviewPartySummary([
      { user_id: 'u1', character_name: '林墨', portrait: { kind: 'builtin', id: 'dnd5e:0' } },
      { user_id: 'u2', character_name: '  阿九  ' },
    ])
    expect(summary.members).toEqual([
      { key: 'u1', name: '林墨', portrait: { kind: 'builtin', id: 'dnd5e:0' } },
      { key: 'u2', name: '阿九', portrait: null },
    ])
    expect(summary.overflow).toBe(0)
  })

  it('缺 user_id 时 key 退回名字；缺名字的条目直接裁掉', () => {
    const summary = overviewPartySummary([
      { character_name: '林墨' },
      { user_id: 'u2', character_name: '' },
      { user_id: 'u3', character_name: '   ' },
      { user_id: 'u4' },
      { user_id: 'u5', character_name: 42 },
    ])
    expect(summary.members.map((m) => m.key)).toEqual(['林墨'])
  })

  it('跳过 null / 字符串 / 数组等非对象条目', () => {
    const summary = overviewPartySummary([null, '林墨', ['u1'], { user_id: 'u2', character_name: '阿九' }])
    expect(summary.members.map((m) => m.name)).toEqual(['阿九'])
  })

  it('超过上限只留前 4 个，其余给出溢出数', () => {
    const roster = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ user_id: name, character_name: name }))
    const summary = overviewPartySummary(roster)
    expect(summary.members).toHaveLength(OVERVIEW_PARTY_LIMIT)
    expect(summary.members.map((m) => m.name)).toEqual(['a', 'b', 'c', 'd'])
    expect(summary.overflow).toBe(2)
  })

  it('溢出数按有效成员算：空名被裁掉后不算进 +N', () => {
    const roster = [
      { user_id: 'a', character_name: 'a' },
      { user_id: 'b', character_name: 'b' },
      { user_id: 'c', character_name: 'c' },
      { user_id: 'd', character_name: 'd' },
      { user_id: 'e', character_name: ' ' },
    ]
    const summary = overviewPartySummary(roster)
    expect(summary.members).toHaveLength(4)
    expect(summary.overflow).toBe(0)
  })

  it('非有限数 level、畸形 portrait 不影响成员，头像退化为无', () => {
    const summary = overviewPartySummary([
      { user_id: 'u1', character_name: '林墨', level: Number.NaN, portrait: [] },
      { user_id: 'u2', character_name: '阿九', level: Infinity, portrait: 'avatar.png' },
    ])
    expect(summary.members.map((m) => ({ name: m.name, portrait: m.portrait }))).toEqual([
      { name: '林墨', portrait: null },
      { name: '阿九', portrait: null },
    ])
  })
})

describe('overviewRecapLine', () => {
  it('旧服务器没有回顾也没有场景 → null（界面按原有「未开始」处理）', () => {
    expect(overviewRecapLine({})).toBeNull()
    expect(overviewRecapLine({ last_recap: '', scene: '   ' })).toBeNull()
  })

  it('有回顾时用回顾，折叠空白并去首尾', () => {
    expect(overviewRecapLine({ last_recap: '  你推开门，\n  雨声灌进来。 ', scene: '酒馆大堂' })).toEqual({
      text: '你推开门， 雨声灌进来。',
      source: 'recap',
    })
  })

  it('回顾为空才回退场景，两者不拼接', () => {
    expect(overviewRecapLine({ last_recap: '  ', scene: '酒馆大堂' })).toEqual({
      text: '酒馆大堂',
      source: 'scene',
    })
    expect(overviewRecapLine({ scene: '酒馆大堂' })).toEqual({ text: '酒馆大堂', source: 'scene' })
  })

  it('非字符串字段视为空', () => {
    expect(overviewRecapLine({ last_recap: 123, scene: { text: '酒馆' } })).toBeNull()
  })

  it('超长回顾截到上限并以省略号收尾', () => {
    const line = overviewRecapLine({ last_recap: '灯'.repeat(OVERVIEW_RECAP_MAX_CHARS + 20) })
    expect(line?.text).toHaveLength(OVERVIEW_RECAP_MAX_CHARS + 1)
    expect(line?.text.endsWith('…')).toBe(true)
  })

  it('恰好等于上限时不截断', () => {
    const text = '灯'.repeat(OVERVIEW_RECAP_MAX_CHARS)
    expect(overviewRecapLine({ last_recap: text })?.text).toBe(text)
  })

  it('拉丁文不在词中间截断', () => {
    const original = 'the lantern keeper whispers a warning about the drowned bell tower tonight'
    const line = overviewRecapLine({ last_recap: original })
    expect(line?.text.endsWith('…')).toBe(true)
    const kept = line?.text.slice(0, -1) ?? ''
    // 保留部分是原文前缀，且原文紧接着的位置是空白（词边界），不是半个单词
    expect(original.startsWith(kept)).toBe(true)
    expect(original.charAt(kept.length)).toBe(' ')
  })

  it('emoji 不会切出半个代理对', () => {
    const line = overviewRecapLine({ last_recap: '🐉'.repeat(OVERVIEW_RECAP_MAX_CHARS + 4) })
    const chars = Array.from(line?.text ?? '')
    expect(chars).toHaveLength(OVERVIEW_RECAP_MAX_CHARS + 1)
    expect(chars.at(-1)).toBe('…')
  })
})