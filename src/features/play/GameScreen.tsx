import * as React from 'react'
import { AppState, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { BookOpen, ChevronLeft, ChevronsRight, MoreHorizontal } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Sheet } from '@/components/patterns/sheet'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Screen } from '@/components/screen'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Text } from '@/components/ui/text'
import { currentBaseUrl, currentShare, errorMessage, ownerAuthActive } from '@/api/client'
import { UserFacingError } from '@/lib/user-facing-error'
import {
  regenerateSwipe,
  setGameRoomPassword,
  switchSwipe,
} from '@/api/games'
import type {
  CharacterPortrait,
  CommandResponse,
  GameDetail,
  GeneratedImageItem,
  PaymentProposalCreatePayload,
} from '@/api/types'
import { ActionComposer } from '@/features/play/ActionComposer'
import { CharacterCardsModal } from '@/features/play/CharacterCardsModal'
import { CharacterPanel } from '@/features/play/CharacterPanel'
import { CharacterPortraitSheet } from '@/features/play/CharacterPortraitSheet'
import { GameContextRow } from '@/features/play/GameContextRow'
import { GameTimeline } from '@/features/play/GameTimeline'
import { ActionRecoveryBanner } from '@/features/play/ActionRecoveryBanner'
import { ActionSkillPicker } from '@/features/play/ActionSkillPicker'
import { AdventureTool } from '@/features/play/AdventureTool'
import { PlayFamiliar, usePlayReactions } from '@/features/assistant/PlayFamiliar'
import { CheckModesTool } from '@/features/play/CheckModesTool'
import { StoryPortraitsTool } from '@/features/play/StoryPortraitsTool'
import { GameSettingsSheet } from '@/features/play/GameSettingsSheet'
import { KpQuestionSheet } from '@/features/play/KpQuestionSheet'
import { TableTalkPanel } from '@/features/play/TableTalkPanel'
import { GmPanelSheet } from '@/features/play/GmPanelSheet'
import { GAME_STATE_LABEL_KEYS } from '@/features/play/HealthPanel'
import { MapWorkspace } from '@/features/play/MapWorkspace'
import { PaymentComposerSheet } from '@/features/play/PaymentComposerSheet'
import { PaymentModal } from '@/features/play/PaymentModal'
import { PurchaseQuotes } from '@/features/play/PurchaseQuotes'
import { PlotTracker } from '@/features/play/PlotTracker'
import { PrivateMessagePanel } from '@/features/play/PrivateMessagePanel'
import { RoomPasswordModal } from '@/features/play/RoomPasswordModal'
import { RuleHelpModal } from '@/features/play/RuleHelpModal'
import { RunFinaleSheet } from '@/features/play/RunFinaleSheet'
import { SceneBackdrop } from '@/features/play/SceneBackdrop'
import { SceneGalleryModal } from '@/features/play/SceneGalleryModal'
import { sceneImageSource } from '@/api/assets'
import { WorldSwitchModal } from '@/features/play/WorldSwitchModal'
import { useSpeaker } from '@/features/play/useSpeaker'
import { useAutoSpeak } from '@/features/play/useAutoSpeak'
import { ttsAvailableOf } from '@/features/play/tts-options'
import { UtilitySheet } from '@/features/play/UtilitySheet'
import { useGameHaptics, playGameHaptic } from '@/features/play/useHaptics'
import { useVoiceInput } from '@/features/play/useVoiceInput'
import { useT, type T } from '@/i18n/t'
import { confirmDestructive } from '@/lib/confirm'
import { toastNotice } from '@/components/patterns/toast'
import { createGameLifecycle } from '@/lib/game-lifecycle'
import { runReadOnlyOf } from '@/lib/game-state'
import { playerFinaleOf } from '@/lib/run-finale'
import { overlayOpen } from '@/lib/overlay-focus'
import {
  economyCurrencyLabel,
  economyProposalList,
  isNonBlockingPersonalPurchase,
  nextEconomyProposal,
} from '@/lib/economy-prompts'
import { purchaseQuoteKey, purchaseQuotesOf, purchaseQuoteSourceFor, type PurchaseQuote, type PurchaseQuoteSource } from '@/lib/purchase-quotes'
import { appLayoutForWidth } from '@/lib/layout'
import { levelUpAttributes, levelUpPoints } from '@/lib/level-up'
import { actionRecoveryOf, afterRecoveryRefresh, type ActionRecovery } from '@/lib/action-recovery'
import { actionSkillNames, reconcileActionSkill } from '@/lib/action-skill'
import { continueAsFailureFor, pendingPostChecks } from '@/lib/push-decision'
import { quickActionsVisible, quickActionVisibilityKey } from '@/lib/quick-action-visibility'
import { isStoredPlayerMember } from '@/lib/player-identity'
import { createPlayShareScope } from '@/lib/play-share-scope'
import { joinBounceKey, shouldBounceToJoin } from '@/lib/join-bounce'
import { joinLinkParams } from '@/lib/join-deep-link'
import { buildShareLink } from '@/lib/share-link'
import { useKeyboardHeight } from '@/lib/use-keyboard-height'
import {
  selectCanAskKp,
  selectGmThinking,
  selectMyPendingPayments,
  useGameStore,
} from '@/stores/game'
import { useAssistantStore } from '@/stores/assistant'
import { useSettingsStore } from '@/stores/settings'
import { useBackNavigation } from '@/hooks/use-back-navigation'

/**
 * 顶栏对局状态文案：映射与 lib/game-state 的 gameStateLabel 一致，
 * 但经 i18n 输出（lib 版本是中文硬编码，供非 UI 场景复用）。
 */
function stateLabelOf(state: string | undefined, t: T): string {
  if (!state) return t('dfStateUnknownStatus')
  const key = GAME_STATE_LABEL_KEYS[state]
  return key ? t(key) : state
}

interface PaymentDraft {
  scope: string
  quoteDraft?: { quote: PurchaseQuote; source: PurchaseQuoteSource }
}

// 待报价没有独立 ID，也不跨回合保存。换局、换规则或切席位时丢掉旧表单。
function paymentDraftScope(detail: GameDetail | null, identityRevision: number): string {
  return JSON.stringify([identityRevision, detail?.game_key, detail?.run_id, detail?.round_number, detail?.rule_id])
}

/** 对局屏主体：路由只做薄壳，界面实现在 features/play（与 WorldsScreen 等同一模式） */
const playShareScope = createPlayShareScope({
  activeShareGame: () => useSettingsStore.getState().activeShareGame,
  ownerLoggedIn: () => !!useSettingsStore.getState().token,
  activate: (gameKey) => useSettingsStore.getState().activateShare(gameKey),
})

export default function GameScreen() {
  const t = useT()
  const router = useRouter()
  const goBack = useBackNavigation('/overview')
  const { gameKey } = useLocalSearchParams<{ gameKey: string }>()
  const { width } = useWindowDimensions()
  const { isWideTablet, gameSidebarWidth } = appLayoutForWidth(width)

  const detail = useGameStore((s) => s.detail)
  const players = useGameStore((s) => s.players)
  const loading = useGameStore((s) => s.loading)
  const error = useGameStore((s) => s.error)
  const log = useGameStore((s) => s.log)
  const logPage = useGameStore((s) => s.logPage)
  const loadingOlder = useGameStore((s) => s.loadingOlderLog)
  const logTotalPages = useGameStore((s) => s.logTotalPages)
  const liveNarration = useGameStore((s) => s.liveNarration)
  const streamStatus = useGameStore((s) => s.streamStatus)
  const isGm = useGameStore((s) => s.isGm)
  const userId = useGameStore((s) => s.userId)
  const ruleAttrs = useGameStore((s) => s.ruleAttrs)
  const ruleMeta = useGameStore((s) => s.ruleMeta)
  const map = useGameStore((s) => s.map)
  const plotTracker = useGameStore((s) => s.detail?.plot_tracker)
  const actionBusy = useGameStore((s) => s.actionBusy)
  const gmBusy = useGameStore((s) => s.gmBusy)
  // 服务器配置了非 browser TTS 引擎（game store 字段，勿与本地朗读可用性混淆）
  const serverTtsEnabled = useGameStore((s) => s.ttsEnabled)
  const health = useGameStore((s) => s.health)
  const gmThinking = useGameStore(selectGmThinking)
  const myPendingPayments = useGameStore(selectMyPendingPayments)
  const canAskKp = useGameStore(selectCanAskKp)
  // 桌外提问/申诉的文案都带 {{gm}}：规则集给了 gm_title 就用它（CoC 的「KP」等）
  const gmTitle = useGameStore((s) => s.detail?.gm_title)?.trim() || 'GM'
  const tableTalkCount = useGameStore((s) => s.tableTalk.length)
  const tableTalkError = useGameStore((s) => s.tableTalkError)
  const identityRevision = useGameStore((s) => s.tableTalkRevision)
  const seatCredentialLost = useGameStore((s) => s.seatCredentialLost)

  const [draft, setDraft] = React.useState('')
  // 行动提交失败后的恢复态：结果不确定时先锁输入、要求刷新核对，避免把已入账的行动再发一遍
  const [recovery, setRecovery] = React.useState<ActionRecovery | null>(null)
  const [recoveryRefreshing, setRecoveryRefreshing] = React.useState(false)
  // 本次行动指定的技能：只在内存里随草稿走，提交成功或切局即清空
  const [pickedSkill, setPickedSkill] = React.useState('')
  const [storyPortraitsOpen, setStoryPortraitsOpen] = React.useState(false)
  const [characterOpen, setCharacterOpen] = React.useState(false)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [gmPanelTab, setGmPanelTab] = React.useState<
    'controls' | 'players' | 'health'
  >('controls')
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const [sidebarTab, setSidebarTab] = React.useState<'plot' | 'map'>('plot')
  const [utilityOpen, setUtilityOpen] = React.useState(false)
  const [privateMessageOpen, setPrivateMessageOpen] = React.useState(false)
  const [luckBusyId, setLuckBusyId] = React.useState('')
  // 模态框状态
  const [worldSwitchOpen, setWorldSwitchOpen] = React.useState(false)
  const [worldCandidates, setWorldCandidates] = React.useState<
    import('@/api/types').WorldCandidate[]
  >([])
  const [worldLoading, setWorldLoading] = React.useState(false)
  const [roomPasswordOpen, setRoomPasswordOpen] = React.useState(false)
  const [gameSettingsOpen, setGameSettingsOpen] = React.useState(false)
  const [kpQuestionOpen, setKpQuestionOpen] = React.useState(false)
  const [tableTalkOpen, setTableTalkOpen] = React.useState(false)
  const [cardsOpen, setCardsOpen] = React.useState(false)
  const [cards, setCards] = React.useState<
    import('@/api/types').CharacterCard[]
  >([])
  const [cardsLoading, setCardsLoading] = React.useState(false)
  const [ruleHelpOpen, setRuleHelpOpen] = React.useState(false)
  const [openFinaleScope, setOpenFinaleScope] = React.useState<string | null>(null)
  // 对局内换头像抽屉（对齐 Web PlayView 的 showPortraitEditor：面板发事件、屏幕持有弹窗）
  const [portraitOpen, setPortraitOpen] = React.useState(false)
  const [sceneGalleryOpen, setSceneGalleryOpen] = React.useState(false)
  const [paymentDraft, setPaymentDraft] = React.useState<PaymentDraft | null>(null)
  const [submittedQuotes, setSubmittedQuotes] = React.useState<{ scope: string; keys: string[] }>({ scope: '', keys: [] })
  const [sceneImages, setSceneImages] = React.useState<GeneratedImageItem[]>([])
  const [sceneImagesLoading, setSceneImagesLoading] = React.useState(false)
  // 「稍后」仅是本地收起；按 game/run 隔离，重开一局不会误用旧提案 id。
  const [dismissedPayments, setDismissedPayments] = React.useState<{
    scope: string
    ids: string[]
  }>({ scope: '', ids: [] })

  const voice = useVoiceInput(gameKey, sendVoice)
  const speaker = useSpeaker(gameKey)
  // 朗读可用性 = 用户选的引擎能出声（system 引擎随设备自带 TTS 恒可用，
  // server 引擎跟随服务器 TTS 配置 serverTtsEnabled）；首次加载只记基线不回放历史
  const ttsEngine = useSettingsStore((s) => s.ttsEngine)
  const ttsAuto = useSettingsStore((s) => s.ttsAuto)
  const baseUrl = useSettingsStore((s) => s.baseUrl)
  const ownerToken = useSettingsStore((s) => s.token)
  // 状态变化 → 骰灵反应；非房主时骰灵不显示，上报会被设置或无人订阅自然忽略
  usePlayReactions(gameKey, userId)
  const quickActionKey = quickActionVisibilityKey(baseUrl, gameKey, userId)
  const personalQuickActions = useSettingsStore((s) => s.quickActionVisibility[quickActionKey])
  const showQuickActions = quickActionsVisible(personalQuickActions, detail?.quick_actions_enabled)
  const ttsAvailable = ttsAvailableOf(ttsEngine, serverTtsEnabled)
  useAutoSpeak(ttsAuto && ttsAvailable, log, (text) => void speaker.speak(text))
  // 叙事落地/检定结果/私密感知的震动反馈（开关在设置页，默认开启）
  useGameHaptics()
  const keyboardHeight = useKeyboardHeight()
  const insets = useSafeAreaInsets()

  const pendingLuck = detail?.pending_luck_decisions ?? []
  const submittedActions = detail?.multiplayer?.submitted_actions ?? []
  const privateMessages = useGameStore((s) => s.privateMessages)
  const myPlayer = players.find((player) => player.user_id === userId) ?? null
  const mySheet = myPlayer?.character_sheet ?? null
  // 技能从卡上消失（换卡、改卡）时选择自动失效，渲染期派生而不是 effect 里回写
  const selectedSkill = reconcileActionSkill(pickedSkill, mySheet)
  const allocationRules = ruleAttrs.length ? ruleAttrs : ruleMeta?.attributes ?? []
  const availablePoints = levelUpPoints(mySheet)
  const canAllocatePoints = availablePoints > 0
    && detail?.ruleset_runtime?.capabilities?.character_lifecycle !== 'rules_aware'
    && levelUpAttributes(mySheet, allocationRules).length > 0
  const runReadOnly = runReadOnlyOf(detail)
  const finale = detail?.game_key === gameKey && !seatCredentialLost ? playerFinaleOf(detail, userId, isGm) : null
  const finaleScope = finale ? JSON.stringify([baseUrl, gameKey, userId, identityRevision, finale]) : null
  const draftScope = paymentDraftScope(detail, identityRevision)
  const activePaymentDraft = !runReadOnly && paymentDraft?.scope === draftScope ? paymentDraft : null
  const pendingQuotes = purchaseQuotesOf(detail, submittedQuotes.scope === draftScope ? submittedQuotes.keys : [])
  const paymentScope = `${gameKey}:${detail?.run_id || ''}`
  const dismissedPaymentIds = dismissedPayments.scope === paymentScope
    ? dismissedPayments.ids
    : []
  const currentPayment = nextEconomyProposal(
    myPendingPayments,
    userId,
    String(detail?.gm_uid || ''),
    new Set(dismissedPaymentIds),
  ) ?? null
  const economyCurrency = economyCurrencyLabel(ruleMeta)
  const hasBlockingEconomyProposal = economyProposalList(detail).some(
    (proposal) => proposal.status === 'pending'
      && !isNonBlockingPersonalPurchase(proposal, String(detail?.run_id || '')),
  )

  const busy = actionBusy || gmBusy

  function isCurrentFinale() {
    const current = useGameStore.getState()
    const share = currentShare()
    const latest = playerFinaleOf(current.detail, current.userId, current.isGm)
    // 此处是玩家导出：GM 身份会拿到私有附注的团录，不允许自动回退到房主。
    return !!finale && !current.seatCredentialLost && current.gameKey === gameKey && share?.game === gameKey
      && share.user === userId && !ownerAuthActive(gameKey) && currentBaseUrl() === baseUrl
      && current.userId === userId && current.tableTalkRevision === identityRevision
      && latest?.runId === finale.runId && latest.finaleId === finale.finaleId && latest.revision === finale.revision
  }

  React.useEffect(() => {
    if (!gameKey) return () => useGameStore.getState().leave()
    // 先理顺注入的玩家身份（别的局的身份不能带进这一局），enter 据此判定玩家 / GM
    playShareScope.enter(gameKey)
    useGameStore.getState().enter(gameKey)
    return () => {
      useGameStore.getState().leave()
      playShareScope.leave(gameKey)
    }
  }, [gameKey])

  React.useEffect(() => {
    const lifecycle = createGameLifecycle(AppState.currentState, {
      pause: () => useGameStore.getState().pause(),
      resume: () => useGameStore.getState().resume(),
    }, overlayOpen)
    const subscription = AppState.addEventListener('change', lifecycle.change)
    // Android 锁屏/遮挡可能只通知焦点变化；Web 唤醒也不保证触发 visibilitychange。
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', lifecycle.blur) : null
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', lifecycle.focus) : null
    if (Platform.OS === 'web') {
      window.addEventListener('blur', lifecycle.blur)
      window.addEventListener('focus', lifecycle.focus)
    }
    return () => {
      subscription.remove()
      blur?.remove()
      focus?.remove()
      if (Platform.OS === 'web') {
        window.removeEventListener('blur', lifecycle.blur)
        window.removeEventListener('focus', lifecycle.focus)
      }
    }
  }, [gameKey])

  // 玩家身份失效（被踢/存档重置/本设备没有席位凭证）时只清该局的身份槽位、带着本局
  // 邀请链接回加入页；多局身份各自独立，不能连坐其他局的保存身份。
  // 成员资格以 detail.viewer 为准（isStoredPlayerMember），旧服务端回退到名单。
  React.useEffect(() => {
    if (isGm || !userId || !gameKey) return
    const removed = !!detail && (!!detail.viewer || !!detail.multiplayer) && !isStoredPlayerMember(detail, userId)
    if (!seatCredentialLost && !removed) return
    const settings = useSettingsStore.getState()
    const baseUrl = settings.baseUrl
    settings.removeShare(gameKey)
    // 同一局同一原因刚跳过一次（多个在途请求各报一次）：不重复挂载加入页
    if (!shouldBounceToJoin(joinBounceKey(baseUrl, gameKey, seatCredentialLost ? 'seat-missing' : 'removed'))) return
    router.replace({
      pathname: '/join',
      params: {
        ...joinLinkParams(buildShareLink(gameKey, baseUrl, undefined, baseUrl)),
        ...(seatCredentialLost ? { notice: 'seat' } : {}),
      },
    })
  }, [isGm, userId, detail, seatCredentialLost, gameKey, router])

  async function sendVoice(text: string) {
    // 录音/编辑期间对局可能已经变化，发送时重新检查当前状态。
    const current = useGameStore.getState()
    if (current.gameKey !== gameKey) throw new UserFacingError('dfPlayGameEnded')
    const readOnly = runReadOnlyOf(current.detail)
    if (readOnly) throw new UserFacingError(readOnly === 'preparing' ? 'dfPlayRunPreparing' : 'dfPlayGameEnded')
    if (current.actionBusy || current.gmBusy) throw new UserFacingError('dfPlayVoiceSendBusy')
    if (recovery?.kind === 'refresh') throw new UserFacingError('dfRecoveryLocked')
    if (pendingPostChecks(current.detail).length) throw new UserFacingError('dfPostCheckWaiting')
    if (economyProposalList(current.detail).some(
      (proposal) => proposal.status === 'pending'
        && !isNonBlockingPersonalPurchase(proposal, String(current.detail?.run_id || '')),
    )) throw new UserFacingError('apiErrors.economy_decision_pending')
    try {
      await current.submit(text, selectedSkill)
    } catch (error) {
      setRecovery(actionRecoveryOf(error))
      throw error
    }
    setRecovery(null)
    setPickedSkill('')
    void playGameHaptic('submit')
  }

  async function send() {
    const text = draft.trim()
    if (!text) return
    try {
      await useGameStore.getState().submit(text, selectedSkill)
      setDraft('')
      setPickedSkill('')
      setRecovery(null)
      void playGameHaptic('submit')
    } catch (error) {
      // 失败保留草稿，错误由 game store 显示在顶部横幅；需要核对的失败另给恢复提示。
      setRecovery(actionRecoveryOf(error))
    }
  }

  async function refreshForRecovery() {
    const current = recovery
    if (!current || recoveryRefreshing) return
    setRecoveryRefreshing(true)
    try {
      await useGameStore.getState().refresh()
      // 刷新本身失败时 store 会写 error 而不抛：此时仍要求再刷新一次
      if (useGameStore.getState().error) return
      const outcome = afterRecoveryRefresh(current)
      if (outcome.clearDraft) setDraft('')
      setRecovery(outcome.next)
    } finally {
      setRecoveryRefreshing(false)
    }
  }

  async function decideLuck(checkId: string, spend: boolean) {
    setLuckBusyId(checkId)
    try {
      await useGameStore.getState().decideLuck(checkId, spend)
    } catch {
      // 错误由 game store 显示在顶部横幅。
    } finally {
      setLuckBusyId('')
    }
  }

  // 服务端对暂停局/空行动局等场景返回 200 + ok:false + narration
  // （如「当前不能推进」），静默刷新会让人误以为点了没反应，统一透传成 toast。
  function gmActionNotice(result: CommandResponse | void) {
    if (result?.ok === false && result.narration) toastNotice(result.narration)
  }

  async function runGm(action: () => Promise<CommandResponse | void>) {
    try {
      gmActionNotice(await action())
    } catch (e) {
      useGameStore.setState({ error: errorMessage(e) })
    }
  }

  // 同一个 force 指令在等待检定选择时保留原结果，否则用于恢复中断的叙事生成。
  async function handleForceAdvance() {
    const asFailure = continueAsFailureFor(detail)
    const confirmed = await confirmDestructive({
      title: t(asFailure ? 'gmContinueAsFailureConfirmTitle' : 'gmForceAdvanceConfirmTitle'),
      message: t(asFailure ? 'gmContinueAsFailureConfirm' : 'gmForceAdvanceConfirm'),
      confirmText: t(asFailure ? 'gmContinueAsFailure' : 'gmForceAdvance'),
      cancelText: t('dfCommonCancel'),
    })
    if (!confirmed) return
    // 弹窗期间另一端可能已决议或超时，不把旧确认用于其它回合或另一种推进。
    const current = useGameStore.getState()
    if (current.gameKey !== gameKey || !current.isGm || runReadOnlyOf(current.detail)
      || current.detail?.run_id !== detail?.run_id || current.detail?.round_number !== detail?.round_number
      || continueAsFailureFor(current.detail) !== asFailure) return
    void runGm(() => current.advance())
  }

  async function openWorldSwitch() {
    if (!gameKey) return
    setWorldSwitchOpen(true)
    setWorldLoading(true)
    try {
      const candidates = await useGameStore.getState().fetchWorldCandidates()
      setWorldCandidates(candidates)
    } catch {
      // 静默失败
    } finally {
      setWorldLoading(false)
    }
  }

  async function handleWorldSwitch(worldId: string) {
    try {
      await useGameStore.getState().switchWorld(worldId)
      setWorldSwitchOpen(false)
    } catch {
      // 错误由 store 处理
    }
  }

  async function handleRoomPassword(password: string) {
    if (!gameKey) return
    try {
      await setGameRoomPassword(gameKey, password)
      setRoomPasswordOpen(false)
      await useGameStore.getState().refresh()
    } catch {
      // 错误由 store 处理
    }
  }

  async function openCards() {
    if (!gameKey) return
    setCardsOpen(true)
    setCardsLoading(true)
    try {
      const result = await useGameStore.getState().fetchCharacterCards()
      setCards(result.cards ?? [])
    } catch {
      // 静默失败
    } finally {
      setCardsLoading(false)
    }
  }

  async function handleSelectCard(card: import('@/api/types').CharacterCard) {
    try {
      await useGameStore.getState().applyCharacterCard(card)
      setCardsOpen(false)
    } catch {
      // 错误由 game store 显示在顶部横幅。
    }
  }

  /** 提交头像草稿（store 内按 rules-aware 能力自动分流 PUT/PATCH）；失败时抛回抽屉保持打开 */
  async function handleSavePortrait(portrait: CharacterPortrait | null) {
    await useGameStore.getState().updatePortrait(portrait)
  }

  async function openSceneGallery() {
    if (!gameKey) return
    setSceneGalleryOpen(true)
    setSceneImagesLoading(true)
    try {
      const images = await useGameStore.getState().fetchGeneratedImages()
      setSceneImages(images)
    } catch {
      // 静默失败
    } finally {
      setSceneImagesLoading(false)
    }
  }

  /** 切换/重生成叙事分支后必须刷新：服务端把选中分支写回了 gm_response */
  async function handleSwipeTo(round: number, swipeIndex: number) {
    await switchSwipe(gameKey, round, swipeIndex)
    await useGameStore.getState().refresh()
  }

  async function handleRerollSwipe(round: number) {
    await regenerateSwipe(gameKey, round)
    await useGameStore.getState().refresh()
  }

  function openPaymentComposer(quote?: PurchaseQuote) {
    const current = useGameStore.getState()
    if (current.gameKey !== gameKey || !current.detail || runReadOnlyOf(current.detail)) return
    const scope = paymentDraftScope(current.detail, current.tableTalkRevision)
    if (!quote) {
      if (current.isGm) setPaymentDraft({ scope })
      return
    }
    const source = purchaseQuoteSourceFor(quote, current.userId, current.isGm)
    if (source) setPaymentDraft({ scope, quoteDraft: { quote, source } })
  }

  async function handleCreatePayment(payload: PaymentProposalCreatePayload) {
    const current = useGameStore.getState()
    const draft = activePaymentDraft
    if (!draft || current.gameKey !== gameKey || draft.scope !== paymentDraftScope(current.detail, current.tableTalkRevision)) {
      throw new UserFacingError('dfErrorsConflict')
    }
    if (runReadOnlyOf(current.detail)) throw new UserFacingError('dfErrorsRunReadOnly')
    if (current.actionBusy || current.gmBusy) throw new UserFacingError('dfPlayPaymentResolving')
    const quoteDraft = draft.quoteDraft
    const key = quoteDraft ? purchaseQuoteKey(quoteDraft.quote) : null
    if (quoteDraft) {
      const source = purchaseQuoteSourceFor(quoteDraft.quote, current.userId, current.isGm)
      const stillPending = purchaseQuotesOf(current.detail, submittedQuotes.scope === draft.scope ? submittedQuotes.keys : [])
      if (source !== quoteDraft.source || !stillPending.some((quote) => purchaseQuoteKey(quote) === key)) {
        throw new UserFacingError('dfErrorsConflict')
      }
    } else if (!current.isGm) {
      throw new UserFacingError('dfErrorsForbidden')
    }
    await current.createPayment(payload)
    const latest = useGameStore.getState()
    if (key && draft.scope === paymentDraftScope(latest.detail, latest.tableTalkRevision)) {
      // 即使本端已开单、确认或暂时没刷新成功，也不重复展示还未从本轮投影撤下的意图。
      setSubmittedQuotes((previous) => ({
        scope: draft.scope,
        keys: [...(previous.scope === draft.scope ? previous.keys : []), key],
      }))
    }
    setPaymentDraft((open) => open === draft ? null : open)
  }

  // 运气与孤注一掷都会让叙事停在骰子卡上；只有运气时沿用上游的「运气决定」状态名
  const pendingChecks = pendingPostChecks(detail)
  const continueAsFailure = continueAsFailureFor(detail)
  // 准备结团优先于其它进行中状态（与上游 PlayView 的 stateLabel 一致）
  const stateLabel = runReadOnly === 'preparing'
    ? t('preparing')
    : pendingChecks.some((check) => check.push)
    ? t('dfPostCheckWaiting')
    : pendingChecks.length
    ? t('luckDecisionState')
    : gmThinking
      ? t('dfPlayGmThinking')
      : stateLabelOf(detail?.state, t)
  const recoveryLocked = recovery?.kind === 'refresh'
  const composerDisabled =
    recoveryLocked || pendingChecks.length > 0 || hasBlockingEconomyProposal || runReadOnly !== null
  // 只读放在最前：结团后刷新解决不了，提示「先刷新」或「等检定」都会误导
  const composerDisabledReason = runReadOnly === 'preparing'
    ? t('dfPlayRunPreparing')
    : runReadOnly === 'ended'
    ? t('dfPlayGameEnded')
    : recoveryLocked
    ? t('dfRecoveryLocked')
    : pendingChecks.length
    ? t('dfPostCheckWaiting')
    : hasBlockingEconomyProposal
      ? t('apiErrors.economy_decision_pending')
      : undefined

  const statusBadge =
    streamStatus === 'live' ? (
      <StatusBadge tone="success">{t('dfPlayConnected')}</StatusBadge>
    ) : streamStatus === 'degraded' ? (
      <StatusBadge tone="warning">{t('dfPlayPolling')}</StatusBadge>
    ) : streamStatus === 'stopped' ? (
      <StatusBadge tone="secondary">{t('dfPlayStreamStopped')}</StatusBadge>
    ) : (
      <StatusBadge tone="secondary">{t('connecting')}</StatusBadge>
    )

  function openStoryTool(tab: 'plot' | 'map') {
    setSidebarTab(tab)
    if (!isWideTablet) setSidebarOpen(true)
  }

  function openGmPanel(tab: 'controls' | 'players' | 'health' = 'controls') {
    setGmPanelTab(tab)
    setMenuOpen(true)
  }

  // 手机抽屉：情境行按钮本身就是入口和选中态，抽屉里不再重复一层剧情/地图切换，
  // 内容直接跟最近点按的入口走（与角色/感知各自独立抽屉同一模式）。
  const storySheetContent =
    sidebarTab === 'plot' ? (
      <View className="min-h-0 flex-1 pt-1">
        <PlotTracker data={plotTracker} />
      </View>
    ) : (
      <View className="min-h-0 flex-1 pt-1">
        <MapWorkspace map={map} currentScene={detail?.scene} />
      </View>
    )

  // 平板常驻侧栏：宽屏情境行不出现剧情/地图入口，内部切换条是唯一导航，保留 Tabs。
  const storyTools = (
    <Tabs
      value={sidebarTab}
      onValueChange={(value) => setSidebarTab(value as typeof sidebarTab)}
      className="flex-1 pt-1"
    >
      <TabsList>
        <TabsTrigger value="plot">
          <Text variant="small">{t('dfPlayTabPlot')}</Text>
        </TabsTrigger>
        <TabsTrigger value="map">
          <Text variant="small">{t('dfPlayTabMap')}</Text>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="plot" className="min-h-0 flex-1 pt-1">
        <PlotTracker data={plotTracker} />
      </TabsContent>
      <TabsContent value="map" className="min-h-0 flex-1 pt-1">
        <MapWorkspace map={map} currentScene={detail?.scene} />
      </TabsContent>
    </Tabs>
  )

  // 对话背景跟随服务端最新场景图：自动生图完成后 detail.scene_image 更新，
  // SSE 刷新到端上即自动换背景；无生成图（builtin/缺 asset_id）时保持素底。
  const backdropSource = sceneImageSource(gameKey, detail?.scene_image)

  // 结团只读期间服务端拒收推进/回退（409 RUN_READ_ONLY），回合流程按钮跟输入框一起锁住。
  // GM 回合流程与问 GM / 桌面对话合并为一条横向滚动栏（与快捷行动条同款交互）：
  // 按钮自然宽度不再互相挤压，窄屏左右滑动；桌面管理入口只保留情境行一处。
  const composerTopControls =
    isGm || canAskKp || tableTalkCount > 0 || tableTalkError ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="border-t border-border"
        contentContainerClassName="gap-2 px-3 pt-2"
      >
        {isGm ? (
          <>
            <Button
              size="sm"
              className="shrink-0"
              disabled={busy || continueAsFailure || hasBlockingEconomyProposal || runReadOnly !== null}
              onPress={() => void runGm(() => useGameStore.getState().advance())}
            >
              <Text>{t('dfPlayAdvance')}</Text>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0"
              disabled={busy || runReadOnly !== null}
              onPress={() => void runGm(() => useGameStore.getState().rollback())}
            >
              <Text>{t('dfPlayRollback')}</Text>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0"
              disabled={busy || runReadOnly !== null}
              onPress={() => void handleForceAdvance()}
            >
              <Icon as={ChevronsRight} size={16} />
              <Text>{t(continueAsFailure ? 'gmContinueAsFailure' : 'gmForceAdvance')}</Text>
            </Button>
            {detail?.story_mode === 'dialogue' ? (
              <Button size="sm" variant="outline" className="shrink-0" onPress={() => setStoryPortraitsOpen(true)}>
                <Text>{t('storyPortraits')}</Text>
              </Button>
            ) : null}
          </>
        ) : null}
        {canAskKp ? (
          <Button size="sm" variant="outline" className="shrink-0" onPress={() => setKpQuestionOpen(true)}>
            <Text>{t('kpQuestionAction', { gm: gmTitle })}</Text>
          </Button>
        ) : null}
        {tableTalkCount > 0 || tableTalkError ? (
          <Button size="sm" variant="ghost" className="shrink-0" onPress={() => setTableTalkOpen(true)}>
            <Text className={tableTalkError ? 'text-destructive' : ''}>
              {t('tableTalkTitle')}{tableTalkCount > 0 ? ` · ${tableTalkCount}` : ''}
            </Text>
          </Button>
        ) : null}
      </ScrollView>
    ) : null

  return (
    <Screen className="gap-0">
      {/* 键盘避让：底部垫高键盘实际高度，输入区始终可见 */}
      <View
        className="flex-1"
        style={{ paddingBottom: keyboardHeight + insets.bottom }}
      >
        {/* 顶栏 */}
        <View className="flex-row items-center gap-2 border-b border-border px-3 py-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onPress={goBack}
            accessibilityLabel={t('dfCommonBack')}
            hitSlop={8}
          >
            <Icon as={ChevronLeft} size={22} />
          </Button>
          <View className="flex-1">
            <Text variant="h4" numberOfLines={1}>
              {detail?.world_name || gameKey}
            </Text>
            <Text variant="small" numberOfLines={1}>
              {t('dfPlayRoundState', {
                round: detail?.round_number ?? '?',
                state: stateLabel,
              })}
            </Text>
          </View>
          {statusBadge}
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onPress={() => setUtilityOpen(true)}
            accessibilityLabel={t('dfPlayMoreActions')}
          >
            <Icon as={MoreHorizontal} size={21} />
          </Button>
        </View>

        {/* 情境入口：只放当前游玩中会频繁切换的内容。 */}
        <GameContextRow
          isWideTablet={isWideTablet}
          sidebarOpen={sidebarOpen}
          sidebarTab={sidebarTab}
          onOpenCharacter={() => setCharacterOpen(true)}
          attributePoints={canAllocatePoints ? availablePoints : 0}
          onOpenStoryTool={openStoryTool}
          showPendingPayments={myPendingPayments.length > 0 && !currentPayment}
          pendingPaymentsCount={myPendingPayments.length}
          onShowPendingPayments={() =>
            setDismissedPayments({ scope: paymentScope, ids: [] })
          }
          privateMessagesCount={privateMessages.length}
          onOpenPrivateMessages={() => setPrivateMessageOpen(true)}
          isGm={isGm}
          onOpenGmPanel={() => openGmPanel()}
        />

        {error ? (
          <Pressable
            className="px-3 py-1.5"
            onPress={() => void useGameStore.getState().refresh()}
          >
            <View className="absolute inset-0 bg-destructive opacity-10" />
            <Text className="text-destructive" numberOfLines={1}>
              {t('dfPlayErrorRetry', { error })}
            </Text>
          </Pressable>
        ) : null}

        {finaleScope ? (
          <View className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2">
            <Text variant="small" className="font-semibold">{t('dfFinaleTitle')}</Text>
            <Button variant="outline" size="sm" onPress={() => setOpenFinaleScope(finaleScope)}>
              <Icon as={BookOpen} size={16} />
              <Text>{t('dfFinaleOpen')}</Text>
            </Button>
          </View>
        ) : null}

        <View className="min-h-0 flex-1 flex-row">
          <View className="min-w-0 flex-1">
            {/* 时间线（生图后以最新场景图作低亮度背景） */}
            <View className="flex-1">
              <SceneBackdrop source={backdropSource} />
              <GameTimeline
                gameKey={gameKey}
                log={log}
                players={players}
                currentUserId={userId}
                loading={loading}
                loadingOlder={loadingOlder}
                logPage={logPage}
                logTotalPages={logTotalPages}
                pendingLuck={pendingLuck}
                purchaseQuotes={pendingQuotes.length ? (
                  <PurchaseQuotes
                    quotes={pendingQuotes}
                    players={players}
                    actorId={userId}
                    isGm={isGm}
                    busy={busy}
                    readOnly={runReadOnly !== null}
                    onOpenQuote={openPaymentComposer}
                  />
                ) : null}
                luckBusy={!!luckBusyId}
                liveNarration={liveNarration}
                gmThinking={gmThinking}
                submittedActions={submittedActions}
                onLoadOlder={() => void useGameStore.getState().loadOlderLog()}
                onDecideLuck={(check, spend) =>
                  void decideLuck(check.check_id ?? '', spend)
                }
                ttsAvailable={ttsAvailable}
                speech={{
                  activeText: speaker.activeText,
                  playing: speaker.playing,
                  busy: speaker.busy,
                  onToggle: (text) => void speaker.speak(text),
                }}
                isGm={isGm}
                onSwipeTo={handleSwipeTo}
                onReroll={handleRerollSwipe}
                bottomInset={ownerToken && isGm ? 56 : 0}
              />
              {/* 骰灵跟随 DF Agent：只对房主出现（点按打开助手） */}
              {ownerToken && isGm ? <PlayFamiliar gameKey={gameKey} /> : null}
            </View>

            {recovery ? (
              <ActionRecoveryBanner
                recovery={recovery}
                refreshing={recoveryRefreshing}
                onRefresh={() => void refreshForRecovery()}
                onEdit={() => setRecovery(null)}
              />
            ) : null}

            {/* 输入区 */}
            <ActionComposer
              value={draft}
              onChangeText={setDraft}
              onSend={() => void send()}
              busy={busy}
              disabled={composerDisabled}
              disabledReason={composerDisabledReason}
              quickActions={detail?.quick_actions ?? []}
              quickActionsVisible={showQuickActions}
              onToggleQuickActions={() =>
                useSettingsStore.getState().setQuickActionVisibility(quickActionKey, !showQuickActions)}
              voice={voice}
              topControls={composerTopControls}
              accessory={
                <>
                  <CheckModesTool key={gameKey} gameKey={gameKey} actorId={userId} isGm={isGm} />
                  <AdventureTool key={`adventure-${gameKey}`} gameKey={gameKey} isGm={isGm} />
                  <ActionSkillPicker
                    skills={actionSkillNames(mySheet)}
                    value={selectedSkill}
                    disabled={busy || composerDisabled}
                    onChange={setPickedSkill}
                  />
                </>
              }
            />
          </View>

          {isWideTablet && (
            <View
              className="border-l border-border bg-card px-3 py-2"
              style={{ width: gameSidebarWidth }}
            >
              {storyTools}
            </View>
          )}
        </View>
      </View>

      {/* 角色面板 */}
      <Sheet
        open={characterOpen}
        onClose={() => setCharacterOpen(false)}
        className="h-[80%]"
        scrollable={false}
      >
        {characterOpen ? (
          <View className="flex-1 gap-4 pt-1">
            <CharacterPanel
              key={`${gameKey}:${detail?.run_id ?? ''}:${userId}`}
              gameKey={gameKey}
              player={myPlayer}
              ruleAttrs={ruleAttrs}
              ruleMeta={ruleMeta}
              onEditPortrait={() => setPortraitOpen(true)}
              busy={busy}
              onAllocatePoints={canAllocatePoints
                ? (additions) => useGameStore.getState().allocatePoints(additions)
                : undefined}
            />
            {isGm && (
              <Button variant="outline" onPress={() => void openCards()}>
                <Text>{t('dfCharacterCardSelect')}</Text>
              </Button>
            )}
          </View>
        ) : null}
      </Sheet>

      {/* GM 桌面管理抽屉（流程/玩家/健康事件）；房间密码等弹窗仍由本屏持有 */}
      <GmPanelSheet
        open={menuOpen}
        onOpenChange={setMenuOpen}
        tab={gmPanelTab}
        onTabChange={setGmPanelTab}
        gameKey={gameKey}
        detail={detail}
        players={players}
        isGm={isGm}
        currentUserId={userId}
        health={health}
        busy={busy}
        onOpenRoomPassword={() => setRoomPasswordOpen(true)}
        onOpenGameSettings={() => setGameSettingsOpen(true)}
        onOpenWorldSwitch={() => void openWorldSwitch()}
        onOpenPaymentComposer={() => openPaymentComposer()}
      />

      {finale && finaleScope && openFinaleScope === finaleScope ? (
        <RunFinaleSheet key={finaleScope} gameKey={gameKey} identity={finale} isCurrent={isCurrentFinale} onClose={() => setOpenFinaleScope(null)} />
      ) : null}

      {/* 低频页面工具 */}
      <UtilitySheet
        open={utilityOpen}
        onOpenChange={setUtilityOpen}
        isGm={isGm}
        onOpenRuleHelp={() => setRuleHelpOpen(true)}
        onOpenSceneGallery={() => void openSceneGallery()}
        onOpenAssistant={ownerToken ? () => {
          // 从对局里打开：每轮请求带上当前对局，Agent 据此理解「这局」指哪一局
          useAssistantStore.getState().setContext({ route: 'play', game_key: gameKey })
          router.push('/assistant')
        } : undefined}
      />

      {/* 侧边栏（窄屏抽屉）：内容跟随情境行点按的入口，见 storySheetContent */}
      {!isWideTablet && (
        <Sheet
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          className="h-[80%]"
          scrollable={false}
        >
          {storySheetContent}
        </Sheet>
      )}

      {/* 私信面板 */}
      <Sheet
        open={privateMessageOpen}
        onClose={() => setPrivateMessageOpen(false)}
        className="h-[80%]"
        scrollable={false}
      >
        <PrivateMessagePanel messages={privateMessages} />
      </Sheet>

      {/* 世界观切换 */}
      <WorldSwitchModal
        open={worldSwitchOpen}
        currentWorldId={detail?.world_id}
        candidates={worldCandidates}
        loading={worldLoading}
        busy={busy}
        onClose={() => setWorldSwitchOpen(false)}
        onSwitch={(worldId) => void handleWorldSwitch(worldId)}
      />

      <KpQuestionSheet
        gameKey={gameKey}
        open={kpQuestionOpen}
        onClose={() => setKpQuestionOpen(false)}
      />
      <Sheet open={tableTalkOpen} onClose={() => setTableTalkOpen(false)}>
        <Text variant="h3">{t('tableTalkTitle')}</Text>
        <TableTalkPanel gameKey={gameKey} />
      </Sheet>
      {isGm ? (
        <StoryPortraitsTool
          key={gameKey}
          open={storyPortraitsOpen}
          onClose={() => setStoryPortraitsOpen(false)}
          gameKey={gameKey}
          ruleId={ruleMeta?.rule_id ?? ''}
        />
      ) : null}
      {isGm ? (
        <GameSettingsSheet
          key={`${gameKey}:${identityRevision}`}
          gameKey={gameKey}
          open={gameSettingsOpen}
          onClose={() => setGameSettingsOpen(false)}
          narrativePerspective={detail?.narrative_perspective}
          awayPolicy={detail?.away_control_policy}
          onSaved={(savedGameKey, change) => {
            const current = useGameStore.getState()
            if (current.gameKey !== savedGameKey || current.tableTalkRevision !== identityRevision) return
            if ('narrativePerspective' in change && current.detail) {
              useGameStore.setState({ detail: { ...current.detail, narrative_perspective: change.narrativePerspective } })
            }
            if ('awayPolicy' in change && current.detail) {
              useGameStore.setState({ detail: { ...current.detail, away_control_policy: change.awayPolicy } })
            }
            void current.refresh()
          }}
        />
      ) : null}

      {/* 房间密码 */}
      <RoomPasswordModal
        open={roomPasswordOpen}
        hasPassword={detail?.has_room_password ?? false}
        busy={busy}
        onClose={() => setRoomPasswordOpen(false)}
        onSave={(password) => void handleRoomPassword(password)}
      />

      {/* 对局内换头像：PortraitPicker 五来源 + 草稿保存，busy/错误由 store 与抽屉内管理 */}
      <CharacterPortraitSheet
        open={portraitOpen}
        onClose={() => setPortraitOpen(false)}
        ruleId={ruleMeta?.rule_id ?? ''}
        name={myPlayer?.character_name ?? ''}
        value={myPlayer?.character_sheet?.portrait ?? null}
        busy={busy}
        onSave={handleSavePortrait}
      />

      {/* 角色卡选择 */}
      <CharacterCardsModal
        open={cardsOpen}
        cards={cards}
        loading={cardsLoading}
        busy={busy}
        onClose={() => setCardsOpen(false)}
        onSelect={(card) => void handleSelectCard(card)}
      />

      {/* 规则帮助 */}
      <RuleHelpModal
        open={ruleHelpOpen}
        meta={ruleMeta}
        onClose={() => setRuleHelpOpen(false)}
      />

      {/* 场景图集 */}
      <SceneGalleryModal
        open={sceneGalleryOpen}
        gameKey={gameKey}
        images={sceneImages}
        loading={sceneImagesLoading}
        onClose={() => setSceneGalleryOpen(false)}
      />

      {activePaymentDraft ? (
        <PaymentComposerSheet
          players={players}
          quoteDraft={activePaymentDraft.quoteDraft}
          currencySystem={ruleMeta?.currency_system ?? null}
          busy={busy}
          onClose={() => {
            if (!useGameStore.getState().gmBusy) setPaymentDraft(null)
          }}
          onSubmit={handleCreatePayment}
        />
      ) : null}

      {/* 先退出开单表单，再显示权威提案，避免两个支付抽屉同时打开。 */}
      <PaymentModal
        key={String(currentPayment?.id || '')}
        payment={activePaymentDraft ? null : currentPayment}
        currency={economyCurrency}
        currencySystem={ruleMeta?.currency_system ?? null}
        playerName={(uid) =>
          players.find((player) => player.user_id === uid)?.character_name || uid || '—'
        }
        actorId={userId}
        gmUid={String(detail?.gm_uid || '')}
        runId={String(detail?.run_id || '')}
        solo={Boolean(detail?.solo_mode)}
        onDismiss={(paymentId) =>
          setDismissedPayments((current) => {
            const ids = current.scope === paymentScope ? current.ids : []
            return {
              scope: paymentScope,
              ids: ids.includes(paymentId) ? ids : [...ids, paymentId],
            }
          })
        }
        onResolve={(paymentId, accepted) =>
          useGameStore.getState().decidePayment(paymentId, accepted)
        }
      />
    </Screen>
  )
}
