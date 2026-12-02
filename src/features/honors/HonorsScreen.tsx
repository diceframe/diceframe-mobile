import * as React from 'react'
import { Image, ScrollView, View } from 'react-native'
import { Award, Compass, Coins, Diamond, Hexagon, Shield, Stamp } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'

import { PageHeader } from '@/components/page-header'
import { Screen } from '@/components/screen'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { contentLanguage, useT } from '@/i18n/t'
import { useBackNavigation } from '@/hooks/use-back-navigation'
import { useHonors } from '@/hooks/useHonors'
import { honorCatalogIndex, honorPinsOf, honorWallOffline, honorWallPageOf, type HonorPin } from '@/lib/honors'
import type { HonorsBadgeShape } from '@/api/types'

/**
 * 徽章外形 → 图标。上游用 SVG 画完整徽章（主题调色板 + 蒙版），本端只读场景先用图标占位：
 * 颜色一律取主题令牌（金/成功色），不搬上游的徽章主题色，避免硬编码色值。
 */
const SHAPE_ICONS: Record<string, LucideIcon> = {
  shield: Shield,
  diamond: Diamond,
  coin: Coins,
  'wax-seal': Stamp,
  hexagon: Hexagon,
  compass: Compass,
}

function shapeIcon(shape: HonorsBadgeShape): LucideIcon {
  return SHAPE_ICONS[shape] ?? Award
}

/** 一枚徽章：服务端给了 http(s) 图就用图（真实徽章美术），否则外形图标 + 文案 */
function HonorPinRow({ pin, featured }: { pin: HonorPin; featured?: boolean }) {
  const t = useT()
  const icon = shapeIcon(pin.shape)
  return (
    <View className="flex-row items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
      {pin.imageUrl ? (
        <Image source={{ uri: pin.imageUrl }} className="h-10 w-10 rounded-full" accessibilityIgnoresInvertColors />
      ) : (
        <View className="h-10 w-10 items-center justify-center rounded-full border border-gold-strong/50 bg-gold-strong/15">
          <Icon as={icon} size={19} className="text-gold-strong" />
        </View>
      )}
      <View className="min-w-0 flex-1">
        <Text className="font-medium" numberOfLines={1}>{pin.name}</Text>
        {pin.subtitle ? <Text variant="small" numberOfLines={1}>{pin.subtitle}</Text> : null}
      </View>
      {featured ? <StatusBadge tone="gold">{t('dfHonorsFeatured')}</StatusBadge> : null}
    </View>
  )
}

export default function HonorsScreen() {
  const goBack = useBackNavigation('/profile')
  const t = useT()
  const { mine, mineRestricted, wall, page, loading, error, refresh, goPage } = useHonors()
  const language = contentLanguage()

  const catalog = honorCatalogIndex(wall?.catalog ?? mine?.catalog)
  const myPins = honorPinsOf(mine?.active?.badges, catalog, language)
  const pageInfo = wall ? honorWallPageOf(wall) : null
  const offline = honorWallOffline(wall)

  return (
    <Screen className="px-4" style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <PageHeader title={t('dfHonorsTitle')} subtitle={t('dfHonorsSubtitle')} onBack={goBack} className="px-0" />
      {error ? (
        <View className="mb-3 flex-row items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3">
          <Text className="flex-1 text-destructive" numberOfLines={2}>{error}</Text>
          <Button size="sm" variant="outline" onPress={() => void refresh()}><Text>{t('dfCommonRetry')}</Text></Button>
        </View>
      ) : null}
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="gap-4 pb-10">
        {/* 我的铭牌：房主身份才可见（玩家席位服务端 403，收起该卡而不是整页报错） */}
        {mineRestricted ? (
          <Card className="gap-2 py-4">
            <CardContent className="gap-1 px-4">
              <Text className="font-semibold">{t('dfHonorsMine')}</Text>
              <Text variant="small">{t('dfHonorsMineOwnerOnly')}</Text>
            </CardContent>
          </Card>
        ) : (
          <Card className="gap-3 py-4">
            <CardContent className="gap-3 px-4">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="font-semibold">{t('dfHonorsMine')}</Text>
                {mine?.active ? (
                  <Text variant="small">{t('dfHonorsBadgeCount', { count: myPins.length })}</Text>
                ) : null}
              </View>
              {mine?.active ? (
                <>
                  <Text variant="h3" numberOfLines={1}>{mine.active.name || mine.active.id}</Text>
                  {mine.warning ? <Text variant="small" className="text-warning">{mine.warning}</Text> : null}
                  {myPins.length ? (
                    <View className="gap-2">
                      {myPins.map((pin) => (
                        <HonorPinRow
                          key={pin.id}
                          pin={pin}
                          featured={pin.id === mine.active?.featured_badge_id}
                        />
                      ))}
                    </View>
                  ) : (
                    <Text variant="small">{t('dfHonorsMineNoBadges')}</Text>
                  )}
                </>
              ) : (
                <Text variant="small">{t('dfHonorsMineEmpty')}</Text>
              )}
            </CardContent>
          </Card>
        )}

        {/* 社区荣誉墙：只读列表 + 服务端分页 */}
        <Card className="gap-3 py-4">
          <CardContent className="gap-3 px-4">
            <View className="gap-1">
              <Text className="font-semibold">{t('dfHonorsWall')}</Text>
              <Text variant="small">{offline ? t('dfHonorsWallOffline') : t('dfHonorsWallOnline')}</Text>
            </View>
            {wall?.items.length ? (
              <View className="gap-2">
                {wall.items.map((item) => {
                  const pins = honorPinsOf(item.badges, catalog, language)
                  return (
                    <View key={item.id} className="gap-2 rounded-lg border border-border bg-card px-3 py-3">
                      <View className="flex-row items-center gap-2">
                        <Text className="min-w-0 flex-1 font-medium" numberOfLines={1}>{item.name || item.id}</Text>
                        {item.is_self ? <StatusBadge tone="gold">{t('dfHonorsWallSelf')}</StatusBadge> : null}
                      </View>
                      <View className="flex-row flex-wrap gap-1.5">
                        {pins.map((pin) => (
                          <View key={pin.id} className="flex-row items-center gap-1 rounded-full border border-border px-2 py-0.5">
                            <Icon as={shapeIcon(pin.shape)} size={12} className="text-muted-foreground" />
                            <Text variant="small" numberOfLines={1}>{pin.name}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )
                })}
              </View>
            ) : (
              <View className="items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10">
                <Icon as={Award} size={26} className="text-muted-foreground" />
                <Text className="font-semibold">{t('dfHonorsWallEmpty')}</Text>
                <Text variant="small">{offline ? t('dfHonorsWallOffline') : t('dfHonorsWallOnline')}</Text>
              </View>
            )}
            {pageInfo && pageInfo.total > 0 ? (
              <View className="flex-row items-center justify-between gap-2 border-t border-border pt-3">
                <Button size="sm" variant="outline" disabled={!pageInfo.hasPrev || loading} onPress={() => void goPage(page - 1)}>
                  <Text>{t('dfHonorsPrev')}</Text>
                </Button>
                <Text variant="small">{t('dfHonorsPage', { page: pageInfo.page, total: pageInfo.total })}</Text>
                <Button size="sm" variant="outline" disabled={!pageInfo.hasNext || loading} onPress={() => void goPage(page + 1)}>
                  <Text>{t('dfHonorsNext')}</Text>
                </Button>
              </View>
            ) : null}
          </CardContent>
        </Card>
      </ScrollView>
    </Screen>
  )
}