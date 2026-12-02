import type { CheckResult } from '@/api/types'
import type { TKey } from '@/i18n/keyset'
import type { T } from '@/i18n/t'
import { legacyVerdictCode, normalizeVerdictCode, plainPercentileLevel, verdictCodeOf, verdictLabel, verdictText } from './check-verdict'

const REQUIRED_LABEL = {
  regular: 'dfCheckRequiredRegular',
  hard: 'checkRequiredHard',
  extreme: 'checkRequiredExtreme',
} as const satisfies Record<string, TKey>

const OPPOSED_OUTCOME_LABEL = {
  win: 'dfCheckOpposedWon',
  lose: 'dfCheckOpposedLost',
  tie: 'dfCheckOpposedTied',
} as const satisfies Record<string, TKey>

export { verdictText as cocVerdictText } from './check-verdict'

function lookupLabel<K extends string>(labels: Record<K, TKey>, value: string | undefined): TKey | undefined {
  return value && Object.hasOwn(labels, value) ? labels[value as K] : undefined
}

/** 本次要求的阈值由服务端给出；缺字段不在端上拿技能值重算。 */
export function cocRequiredThresholdOf(check: CheckResult): number | undefined {
  const threshold = check.required_threshold
  if (!check.opposed && lookupLabel(REQUIRED_LABEL, check.difficulty)
    && typeof threshold === 'number' && Number.isFinite(threshold)) return threshold
}

export interface CocEvidenceRow {
  kind: 'required' | 'achieved' | 'opponent' | 'opponentDice' | 'outcome'
  text: string
}

/** 服务端区分骰面等级、所需等级与最终裁决；本端只展示，不参与比较或改判。 */
export function cocCheckEvidenceOf(check: CheckResult, t: T): CocEvidenceRow[] {
  const rows: CocEvidenceRow[] = []
  const threshold = cocRequiredThresholdOf(check)
  const requiredLabel = lookupLabel(REQUIRED_LABEL, check.difficulty)
  if (requiredLabel && threshold !== undefined) {
    rows.push({ kind: 'required', text: t(requiredLabel, { max: threshold }) })
  }

  // 成功时服务端省略 achieved_verdict（花幸运后的 verdict 是改判，不是原出目等级），
  // 此时只能从百分制三档里取；其余情况不在端上重算规则。
  const rolled = normalizeVerdictCode(check.achieved_verdict) || legacyVerdictCode(check.achieved_verdict)
    || (typeof check.threshold === 'number' && check.luck_decision !== 'spent'
      ? plainPercentileLevel(verdictCodeOf(check)) : '')
  if (rolled) {
    rows.push({ kind: 'achieved', text: t('checkAchievedVerdict', { verdict: verdictLabel(rolled, t) }) })
  }

  const opponent = check.opposed
  if (!opponent) return rows
  const name = check.opponent_name?.trim() || t('checkOpponent')
  if (opponent.opponent_verdict) {
    rows.push({ kind: 'opponent', text: t('checkOpposedDetail', { name, verdict: verdictText(opponent.opponent_verdict, t) }) })
  }
  if (typeof opponent.opponent_roll === 'number' && Number.isFinite(opponent.opponent_roll)) {
    const max = typeof opponent.opponent_threshold === 'number' && Number.isFinite(opponent.opponent_threshold)
      ? ` / ${opponent.opponent_threshold}%` : ''
    const dice = [opponent.opponent_verdict ? '' : name, opponent.opponent_skill, `d100=${opponent.opponent_roll}${max}`]
    rows.push({ kind: 'opponentDice', text: dice.filter(Boolean).join(' · ') })
  }
  const outcome = lookupLabel(OPPOSED_OUTCOME_LABEL, opponent.outcome)
  if (outcome) rows.push({ kind: 'outcome', text: t(outcome) })
  return rows
}
