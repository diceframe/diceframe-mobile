import { describe, expect, it } from 'vitest'

import type { CharacterItem } from '@/api/types'
import {
  characterAttunementLabel,
  characterAttunementState,
  characterItemDetail,
  characterItemImageAssetId,
  characterItemGroups,
  characterItemName,
  characterItemQty,
  characterItemRarity,
  characterItemRarityLabel,
  characterItemRequirement,
  ITEM_NAME_FALLBACK,
  type CharacterItemLabels,
} from './character-items'

const LABELS: CharacterItemLabels = {
  weapon: '武器',
  armor: '护甲',
  item: '杂物',
  mainHand: '主手',
  offHand: '副手',
  armorSlot: '护甲位',
  head: '头部',
  noSlot: '不占部位',
  damage: '伤害',
  effect: '效果',
  rarity: { common: '普通', uncommon: '非普通', very_rare: '极珍稀' },
  attuned: '已同调',
  pending: '待同调',
  attunementRequired: '需要同调',
}

describe('characterItemName / characterItemQty', () => {
  it('无名条目回退占位符，数量仅在 >1 时返回', () => {
    expect(characterItemName({})).toBe(ITEM_NAME_FALLBACK)
    expect(characterItemName({ name: '  长剑 ' })).toBe('长剑')
    expect(characterItemQty({ name: 'x' })).toBeUndefined()
    expect(characterItemQty({ name: 'x', qty: 1 })).toBeUndefined()
    expect(characterItemQty({ name: 'x', qty: 3 })).toBe(3)
    expect(characterItemQty({ name: 'x', qty: Number.NaN })).toBeUndefined()
  })
})

describe('characterItemImageAssetId', () => {
  it('从扩展 image 字段取 asset_id，形状不对时返回空串', () => {
    expect(characterItemImageAssetId({ name: 'x', image: { asset_id: 'a1' } })).toBe('a1')
    expect(characterItemImageAssetId({ name: 'x', image: { asset_id: ' a1 ' } })).toBe('a1')
    expect(characterItemImageAssetId({ name: 'x', image: 'http://x/y.png' })).toBe('')
    expect(characterItemImageAssetId({ name: 'x' })).toBe('')
  })
})

describe('characterItemDetail', () => {
  it('装备：类型 · 槽位 · 伤害 · 品质，none 槽位与零伤害不展示', () => {
    expect(
      characterItemDetail({ name: '长剑', type: 'weapon', slot: 'main_hand', damage: 8, quality: '精制' }, 'equipment', LABELS),
    ).toBe('武器 · 主手 · 伤害 8 · 精制')
    expect(
      characterItemDetail({ name: '皮甲', type: 'armor', slot: 'none', damage: 0 }, 'equipment', LABELS),
    ).toBe('护甲')
  })

  it('背包：仅效果文本；关键物品：分类 · 备注（原始文本不本地化）', () => {
    expect(characterItemDetail({ name: '药水', effect: '恢复 2d4 HP' }, 'inventory', LABELS)).toBe(
      '效果: 恢复 2d4 HP',
    )
    expect(characterItemDetail({ name: '信物', category: '信物', note: '母亲的怀表' }, 'key_items', LABELS)).toBe(
      '信物 · 母亲的怀表',
    )
    expect(characterItemDetail({ name: '空白' }, 'key_items', LABELS)).toBe('')
  })
})

describe('characterItemGroups', () => {
  const sword: CharacterItem = { name: '长剑' }

  it('三组分栏，非数组/缺失字段兜底空数组', () => {
    expect(characterItemGroups(null)).toEqual({ equipment: [], inventory: [], keyItems: [] })
    expect(
      characterItemGroups({ equipment: [sword], inventory: 'bad' as never, keyItems: undefined }),
    ).toEqual({ equipment: [sword], inventory: [], keyItems: [] })
  })
})

describe('characterItemRarity', () => {
  it("'none' 与空白都不算稀有度，未知 code 原样展示", () => {
    expect(characterItemRarity({ name: 'x' })).toBe('')
    expect(characterItemRarity({ name: 'x', rarity: 'none' })).toBe('')
    expect(characterItemRarity({ name: 'x', rarity: ' legendary ' })).toBe('legendary')
    expect(characterItemRarity({ name: 'x', rarity: 3 as never })).toBe('')
  })

  it('已知 code 取母语标签，未知 code 回退 code（与上游 rarityLabel 同口径）', () => {
    expect(characterItemRarityLabel({ name: 'x', rarity: 'very_rare' }, LABELS)).toBe('极珍稀')
    expect(characterItemRarityLabel({ name: 'x', rarity: 'mythic' }, LABELS)).toBe('mythic')
    expect(characterItemRarityLabel({ name: 'x' }, LABELS)).toBe('')
  })
})

describe('characterAttunementState', () => {
  const sheet = {
    attunement: {
      refs: ['item:staff_of_healing@inst-1'],
      pending: ['item:ring_of_protection'],
    },
  }

  it('实例 id 按基础 ref 比对：已同调的实例物品不能标成待同调', () => {
    expect(
      characterAttunementState({ name: '治疗法杖', item_ref: 'item:staff_of_healing@inst-1' }, sheet),
    ).toBe('attuned')
    expect(
      characterAttunementState({ name: '治疗法杖', item_ref: 'item:staff_of_healing' }, sheet),
    ).toBe('attuned')
    expect(
      characterAttunementState({ name: '防护戒指', item_ref: 'item:ring_of_protection@inst-2' }, sheet),
    ).toBe('pending')
  })

  it('没有 ref 或 ref 不在记录里时，看物品自身的同调要求', () => {
    expect(characterAttunementState({ name: '护盾', item_ref: 'item:shield' }, sheet)).toBe('')
    expect(
      characterAttunementState({ name: '护盾', item_ref: 'item:shield', requires_attunement: true }, sheet),
    ).toBe('required')
    expect(characterAttunementState({ name: '护盾', requires_attunement: true }, null)).toBe('required')
    // `requires_attunement` 只在严格为 true 时才展示：脏数据里的字符串不当真
    expect(
      characterAttunementState({ name: '护盾', requires_attunement: 'yes' as never }, null),
    ).toBe('')
  })

  it('标签只跟状态，空状态不出文案', () => {
    expect(characterAttunementLabel('attuned', LABELS)).toBe('已同调')
    expect(characterAttunementLabel('pending', LABELS)).toBe('待同调')
    expect(characterAttunementLabel('required', LABELS)).toBe('需要同调')
    expect(characterAttunementLabel('', LABELS)).toBe('')
  })
})

describe('characterItemRequirement', () => {
  it('同调要求原文去空白；非字符串视为没有', () => {
    expect(characterItemRequirement({ name: 'x', attunement_requirement_text: ' 由牧师同调 ' })).toBe(
      '由牧师同调',
    )
    expect(characterItemRequirement({ name: 'x' })).toBe('')
    expect(characterItemRequirement({ name: 'x', attunement_requirement_text: 1 as never })).toBe('')
  })
})
