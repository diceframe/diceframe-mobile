import * as React from 'react'
import { View } from 'react-native'

import { MAX_KP_NEGOTIATION_LENGTH } from '@/api/kp-negotiation'
import { MAX_KP_QUESTION_LENGTH } from '@/api/table-talk'
import { Sheet } from '@/components/patterns/sheet'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Text } from '@/components/ui/text'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import {
  KP_NEGOTIATION_TOPICS,
  canStartNewAppeal,
  negotiationTurnCounter,
  stanceLabelKey,
  type KpNegotiationEntry,
} from '@/lib/kp-negotiation'
import { cn } from '@/lib/utils'
import {
  selectCanAskKp,
  selectCanNegotiateKp,
  selectKpNegotiationClosed,
  selectKpNegotiationOffer,
  useGameStore,
} from '@/stores/game'

export interface KpQuestionSheetProps {
  gameKey: string
  open: boolean
  onClose: () => void
}

/** 草稿按入局代次挂载，切局/身份切换时私密内容不会沿用。 */
export function KpQuestionSheet({ gameKey, open, onClose }: KpQuestionSheetProps) {
  const currentGame = useGameStore((state) => state.gameKey)
  const revision = useGameStore((state) => state.tableTalkRevision)
  const canAsk = useGameStore(selectCanAskKp)
  if (!open || gameKey !== currentGame || !canAsk) return null
  return <KpQuestionForm key={revision} onClose={onClose} />
}

type KpMode = 'ask' | 'negotiate'

function KpQuestionForm({ onClose }: Pick<KpQuestionSheetProps, 'onClose'>) {
  const t = useT()
  const gmTitle = useGameStore((state) => state.detail?.gm_title)?.trim() || 'GM'
  const canNegotiate = useGameStore(selectCanNegotiateKp)
  const [mode, setMode] = React.useState<KpMode>('ask')
  // 服务端没有协商端点时只留提问：已切到协商的界面也要退回提问，不能卡在空面板
  const activeMode: KpMode = canNegotiate ? mode : 'ask'

  const askBusy = useGameStore((state) => state.kpQuestionBusy)
  const answer = useGameStore((state) => state.kpQuestionAnswer)
  const askError = useGameStore((state) => state.kpQuestionError)
  const askSupported = useGameStore((state) => state.kpQuestionSupported)

  const negotiating = useGameStore((state) => state.kpNegotiateBusy)
  const adopting = useGameStore((state) => state.kpNegotiateAdoptBusy)
  const negotiateError = useGameStore((state) => state.kpNegotiateError)
  const log = useGameStore((state) => state.kpNegotiateLog)
  const topic = useGameStore((state) => state.kpNegotiateTopic)
  const turnNumber = useGameStore((state) => state.kpNegotiateTurn)
  const maxTurns = useGameStore((state) => state.kpNegotiateMaxTurns)
  const appealsUsed = useGameStore((state) => state.kpNegotiateAppealsUsed)
  const maxAppeals = useGameStore((state) => state.kpNegotiateMaxAppeals)
  const multiplayer = useGameStore((state) => state.kpNegotiateMultiplayer)
  const adoptedRound = useGameStore((state) => state.kpNegotiateAdoptedRound)
  const closed = useGameStore(selectKpNegotiationClosed)
  const offer = useGameStore(selectKpNegotiationOffer)

  const [question, setQuestion] = React.useState('')
  const [shareWithParty, setShareWithParty] = React.useState(false)
  const [pitch, setPitch] = React.useState('')

  const busy = askBusy || negotiating || adopting
  const counter = negotiationTurnCounter(turnNumber, maxTurns)

  function close() {
    if (busy) return
    useGameStore.getState().clearKpQuestion()
    onClose()
  }

  return (
    <Sheet open onClose={close} className="h-auto">
      <View className="gap-4 pt-1">
        <Text variant="h3">{t('kpQuestionTitle', { gm: gmTitle })}</Text>

        {canNegotiate ? (
          <View className="flex-row gap-1 rounded-lg border border-border bg-muted/40 p-1" accessibilityRole="tablist">
            {(['ask', 'negotiate'] as const).map((value) => (
              <Button
                key={value}
                variant={activeMode === value ? 'secondary' : 'ghost'}
                size="sm"
                className="flex-1"
                accessibilityRole="tab"
                accessibilityState={{ selected: activeMode === value }}
                disabled={busy}
                onPress={() => setMode(value)}
              >
                <Text>{t(value === 'ask' ? 'kpTabAsk' : 'kpTabNegotiate')}</Text>
              </Button>
            ))}
          </View>
        ) : null}

        {activeMode === 'ask' ? (
          <>
            <Text variant="muted" className="leading-5">{t('kpQuestionBoundary', { gm: gmTitle })}</Text>
            <View className="gap-2">
              <View className="flex-row items-center justify-between gap-2">
                <Text variant="small" className="font-semibold">{t('kpQuestionLabel')}</Text>
                <Text className="text-xs tabular-nums text-muted-foreground">{question.length} / {MAX_KP_QUESTION_LENGTH}</Text>
              </View>
              <Textarea
                value={question}
                onChangeText={(value) => {
                  setQuestion(value)
                  useGameStore.getState().clearKpQuestion()
                }}
                accessibilityLabel={t('kpQuestionLabel')}
                placeholder={t('kpQuestionPlaceholder')}
                maxLength={MAX_KP_QUESTION_LENGTH}
                editable={!busy && askSupported !== false}
                className="min-h-28"
              />
            </View>
            <View className="flex-row items-start gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <Switch
                checked={shareWithParty}
                onCheckedChange={(checked) => {
                  setShareWithParty(checked)
                  useGameStore.getState().clearKpQuestion()
                }}
                disabled={busy || askSupported === false}
                accessibilityLabel={t('kpQuestionShare')}
                className="mt-1"
              />
              <View className="flex-1 gap-1">
                <Text variant="small" className="font-semibold">{t('kpQuestionShare')}</Text>
                <Text variant="muted" className="leading-5">
                  {t(shareWithParty ? 'kpQuestionPartyBoundary' : 'kpQuestionPrivateBoundary')}
                </Text>
              </View>
            </View>
            {askBusy ? <Text accessibilityLiveRegion="polite" variant="muted">{t('kpQuestionAsking', { gm: gmTitle })}</Text> : null}
            {answer ? (
              <View accessibilityLiveRegion="polite" className="gap-2 border-l-2 border-primary bg-primary/5 p-3">
                <Text variant="small" className="font-semibold text-primary">{t('kpQuestionAnswer', { gm: gmTitle })}</Text>
                <Text selectable className="text-sm leading-6">{answer}</Text>
              </View>
            ) : null}
            {askError ? <Text accessibilityRole="alert" className="text-sm text-destructive">{askError}</Text> : null}
          </>
        ) : (
          <>
            <View className="gap-1 rounded-lg border border-warning/40 bg-warning/10 p-3">
              <Text variant="muted" className="leading-5">
                {t('kpNegotiateBoundary', { gm: gmTitle, max: maxTurns, maxAppeals })}
              </Text>
            </View>
            <View className="flex-row flex-wrap items-center gap-2">
              <Badge variant="outline">
                <Text className="text-[10px] font-semibold text-muted-foreground">
                  {t('kpNegotiateAppealQuota', { used: appealsUsed, max: maxAppeals })}
                </Text>
              </Badge>
            </View>
            {multiplayer ? <Text variant="muted" className="leading-5">{t('kpNegotiatePartyVisibleHint')}</Text> : null}

            <View className="gap-2">
              <Text variant="small" className="font-semibold">{t('kpNegotiateTopicLabel')}</Text>
              <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
                {KP_NEGOTIATION_TOPICS.map((choice) => {
                  const selected = topic === choice.id
                  // 申诉类型只影响第一回合的提示；开谈后换类型不会重述，故禁用
                  const disabled = busy || log.length > 0
                  return (
                    <Button
                      key={choice.id}
                      size="sm"
                      variant={selected ? 'secondary' : 'outline'}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected, disabled }}
                      disabled={disabled}
                      onPress={() => useGameStore.getState().setKpNegotiateTopic(selected ? '' : choice.id)}
                    >
                      <Text>{t(choice.labelKey)}</Text>
                    </Button>
                  )
                })}
              </View>
            </View>

            {log.length ? (
              <View accessibilityLiveRegion="polite" className="gap-2">
                {log.map((entry, index) => (
                  <NegotiationBubble key={`${index}-${entry.role}`} entry={entry} gmTitle={gmTitle} />
                ))}
              </View>
            ) : null}

            {offer ? (
              <View className="gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="flex-1 text-sm font-semibold">{t('kpNegotiateRulingTitle')}</Text>
                  {offer.stance ? <StanceBadge stance={offer.stance} /> : null}
                </View>
                <Text selectable className="text-sm leading-6">{offer.rulingMemo}</Text>
                {offer.condition ? (
                  <Text className="text-xs leading-5 text-muted-foreground">
                    <Text className="font-semibold">{t('kpNegotiateConditionLabel')}</Text>
                    {' '}
                    {offer.condition}
                  </Text>
                ) : null}
                <View className="flex-row items-center justify-end">
                  {adoptedRound !== null ? (
                    <Text accessibilityLiveRegion="polite" className="text-xs font-semibold text-success">
                      {t('kpNegotiateAdoptedBadge', { round: adoptedRound })}
                    </Text>
                  ) : (
                    <Button size="sm" disabled={busy} onPress={() => void useGameStore.getState().adoptKpRuling()}>
                      <Text>{t(adopting ? 'kpNegotiateAdopting' : 'kpNegotiateAdoptBtn')}</Text>
                    </Button>
                  )}
                </View>
              </View>
            ) : null}

            {closed ? null : (
              <View className="gap-2">
                <View className="flex-row items-center justify-between gap-2">
                  <Text variant="small" className="flex-1 font-semibold">
                    {t('kpNegotiateInputLabel', { gm: gmTitle })}
                  </Text>
                  <Text className="text-xs tabular-nums text-muted-foreground">
                    {t('kpNegotiateTurnCounter', { turn: counter.turn, max: counter.max })}
                  </Text>
                </View>
                <Textarea
                  value={pitch}
                  onChangeText={(value) => setPitch(value)}
                  accessibilityLabel={t('kpNegotiateInputLabel', { gm: gmTitle })}
                  placeholder={t('kpNegotiatePlaceholder')}
                  maxLength={MAX_KP_NEGOTIATION_LENGTH}
                  editable={!busy}
                  className="min-h-28"
                />
              </View>
            )}

            {negotiating ? (
              <Text accessibilityLiveRegion="polite" variant="muted">{t('kpNegotiateSending', { gm: gmTitle })}</Text>
            ) : null}
            {negotiateError ? <Text accessibilityRole="alert" className="text-sm text-destructive">{negotiateError}</Text> : null}
          </>
        )}

        <View className="flex-row gap-2">
          <Button variant="outline" className="flex-1" disabled={busy} onPress={close}>
            <Text>{t('close')}</Text>
          </Button>
          {activeMode === 'ask' ? (
            <Button
              className="flex-1"
              disabled={busy || !question.trim() || askSupported === false}
              onPress={() => void useGameStore.getState().askKp(question, shareWithParty ? 'party' : 'private')}
            >
              <Text>{t(askBusy ? 'kpQuestionAsking' : 'kpQuestionSubmit', { gm: gmTitle })}</Text>
            </Button>
          ) : (
            <>
              {log.length ? (
                <Button
                  variant="outline"
                  className="flex-1"
                  // 配额用尽后重置只会换来服务端 400：按钮留着但禁用（上游同做法）
                  disabled={busy || !canStartNewAppeal(appealsUsed, maxAppeals)}
                  onPress={() => {
                    setPitch('')
                    useGameStore.getState().resetKpNegotiation()
                  }}
                >
                  <Text>{t('kpNegotiateReset')}</Text>
                </Button>
              ) : null}
              {closed ? null : (
                <Button
                  className="flex-1"
                  disabled={busy || !pitch.trim()}
                  onPress={() => {
                    const message = pitch.trim()
                    if (!message) return
                    // 只有对话真的多了一轮才清空草稿：失败或被本地闸门拦住时保留原文，免得重打
                    const before = useGameStore.getState().kpNegotiateLog.length
                    void useGameStore.getState().negotiateKp(message).then(() => {
                      if (useGameStore.getState().kpNegotiateLog.length > before) setPitch('')
                    })
                  }}
                >
                  <Text>{t(negotiating ? 'kpNegotiateSending' : 'kpNegotiateSend', { gm: gmTitle })}</Text>
                </Button>
              )}
            </>
          )}
        </View>
      </View>
    </Sheet>
  )
}

function NegotiationBubble({ entry, gmTitle }: { entry: KpNegotiationEntry; gmTitle: string }) {
  const t = useT()
  const fromGm = entry.role === 'gm'
  return (
    <View
      className={cn(
        'gap-1 rounded-lg border p-3',
        fromGm ? 'border-primary/40 bg-primary/5' : 'border-border bg-muted/30',
      )}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-xs font-semibold text-muted-foreground">
          {fromGm ? gmTitle : t('kpNegotiatePlayerLabel')}
        </Text>
        {fromGm && entry.stance ? <StanceBadge stance={entry.stance} /> : null}
      </View>
      <Text selectable className="text-sm leading-6">{entry.text}</Text>
    </View>
  )
}

/** 立场只用主题令牌上色：维持原判=危险、规则路径=警示、已澄清=成功。 */
const STANCE_TONE: Record<NonNullable<KpNegotiationEntry['stance']>, string> = {
  open: 'text-muted-foreground',
  ruling_stands: 'text-destructive',
  rule_path: 'text-warning',
  clarified: 'text-success',
}

function StanceBadge({ stance }: { stance: NonNullable<KpNegotiationEntry['stance']> }) {
  const t = useT()
  return (
    <Badge variant="outline" className="shrink-0">
      <Text className={cn('text-[10px] font-semibold', STANCE_TONE[stance])}>
        {t(stanceLabelKey(stance))}
      </Text>
    </Badge>
  )
}