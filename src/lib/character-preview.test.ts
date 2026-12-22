import { describe, expect, it } from 'vitest'

import type { CharacterCard } from '@/api/types'
import { characterCardPreview } from './character-preview'

describe('characterCardPreview', () => {
  it('读服务端投影：等级、副标题、高亮与简介', () => {
    const card: CharacterCard = {
      character_name: '艾琳',
      race: '精灵',
      class: '游侠',
      background: '来自北方的森林',
      card_preview: {
        level: 7,
        subtitle: '精灵 · 游侠',
        highlights: [
          { key: 'ac', value: 17 },
          { key: 'dex', value: 18 },
        ],
        tagline: '一个沉默的猎人',
      },
    }
    expect(characterCardPreview(card)).toEqual({
      level: 7,
      subtitle: '精灵 · 游侠',
      highlights: [
        { key: 'AC', value: '17' },
        { key: 'DEX', value: '18' },
      ],
      tagline: '一个沉默的猎人',
    })
  })

  it('旧服务器没有投影时退回卡面字段', () => {
    expect(
      characterCardPreview({ character_name: '无卡', race: '矮人', class: '战士', level: 3 }),
    ).toEqual({ level: 3, subtitle: '矮人 · 战士', highlights: [], tagline: '' })
    expect(characterCardPreview({ character_name: '无卡' })).toEqual({
      level: null,
      subtitle: '',
      highlights: [],
      tagline: '',
    })
    expect(characterCardPreview(null)).toEqual({ level: null, subtitle: '', highlights: [], tagline: '' })
  })

  it('等级只认 1..100 的整数：布尔、小数、NaN、超限都不当等级', () => {
    const level = (value: unknown) =>
      characterCardPreview({ character_name: 'x', card_preview: { level: value as never } }).level
    expect(level(1)).toBe(1)
    expect(level(100)).toBe(100)
    expect(level(0)).toBeNull()
    expect(level(101)).toBeNull()
    expect(level(3.5)).toBeNull()
    expect(level(Number.NaN)).toBeNull()
    expect(level(true)).toBeNull()
    expect(level('7')).toBeNull()
  })

  it('高亮丢空键空值、cap 到 4 条，键统一大写（含非拉丁坏键）', () => {
    const preview = characterCardPreview({
      character_name: 'x',
      card_preview: {
        highlights: [
          { key: 'ac', value: 15 },
          { key: '  ', value: 1 },
          { key: 'hp', value: '  ' },
          { key: 'str', value: Number.POSITIVE_INFINITY },
          { key: 'con', value: 12 },
          { key: 'wis', value: 11 },
          { key: 'int', value: 10 },
          { key: 'cha', value: 9 },
        ],
      },
    })
    expect(preview.highlights).toEqual([
      { key: 'AC', value: '15' },
      { key: 'CON', value: '12' },
      { key: 'WIS', value: '11' },
      { key: 'INT', value: '10' },
    ])
  })

  it('副标题/简介折叠空白；投影为空串时退回卡面', () => {
    const preview = characterCardPreview({
      character_name: 'x',
      race: '  人类 ',
      class: '法师',
      background: '守着\n一座塔',
      card_preview: { subtitle: '   ', tagline: '' },
    })
    expect(preview.subtitle).toBe('人类 · 法师')
    expect(preview.tagline).toBe('守着 一座塔')
  })

  it('投影里的非字符串字段不把卡片打崩', () => {
    expect(
      characterCardPreview({
        character_name: 'x',
        card_preview: { subtitle: 42, highlights: 'bad', tagline: null } as never,
      }),
    ).toEqual({ level: null, subtitle: '', highlights: [], tagline: '' })
  })
})