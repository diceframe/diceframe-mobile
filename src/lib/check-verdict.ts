/**
 * 检定成功等级 code（对齐上游 src/engine/check_verdict.py + src/compat/verdict_labels.py）。
 *
 * 上游 #882 起，`CheckResult.verdict` 只是**按对局语言冻结的显示文本**，不再是身份：
 * 判断一律读 `verdict_code`（`achieved_verdict` / `opposed.opponent_verdict` 同样改成 code）。
 * 端上若继续从文本里凑「成功」二字，日语/德语对局会把成功判成失败——检定卡配色、震动、
 * 骰灵反应全跟着错，所以这里把「文本 → 结论」这条路彻底断掉。
 *
 * 这张表同时兜两类来源：一是还没到 ADR-0015 的服务端（最低版本线 3.3.3 上只有标签
 * 文本，没有 code），二是 ADR-0015 之前写入的历史存档与只回显标签的自定义规则集 / 插件
 * 载荷——就算服务端升到 3.4.0，后两者依旧只有 `verdict` 文本（服务端只在内部消费者里用
 * `check_verdict.code_of()` 归一，不往客户端投影里补字段）。上游把同一张表放在
 * `src/compat/verdict_labels.py` 并写明“没有生产者写裸标签前不删”（ADR 阶段 2），
 * Web 端不读标签只读声明的 code，本端带同表是为了不让这些来源丢掉等级细分。
 * 按上游口径：整串相等 + 大小写折叠，表外的散文当未知，不做子串猜测。
 *
 * 等级文案复用上游镜像 `verdict.<code>`（不再另建 df key）：上游本轮只写了 zh/en，
 * ja/de 经镜像的英文补齐暂时显示英文，上游补上译文后重跑 `scripts/sync-upstream-i18n.mjs`
 * 即自动生效（补齐是每次重跑现算的，不会固化成英文）。
 */
import type { CheckResult } from '@/api/types'
import type { TKey } from '@/i18n/keyset'
import type { T } from '@/i18n/t'

export type CheckVerdictCode =
  | 'critical_failure'
  | 'failure'
  | 'success'
  | 'regular_success'
  | 'hard_success'
  | 'extreme_success'
  | 'critical_success'

/** 与服务端 RANK 同表：success 与 regular_success 同为 1 级，比较时不分词汇表。 */
const RANK: Record<CheckVerdictCode, number> = {
  critical_failure: -1,
  failure: 0,
  success: 1,
  regular_success: 1,
  hard_success: 2,
  extreme_success: 3,
  critical_success: 4,
}

/** 等级 → 文案 key（全部复用上游镜像的 `verdict.<code>`） */
const VERDICT_KEYS = {
  critical_failure: 'verdict.critical_failure',
  failure: 'verdict.failure',
  success: 'verdict.success',
  regular_success: 'verdict.regular_success',
  hard_success: 'verdict.hard_success',
  extreme_success: 'verdict.extreme_success',
  critical_success: 'verdict.critical_success',
} as const satisfies Record<CheckVerdictCode, TKey>

/** 上游 src/compat/verdict_labels.py 的逐字镜像（键已大小写折叠）。 */
const LEGACY_LABELS: Record<string, CheckVerdictCode> = {
  大成功: 'critical_success',
  'critical success': 'critical_success',
  'kritischer erfolg': 'critical_success',
  クリティカル: 'critical_success',
  极难成功: 'extreme_success',
  'extreme success': 'extreme_success',
  'extremer erfolg': 'extreme_success',
  イクストリーム成功: 'extreme_success',
  困难成功: 'hard_success',
  'hard success': 'hard_success',
  'schwerer erfolg': 'hard_success',
  ハード成功: 'hard_success',
  普通成功: 'regular_success',
  'regular success': 'regular_success',
  'normaler erfolg': 'regular_success',
  レギュラー成功: 'regular_success',
  成功: 'success',
  success: 'success',
  erfolg: 'success',
  大失败: 'critical_failure',
  'critical failure': 'critical_failure',
  fumble: 'critical_failure',
  'kritischer fehlschlag': 'critical_failure',
  ファンブル: 'critical_failure',
  失败: 'failure',
  failure: 'failure',
  fehlschlag: 'failure',
  失敗: 'failure',
}

/** 已知 code，否则 ''。绝不从散文猜。 */
export function normalizeVerdictCode(value: unknown): CheckVerdictCode | '' {
  const text = String(value ?? '').trim().toLowerCase()
  return text in RANK ? (text as CheckVerdictCode) : ''
}

/** 历史显示标签 → code；表外（含任意散文）返回 ''。 */
export function legacyVerdictCode(label: unknown): CheckVerdictCode | '' {
  return LEGACY_LABELS[String(label ?? '').trim().toLowerCase()] ?? ''
}

/** 这张检定的等级 code（上游 code_of 的同序）：声明的 code → 骰面标记 → 精确历史标签。 */
export function verdictCodeOf(
  check: Pick<CheckResult, 'verdict_code' | 'verdict' | 'is_critical' | 'is_fumble'> | null | undefined,
): CheckVerdictCode | '' {
  return normalizeVerdictCode(check?.verdict_code)
    || (check?.is_critical ? 'critical_success' : '')
    || (check?.is_fumble ? 'critical_failure' : '')
    || legacyVerdictCode(check?.verdict)
}

export function isVerdictSuccess(code: CheckVerdictCode | ''): boolean {
  return code !== '' && RANK[code] >= 1
}

/** 已知等级的界面文案。 */
export function verdictLabel(code: CheckVerdictCode, t: T): string {
  return t(VERDICT_KEYS[code])
}

/** 一个 code 或历史标签 → 界面语言的等级文案；两者都不认识时原样交出（不丢服务端信息）。 */
export function verdictText(value: string | undefined, t: T): string {
  if (!value) return ''
  const code = normalizeVerdictCode(value) || legacyVerdictCode(value)
  return code ? verdictLabel(code, t) : value
}

/** 百分制骰面的普通/困难/极难三档（服务端省略 achieved_verdict 时用它倒推原出目等级）。 */
export function plainPercentileLevel(code: CheckVerdictCode | ''): CheckVerdictCode | '' {
  return code === 'regular_success' || code === 'hard_success' || code === 'extreme_success' ? code : ''
}
