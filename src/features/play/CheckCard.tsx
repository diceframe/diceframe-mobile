import * as React from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  View,
} from 'react-native'
import { ChevronDown, ChevronUp, Dices } from 'lucide-react-native'

import { StatusBadge, type StatusTone } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { errorMessage } from '@/api/client'
import type { CheckResult, PercentileDice } from '@/api/types'
import { checkStatusOf, type CheckStatus } from '@/lib/check-status'
import { verdictText } from '@/lib/check-verdict'
import {
  checkAccentOf,
  checkDetailOf,
  isCheckMasked,
  statusLabelKeyOf,
} from '@/lib/check-details'
import { useT } from '@/i18n/t'
import type { TKey } from '@/i18n/keyset'
import { tensLabel, validPercentileDice } from '@/lib/percentile-dice'
import { cn } from '@/lib/utils'
import { useReactionStore } from '@/stores/assistant-reactions'
import { useGameStore } from '@/stores/game'

import { CocCheckEvidence } from './CocCheckEvidence'
import { PushDecisionPanel } from './PushDecisionPanel'

/** CoC 奖励/惩罚骰明细（对齐上游 CocDiceFaces）：共享个位 + 每颗十位骰的组合，标出采用的那组 */
function PercentileDiceFaces({ dice }: { dice: PercentileDice }) {
  const t = useT()
  return (
    <View className="mt-1 gap-1">
      <Text variant="small" className="text-muted-foreground">
        {t('dfCocUnits')}: <Text variant="small" className="font-bold">{dice.units}</Text>
      </Text>
      <Text variant="small" className="text-muted-foreground">
        {t('dfCocBonus')}: {dice.bonus_dice} · {t('dfCocPenalty')}: {dice.penalty_dice}
      </Text>
      <View className="flex-row flex-wrap gap-1.5" accessibilityLabel={t('dfCocTens')}>
        {dice.tens.map((ten, index) => {
          const taken = index === dice.taken_index
          return (
            <View
              key={index}
              className={cn(
                'flex-row items-center gap-1.5 rounded-md border px-2 py-1',
                taken ? 'border-success bg-success/10' : 'border-border',
              )}
            >
              <Text variant="small" className="font-mono">
                {tensLabel(ten)} + {dice.units} = {dice.candidates[index]}
              </Text>
              {taken ? <Text variant="small" className="text-success">{t('dfCocTaken')}</Text> : null}
            </View>
          )
        })}
      </View>
    </View>
  )
}

/** 揭示动画时长：对齐 Web CheckRevealCard 的 720ms 骰子滚动 */
const REVEAL_DURATION_MS = 720

/** 检定结论 → 徽标色调：大成功=鎏金，成功走语义绿，失败/大失败走危险红 */
const STATUS_TONE: Record<CheckStatus, StatusTone> = {
  critical: 'gold',
  success: 'success',
  failure: 'destructive',
  fumble: 'destructive',
}

/**
 * 检定结果卡（对齐 Web CheckRevealCard）：
 * - 揭示动画（仅当前回合揭示卡传入 animate）：骰面滚动 720ms 后亮出结果
 * - 可展开明细：骰面、成功线、加值分解、优势说明、协助玩家
 * - 内嵌运气按钮：pending 时可当场花费/拒绝，已决议显示状态标记
 * - 孤注一掷区：check.push 存在即展示（含历史卡的「原出目 → 重掷」记录）
 */
export function CheckCard({
  check,
  className,
  animate = false,
  canDecideLuck = false,
  busy = false,
  onDecideLuck,
  actorId = '',
  isGm = false,
}: {
  check: CheckResult
  className?: string
  /** 挂载时先隐藏结果、滚动 720ms 后揭示（只给当前回合的揭示卡用，历史卡不重放） */
  animate?: boolean
  /** 本端可做运气决议（GM 或检定归属者），不可决议时展示等待文案 */
  canDecideLuck?: boolean
  busy?: boolean
  onDecideLuck?: (check: CheckResult, spend: boolean) => void
  /** 本端身份：孤注一掷按归属者 / GM 分别给按钮 */
  actorId?: string
  isGm?: boolean
}) {
  const t = useT()
  // 「减少动态效果」开启时跳过滚动直接揭示，初始值 false 只影响首帧
  const [reduceMotion, setReduceMotion] = React.useState(false)
  const [revealed, setRevealed] = React.useState(!animate)
  // 揭示后自动展开一次明细（新滚出的检定直接看到骰面），历史卡默认收起
  const [expanded, setExpanded] = React.useState(false)
  // 滚动进度 0→1：state 持有 Animated.Value（稳定且不触发重渲染），
  // 不用 useRef —— React Compiler 的 refs 规则禁止渲染期读 .current
  const [roll] = React.useState(() => new Animated.Value(0))

  // 点击揭示由服务端记录；遮住时连骰灵也不能提前提示成功或失败。
  const diceRevealMode = useGameStore((state) => state.diceRevealMode)
  const checkReveals = useGameStore((state) => state.checkReveals)
  const players = useGameStore((state) => state.players)
  const [revealBusy, setRevealBusy] = React.useState(false)
  const [revealError, setRevealError] = React.useState('')
  const masked = isCheckMasked(diceRevealMode, check, checkReveals)

  React.useEffect(() => {
    async function syncReduceMotion() {
      try {
        setReduceMotion(await AccessibilityInfo.isReduceMotionEnabled())
      } catch {
        // 读不到系统设置时按「可动画」处理即可
      }
    }
    void syncReduceMotion()
    let subscription: { remove: () => void } | null = null
    try {
      // react-native-web 旧版可能未实现该事件，失败只损失动态切换
      subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion)
    } catch {
      subscription = null
    }
    return () => subscription?.remove()
  }, [])

  // 只有现场揭示才让骰灵反应（历史卡不重放）。
  const rolling = animate && !masked && !revealed
  React.useEffect(() => {
    if (rolling) useReactionStore.getState().report('diceRoll')
  }, [rolling])

  React.useEffect(() => {
    if (!rolling) return
    // 减少动态效果：0ms 揭示；正常：滚动满 720ms 再亮结果
    const timer = setTimeout(
      () => {
        setRevealed(true)
        setExpanded(true)
        useReactionStore.getState().report(checkStatusOf(check))
      },
      reduceMotion ? 0 : REVEAL_DURATION_MS,
    )
    return () => clearTimeout(timer)
  }, [rolling, reduceMotion])

  React.useEffect(() => {
    if (!rolling || reduceMotion) return
    // 单段 0→1 循环：旋转 360° 归位视觉上无缝，缩放在中段鼓起再收回（对齐 Web 关键帧）
    const loop = Animated.loop(
      Animated.timing(roll, {
        toValue: 1,
        duration: REVEAL_DURATION_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [rolling, reduceMotion, roll])

  const revealRecord = check.check_id ? checkReveals[String(check.check_id)] : undefined
  const canReveal = isGm || (!!actorId && actorId === check.actor_uid)
  const revealerName = revealRecord
    ? players.find((player) => player.user_id === revealRecord.by)?.character_name || revealRecord.by
    : ''

  async function reveal() {
    if (!check.check_id || revealBusy) return
    setRevealBusy(true)
    setRevealError('')
    try {
      await useGameStore.getState().revealCheck(String(check.check_id))
      if (!animate) useReactionStore.getState().report(checkStatusOf(check))
    } catch (cause) {
      setRevealError(errorMessage(cause))
    } finally {
      setRevealBusy(false)
    }
  }

  const status = checkStatusOf(check)
  const statusKey = statusLabelKeyOf(status)
  // 结果行给细分等级（与上游 Web 的 checkVerdictLabel 同口径：code 优先，其次服务端冻结的
  // 显示文本，两者都不认得才退回四态文案）；徽标仍只跟结论走，否则配色/震动会被等级淹没。
  const verdictLine = verdictText(check.verdict_code || check.verdict || '', t) || t(statusKey)
  const accent = checkAccentOf(status)
  const detail = checkDetailOf(check, t('dfCheckOpponent'))
  const actorLabel = check.actor_name || check.actor_uid || ''

  // 明细行按字段存在性逐条渲染，缺什么少一行（不硬造内容）；
  // 上游镜像 key 的插值名各不相同（rolls/calculation/verdict/detail/players），按 key 分别传参
  const detailRows: { key: TKey; options: Record<string, unknown> }[] = [
    { key: 'checkDiceFaces', options: { rolls: detail.diceFaces.join(', ') } },
    { key: 'checkCalculation', options: { calculation: detail.math } },
    { key: 'checkVerdictDetail', options: { verdict: verdictLine } },
  ]
  if (detail.successLevels) {
    detailRows.push({ key: 'checkSuccessLevels', options: { ...detail.successLevels } })
  }
  if (detail.modifierBreakdown) {
    detailRows.push({
      key: 'checkModifierBreakdown',
      options: { detail: detail.modifierBreakdown },
    })
  }
  if (detail.advantageNote) {
    detailRows.push({ key: 'checkAdvantageNote', options: { detail: detail.advantageNote } })
  }
  // 规划器判定依据与 Web 同口径：三段各自走镜像 key，有内容的拼成一行「判定来源」
  const plannerSources = [
    detail.dcReason ? t('checkDcReason', { detail: detail.dcReason }) : '',
    detail.advantageReason ? t('checkAdvantageReason', { detail: detail.advantageReason }) : '',
    detail.modifierReason ? t('checkModifierReason', { detail: detail.modifierReason }) : '',
  ].filter(Boolean)
  if (plannerSources.length) {
    detailRows.push({ key: 'checkPlannerSources', options: { detail: plannerSources.join('；') } })
  }
  if (detail.assists) {
    detailRows.push({ key: 'checkAssist', options: { players: detail.assists } })
  }

  const luckPending = check.luck_decision === 'pending'
  const luckDecidedByMe = luckPending && canDecideLuck

  if (masked) {
    return (
      <Card className={cn('gap-1.5 rounded-xl border border-l-4 border-l-border p-4', className)} accessibilityLabel={t('checkCardLabel', { name: actorLabel })}>
        <View className="flex-row items-center gap-2.5">
          <View className="h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted">
            <Text className="font-mono text-base text-muted-foreground">✦</Text>
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="small" numberOfLines={1}>
              {check.label || check.skill || check.attribute || t('dfCheckDefaultLabel')}
            </Text>
            {actorLabel ? (
              <Text variant="small" className="text-muted-foreground" numberOfLines={1}>{actorLabel}</Text>
            ) : null}
          </View>
          <StatusBadge tone="warning">{t('checkRevealPending')}</StatusBadge>
        </View>
        {canReveal ? (
          <Button size="sm" className="ml-12 self-start" disabled={revealBusy} onPress={() => void reveal()}>
            <Text>{t('checkRevealAction')}</Text>
          </Button>
        ) : (
          <Text variant="small" className="ml-12 text-muted-foreground">{t('checkRevealWaiting')}</Text>
        )}
        {revealError ? <Text variant="small" className="ml-12 text-destructive">{revealError}</Text> : null}
      </Card>
    )
  }

  return (
    <Card
      className={cn(
        'gap-1.5 rounded-xl border p-4',
        // 左边框按结论着色（Web 同款）：揭示中保持危险红，成功/大成功单独覆盖
        accent === 'success' && revealed ? 'border-l-4 border-l-success' : null,
        accent === 'gold-strong' && revealed ? 'border-l-4 border-l-gold-strong' : null,
        accent === 'destructive' ? 'border-l-4 border-l-destructive' : null,
        className,
      )}
      accessibilityLabel={t('checkCardLabel', { name: actorLabel })}
    >
      <View className="flex-row items-center gap-2.5">
        {/* 骰面方块：滚动期转「✦」，揭示后亮出真实出目 */}
        <Animated.View
          style={
            rolling
              ? {
                  transform: [
                    { rotate: roll.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
                    {
                      scale: roll.interpolate({
                        inputRange: [0, 0.5, 1],
                        outputRange: [0.9, 1.08, 0.9],
                      }),
                    },
                  ],
                }
              : undefined
          }
          className={cn(
            'h-10 w-10 items-center justify-center rounded-lg border border-border',
            rolling ? 'bg-muted' : 'bg-gold/10',
          )}
        >
          {rolling ? (
            <Icon as={Dices} size={18} className="text-muted-foreground" />
          ) : (
            <Text className="font-mono text-base font-bold text-gold-strong">
              {check.roll ?? '?'}
            </Text>
          )}
        </Animated.View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="small" numberOfLines={1}>
            {check.label || check.skill || check.attribute || t('dfCheckDefaultLabel')}
          </Text>
          {actorLabel ? (
            <Text variant="small" className="text-muted-foreground" numberOfLines={1}>
              {actorLabel}
            </Text>
          ) : null}
        </View>
        <StatusBadge tone={rolling ? 'warning' : STATUS_TONE[status]}>
          {rolling ? t('diceRolling') : t(statusKey)}
        </StatusBadge>
      </View>

      {revealed ? (
        <>
          <Text className="ml-12 font-mono text-base">{detail.math}</Text>
          <CocCheckEvidence check={check} className="ml-12 gap-0.5" />

          {/* 明细区：揭示卡自动展开一次，历史卡点开查看 */}
          <Pressable
            onPress={() => setExpanded((value) => !value)}
            className="ml-12 flex-row items-center gap-1 self-start active:opacity-70"
            accessibilityLabel={t('checkDetails')}
            accessibilityState={{ expanded }}
          >
            <Icon
              as={expanded ? ChevronUp : ChevronDown}
              size={13}
              className="text-muted-foreground"
            />
            <Text variant="small" className="text-muted-foreground">
              {t('checkDetails')}
            </Text>
          </Pressable>
          {expanded ? (
            <View className="ml-12 gap-1">
              {detailRows.map((row) => (
                <Text key={row.key} variant="small" className="text-muted-foreground">
                  {t(row.key, row.options)}
                </Text>
              ))}
              {check.dice_mechanic === 'coc_bonus_penalty' && validPercentileDice(check.percentile_dice) ? (
                <PercentileDiceFaces dice={check.percentile_dice} />
              ) : null}
            </View>
          ) : null}

          {/* 运气决议：按钮内嵌在卡内，与顶部 LuckCard 同源（同一份 check 数据） */}
          {luckPending ? (
            luckDecidedByMe ? (
              <View className="ml-12 mt-1 flex-row gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onPress={() => onDecideLuck?.(check, true)}
                >
                  <Text>{t('spendLuckForSuccess', { cost: check.luck_cost || 0 })}</Text>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onPress={() => onDecideLuck?.(check, false)}
                >
                  <Text>{t('keepFailure')}</Text>
                </Button>
              </View>
            ) : (
              <Text variant="small" className="ml-12 text-warning">
                {t('waitLuckDecision', { name: actorLabel })}
              </Text>
            )
          ) : check.luck_decision === 'spent' && check.luck_spent ? (
            <Text variant="small" className="ml-12 text-warning">
              {t('luckSpent', { cost: check.luck_spent })}
            </Text>
          ) : check.luck_decision === 'declined' ? (
            <Text variant="small" className="ml-12 text-muted-foreground">
              {t('luckDeclined')}
            </Text>
          ) : null}

          {diceRevealMode === 'click' && revealRecord ? (
            <Text variant="small" className="ml-12 text-muted-foreground">
              {t('checkRevealBy', { name: revealerName })}
            </Text>
          ) : null}

          {check.push ? (
            <PushDecisionPanel key={check.push.run_id} check={check} actorId={actorId} isGm={isGm} />
          ) : null}
        </>
      ) : null}
    </Card>
  )
}
