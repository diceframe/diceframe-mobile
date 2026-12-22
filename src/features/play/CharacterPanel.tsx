import * as React from 'react'
import { Image } from 'expo-image'
import { Pressable, ScrollView, View } from 'react-native'

import { RemoteAvatar } from '@/components/patterns/remote-avatar'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Text } from '@/components/ui/text'
import type { CharacterItem, CharacterSheet, Player, RuleAttribute, RuleMeta } from '@/api/types'
import { assetSource, avatarSource } from '@/api/assets'
import { useT, type T } from '@/i18n/t'
import {
  characterAttunementLabel,
  characterAttunementState,
  characterItemDetail,
  characterItemGroups,
  characterItemImageAssetId,
  characterItemName,
  characterItemQty,
  characterItemRarity,
  characterItemRarityLabel,
  characterItemRequirement,
  type CharacterItemGroup,
  type CharacterItemLabels,
} from '@/lib/character-items'
import { cn } from '@/lib/utils'
import {
  classFeatureList,
  classResourcePercent,
  classResourceRows,
} from '@/lib/character-class'
import { characterStatusFlags, deathSaveCounts } from '@/lib/character-status'
import {
  characterCurrencyAmount,
  formatCurrencyAmount,
  hasCurrencyAmount,
} from '@/lib/currency'
import { economyCurrencyLabel } from '@/lib/economy-prompts'
import { levelUpPoints } from '@/lib/level-up'

import { AttributeAllocation } from './AttributeAllocation'
import { characterAttributeRows } from './characterAttributes'
import { useAssetUri } from './useAssetUri'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="small" className="font-semibold text-muted-foreground">
        {title}
      </Text>
      {children}
    </View>
  )
}

function PanelCard({ children }: { children: React.ReactNode }) {
  return (
    <View
      className="rounded-md border border-border bg-muted px-3 py-2"
      style={{ flexBasis: '30%', flexGrow: 1 }}
    >
      {children}
    </View>
  )
}

function ResourceRow({
  label,
  current,
  max,
  percent: percentOverride,
  tiered = true,
}: {
  label: string
  current?: number
  max?: number
  /** 百分比另有权威算法时传入（职业资源钳在 0–100） */
  percent?: number
  /** false = 单色进度条：职业资源用完不是"危险"，不该跟 HP 一样标红 */
  tiered?: boolean
}) {
  const value = Number(current ?? 0)
  const maxValue = Number(max ?? 0)
  const percent = percentOverride ?? (maxValue > 0 ? (value / maxValue) * 100 : 0)
  // 三档变色（对齐 Web HP 档位）：>50% 常绿 / ≤50% 警示 / ≤25% 危险
  const tier = !tiered
    ? 'bg-primary'
    : percent <= 25 ? 'bg-destructive' : percent <= 50 ? 'bg-warning' : 'bg-success'
  return (
    <View className="gap-1">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm">{label}</Text>
        <Text className="text-sm font-mono">
          {value}
          {maxValue ? ` / ${maxValue}` : ''}
        </Text>
      </View>
      <Progress value={percent} indicatorClassName={tier} />
    </View>
  )
}

interface SkillRow {
  label: string
  /** 玩家自填的技能说明：只展示，不参与判定 */
  effect: string
}

function skillList(sheet: CharacterSheet | null): SkillRow[] {
  if (!sheet?.skills) return []
  return sheet.skills.map((skill) =>
    typeof skill === 'string'
      ? { label: skill, effect: '' }
      : {
          label: `${skill.name}${skill.value != null ? ` ${skill.value}` : ''}`,
          effect: String(skill.effect ?? '').trim(),
        },
  )
}

/** 物品详情里需要本地化的词（组合逻辑在 lib/character-items，这里只供 t 值） */
function itemLabels(t: T): CharacterItemLabels {
  return {
    weapon: t('itemTypeWeapon'),
    armor: t('itemTypeArmor'),
    item: t('itemTypeItem'),
    mainHand: t('itemSlotMainHand'),
    offHand: t('itemSlotOffHand'),
    armorSlot: t('itemSlotArmor'),
    head: t('itemSlotHead'),
    noSlot: t('itemSlotNone'),
    damage: t('damage'),
    effect: t('effect'),
    rarity: {
      common: t('rarityCommon'),
      uncommon: t('rarityUncommon'),
      rare: t('rarityRare'),
      very_rare: t('rarityVeryRare'),
      legendary: t('rarityLegendary'),
      artifact: t('rarityArtifact'),
    },
    attuned: t('attunementAttuned'),
    pending: t('attunementPending'),
    attunementRequired: t('attunementRequired'),
  }
}

/** 稀有度/同调徽章的颜色只取主题令牌（对齐 Web 的 rarity-* / attunement-* 配色语义） */
const RARITY_TONE: Record<string, string> = {
  common: 'text-muted-foreground',
  uncommon: 'text-success',
  rare: 'text-info',
  very_rare: 'text-primary',
  legendary: 'text-gold',
  artifact: 'text-warning',
}

const ATTUNEMENT_TONE: Record<string, string> = {
  attuned: 'text-success',
  pending: 'text-warning',
  required: 'text-muted-foreground',
}

/**
 * 条目生成图缩略图：与 Web GeneratedImageThumbnail 同一资源端点，经 apiBlob
 * 鉴权下载转 data URI；加载中/失败返回 null（整图兜底隐藏，不留占位框）。
 */
function ItemThumbnail({ gameKey, assetId, name }: { gameKey: string; assetId: string; name: string }) {
  const uri = useAssetUri(
    assetSource(`/games/${encodeURIComponent(gameKey)}/generated-images/${encodeURIComponent(assetId)}`),
  )
  if (!uri) return null
  return (
    <Image
      source={{ uri }}
      className="h-10 w-10 rounded-md border border-border"
      contentFit="cover"
      accessibilityLabel={name}
    />
  )
}

/** 物品条目行：名称×数量 + 稀有度/同调徽章，点击展开类型/槽位/伤害/效果与同调要求 */
function ItemRow({
  item,
  group,
  gameKey,
  sheet,
  labels,
}: {
  item: CharacterItem
  group: CharacterItemGroup
  gameKey: string
  sheet: CharacterSheet | null
  labels: CharacterItemLabels
}) {
  const [expanded, setExpanded] = React.useState(false)
  const name = characterItemName(item)
  const qty = characterItemQty(item)
  const assetId = characterItemImageAssetId(item)
  const detail = characterItemDetail(item, group, labels)
  const rarity = characterItemRarity(item)
  const rarityLabel = characterItemRarityLabel(item, labels)
  const attunement = characterAttunementState(item, sheet)
  const attunementLabel = characterAttunementLabel(attunement, labels)
  const requirement = characterItemRequirement(item)
  const expandable = Boolean(detail || requirement)

  return (
    <View className="gap-0.5">
      <Pressable
        onPress={expandable ? () => setExpanded(!expanded) : undefined}
        className="flex-row items-center gap-2 rounded-md py-0.5 active:opacity-60"
        accessibilityRole="button"
        accessibilityLabel={name}
      >
        {assetId ? <ItemThumbnail gameKey={gameKey} assetId={assetId} name={name} /> : null}
        <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
          <Text className="text-sm" numberOfLines={2}>
            {name}
            {qty ? ` ×${qty}` : ''}
          </Text>
          {rarityLabel ? (
            <Badge variant="outline" className="px-1.5 py-0">
              <Text className={cn('text-[10px]', RARITY_TONE[rarity] ?? 'text-muted-foreground')} numberOfLines={1}>
                {rarityLabel}
              </Text>
            </Badge>
          ) : null}
          {attunementLabel ? (
            <Badge variant="outline" className="px-1.5 py-0">
              <Text className={cn('text-[10px]', ATTUNEMENT_TONE[attunement] ?? 'text-muted-foreground')} numberOfLines={1}>
                {attunementLabel}
              </Text>
            </Badge>
          ) : null}
        </View>
      </Pressable>
      {expanded ? (
        <Text variant="small" className="pl-12 text-muted-foreground">
          {[detail, requirement].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
    </View>
  )
}

/**
 * 角色面板（对齐 Web CharacterPanel）：状态徽章只读展示，物品按 装备/背包/
 * 关键物品 分组并可展开详情；头像经 onEditPortrait 走对局内更换，
 * 升级属性点在属性区原地分配，不另开弹窗。
 */
export function CharacterPanel({
  gameKey,
  player,
  ruleAttrs,
  ruleMeta,
  onEditPortrait,
  onAllocatePoints,
  busy = false,
}: {
  gameKey: string
  player: Player | null
  ruleAttrs: RuleAttribute[]
  ruleMeta: RuleMeta | null
  onEditPortrait?: () => void
  onAllocatePoints?: (additions: Record<string, number>) => Promise<void>
  busy?: boolean
}) {
  const [allocating, setAllocating] = React.useState(false)
  const allocationRules = ruleAttrs.length ? ruleAttrs : ruleMeta?.attributes ?? []
  const sheet = player?.character_sheet ?? null
  const avatar = avatarSource(gameKey, sheet?.portrait)
  const specialStats = ruleMeta?.rule_special_stats ?? []
  const attributes = characterAttributeRows(sheet?.attributes, ruleAttrs)
  const skills = skillList(sheet)
  const classFeatures = classFeatureList(sheet)
  const classResources = classResourceRows(sheet)
  const groups = characterItemGroups(sheet)
  const status = characterStatusFlags(sheet)
  const deathSaves = deathSaveCounts(sheet)
  const t = useT()
  const labels = itemLabels(t)
  const portraitEditable = !!player && !!onEditPortrait
  const showStatusBadge = status.deceased || status.downed || status.stable || !!status.raw

  return (
    <ScrollView
      className="flex-1"
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-4 pb-8"
    >
      <View className="flex-row items-center gap-3">
        {/* 头像可点（对齐 Web portrait-edit-button）；有玩家身份才给入口 */}
        {portraitEditable ? (
          <Pressable
            onPress={onEditPortrait}
            className="items-center gap-0.5 active:opacity-60"
            accessibilityRole="button"
            accessibilityLabel={t('clickToChangeAvatar')}
          >
            <RemoteAvatar
              key={avatar?.uri ?? 'fallback'}
              source={avatar}
              name={player?.character_name ?? '?'}
              className="h-14 w-14 rounded-full"
            />
            <Text variant="small" className="text-muted-foreground">
              {t('changeAvatar')}
            </Text>
          </Pressable>
        ) : (
          <RemoteAvatar
            key={avatar?.uri ?? 'fallback'}
            source={avatar}
            name={player?.character_name ?? '?'}
            className="h-14 w-14 rounded-full"
          />
        )}
        <View className="flex-1 gap-0.5">
          <Text variant="h3">{player?.character_name ?? t('dfCharacterNotFound')}</Text>
          <Text variant="small">
            {[sheet?.race, sheet?.class, sheet?.level ? `Lv.${sheet.level}` : '']
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {/* 角色状态徽章（倒地/稳定/死亡不可操作，对齐 Web 的 tag 行） */}
          {showStatusBadge ? (
            <View className="flex-row flex-wrap gap-1 pt-0.5">
              {status.deceased ? (
                <StatusBadge tone="destructive">{t('unavailable')}</StatusBadge>
              ) : null}
              {status.downed ? <StatusBadge tone="warning">{t('statusDowned')}</StatusBadge> : null}
              {status.stable ? <StatusBadge tone="warning">{t('statusStable')}</StatusBadge> : null}
              {!status.downed && !status.stable && status.raw ? (
                <StatusBadge>{status.raw}</StatusBadge>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      <Section title={t('dfCharacterSectionLife')}>
        <View className="gap-2">
          <ResourceRow label="HP" current={sheet?.hp} max={sheet?.max_hp ?? undefined} />
          {/* 死亡豁免计数（仅在倒地时出现，对齐 Web vitals 的 stat-row） */}
          {status.downed && deathSaves ? (
            <View className="flex-row items-center justify-between">
              <Text variant="small">{t('deathSaves')}</Text>
              <Text variant="small" className="font-mono">
                {deathSaves.success}✓ / {deathSaves.failure}✗
              </Text>
            </View>
          ) : null}
        </View>
      </Section>

      {specialStats.length > 0 && (
        <Section title={t('dfCharacterSectionSpecial')}>
          <View className="gap-2">
            {specialStats.map((stat) => (
              <ResourceRow
                key={stat.key}
                label={stat.name ?? stat.key}
                current={sheet?.resources?.[stat.key]?.current}
                max={stat.max ?? sheet?.resources?.[stat.key]?.max}
              />
            ))}
          </View>
        </Section>
      )}

      {attributes.length > 0 && (
        <Section title={t('dfCharacterSectionAttributes')}>
          {allocating && sheet && onAllocatePoints ? (
            <AttributeAllocation
              // 回滚或其它客户端改变属性后，旧草稿不能继续套用。
              key={JSON.stringify([sheet.attributes, sheet.level_up_points, allocationRules])}
              sheet={sheet}
              rules={allocationRules}
              busy={busy}
              onSave={onAllocatePoints}
              onClose={() => setAllocating(false)}
            />
          ) : (
            <>
              <View className="flex-row flex-wrap gap-2">
                {attributes.map((attribute) => (
                  <PanelCard key={attribute.key}>
                    <Text variant="small" numberOfLines={1}>
                      {attribute.label}
                    </Text>
                    <Text className="font-mono text-xl font-semibold">{attribute.value}</Text>
                  </PanelCard>
                ))}
              </View>
              {onAllocatePoints && levelUpPoints(sheet) > 0 ? (
                <Button variant="outline" disabled={busy} onPress={() => setAllocating(true)}>
                  <Text>{t('allocateAttributePointsWithCount', { points: levelUpPoints(sheet) })}</Text>
                </Button>
              ) : null}
            </>
          )}
        </Section>
      )}

      {/* 职业能力与职业资源：服务端按当前职业与等级投影，前端只渲染，不判定也不算数值 */}
      {classFeatures.length > 0 && (
        <Section title={t('dfCharacterSectionClassFeatures')}>
          <Text variant="small" className="text-muted-foreground">
            {t('dfCharacterClassFromServer')}
          </Text>
          <View className="gap-1.5">
            {classFeatures.map((feature) => (
              <View key={feature.id} className="rounded-md border border-border bg-muted px-3 py-2 gap-0.5">
                <Text className="text-sm font-medium">{feature.name}</Text>
                {feature.summary ? (
                  <Text variant="small" className="text-muted-foreground">{feature.summary}</Text>
                ) : null}
              </View>
            ))}
          </View>
        </Section>
      )}

      {classResources.length > 0 && (
        <Section title={t('dfCharacterSectionClassResources')}>
          <View className="gap-2">
            {classResources.map((resource) => (
              <ResourceRow
                key={resource.id}
                label={resource.name}
                current={resource.current}
                max={resource.maximum}
                percent={classResourcePercent(resource)}
                tiered={false}
              />
            ))}
          </View>
        </Section>
      )}

      {skills.length > 0 && (
        <Section title={t('dfCharacterSectionSkills')}>
          <View className="flex-row flex-wrap gap-2">
            {skills.map((skill, index) => (
              <PanelCard key={`${skill.label}-${index}`}>
                <Text className="text-sm" numberOfLines={2}>
                  {skill.label}
                </Text>
                {skill.effect ? (
                  <Text variant="small" className="text-muted-foreground" numberOfLines={3}>
                    {t('skillEffectLine', { effect: skill.effect })}
                  </Text>
                ) : null}
              </PanelCard>
            ))}
          </View>
        </Section>
      )}

      {/* 余额是 canonical base-unit 整数（25 美分存 25），必须经 formatter 换算后展示 */}
      {hasCurrencyAmount(sheet) && (
        <Section title={t('dfCharacterSectionAssets')}>
          <View className="flex-row flex-wrap gap-2">
            <PanelCard>
              <Text variant="small">{economyCurrencyLabel(ruleMeta)}</Text>
              <Text className="font-mono text-xl font-semibold">
                {formatCurrencyAmount(characterCurrencyAmount(sheet), ruleMeta?.currency_system)}
              </Text>
            </PanelCard>
          </View>
        </Section>
      )}

      {/* 物品三组分栏：装备/背包/关键物品，行内可展开详情（对齐 Web item-groups + 详情弹窗） */}
      {groups.equipment.length > 0 && (
        <Section title={t('dfCharacterSectionEquipment')}>
          <View className="gap-1">
            {groups.equipment.map((item, index) => (
              <ItemRow
                key={`equipment-${index}`}
                item={item}
                group="equipment"
                gameKey={gameKey}
                sheet={sheet}
                labels={labels}
              />
            ))}
          </View>
        </Section>
      )}

      {groups.inventory.length > 0 && (
        <Section title={t('dfCharacterSectionInventory')}>
          <View className="gap-1">
            {groups.inventory.map((item, index) => (
              <ItemRow
                key={`inventory-${index}`}
                item={item}
                group="inventory"
                gameKey={gameKey}
                sheet={sheet}
                labels={labels}
              />
            ))}
          </View>
        </Section>
      )}

      {groups.keyItems.length > 0 && (
        <Section title={t('dfCharacterSectionKeyItems')}>
          <View className="gap-1">
            {groups.keyItems.map((item, index) => (
              <ItemRow
                key={`key-items-${index}`}
                item={item}
                group="key_items"
                gameKey={gameKey}
                sheet={sheet}
                labels={labels}
              />
            ))}
          </View>
        </Section>
      )}

      <Separator className="my-1" />
      <Text variant="small" className="text-center text-muted-foreground">
        {t('dfCharacterEditHint')}
      </Text>
    </ScrollView>
  )
}
