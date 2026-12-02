import type { CheckResult } from '@/api/types'
import { isVerdictSuccess, verdictCodeOf } from './check-verdict'

export type CheckStatus = 'critical' | 'fumble' | 'success' | 'failure'

/**
 * 检定结果分级：等级 code 优先，其次服务端投影的骰面标记，最后才看文本。
 * 检定卡渲染与触觉推导共用此判定，避免两处标准漂移。
 *
 * code 是服务端结算后的**最终**结论（难度不达标、对抗落败都已降级），所以这里不重算规则；
 * 只有服务端版本 < 3.4.0（本端底线 3.3.3 就在内）、旧存档与只回显标签的运行时没有 code
 * 时，才退回 is_critical / is_fumble 与历史标签字样，认不出按失败（理由见 `check-verdict.ts`）。
 */
export function checkStatusOf(check: CheckResult): CheckStatus {
  const code = verdictCodeOf(check)
  if (code === 'critical_success') return 'critical'
  if (code === 'critical_failure') return 'fumble'
  if (code) return isVerdictSuccess(code) ? 'success' : 'failure'
  if (check.is_critical) return 'critical'
  if (check.is_fumble) return 'fumble'
  // 只剩自定义运行时写的散文：按历史标签的字样特征粗判，不做规则推断。
  const verdict = String(check.verdict || '').toLowerCase()
  return verdict.includes('成功') || verdict.includes('success') || verdict.includes('erfolg')
    ? 'success'
    : 'failure'
}
