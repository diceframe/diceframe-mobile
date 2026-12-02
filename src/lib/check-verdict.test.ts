import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type { T } from '@/i18n/t'

import {
  isVerdictSuccess,
  legacyVerdictCode,
  normalizeVerdictCode,
  plainPercentileLevel,
  verdictCodeOf,
  verdictText,
} from './check-verdict'

const en = i18n.getFixedT('en') as unknown as T
const ja = i18n.getFixedT('ja') as unknown as T
const de = i18n.getFixedT('de') as unknown as T

describe('检定等级 code', () => {
  it('只认服务端 code，不做子串猜测', () => {
    expect(normalizeVerdictCode('hard_success')).toBe('hard_success')
    expect(normalizeVerdictCode('HARD_SUCCESS')).toBe('hard_success')
    expect(normalizeVerdictCode('hard success')).toBe('')
    expect(normalizeVerdictCode(undefined)).toBe('')
    expect(normalizeVerdictCode('')).toBe('')
  })

  it('历史标签精确回推（上游 verdict_labels 同表），表外散文当未知', () => {
    expect(legacyVerdictCode('普通成功')).toBe('regular_success')
    expect(legacyVerdictCode('失敗')).toBe('failure')
    expect(legacyVerdictCode('Fehler')).toBe('')
    expect(legacyVerdictCode('检定成功')).toBe('')
  })

  it('结论按 code 而非显示语言：日/德对局的成功不会被读成失败', () => {
    // 上游 #1012 补齐 ja/de/ru 的 verdict 译文后，等级标签不再退回英文
    expect(verdictText('hard_success', ja)).toBe('困難成功')
    expect(verdictText('critical_failure', en)).toBe('Critical failure')
    // 旧服务端没有 code 时仍按中文标签出界面文案，非中文自定义运行时的散文原样保留。
    expect(verdictText('极难成功', en)).toBe('Extreme success')
    expect(verdictText('大成功', ja)).toBe('大成功')
    expect(verdictText('extreme_success', de)).toBe('Extremer Erfolg')
    expect(verdictText('critical_failure', de)).toBe('Kritischer Fehlschlag')
    expect(verdictText('运气用尽了', en)).toBe('运气用尽了')
    expect(verdictText('', en)).toBe('')
  })

  it('success 与 regular_success 同级；失败与不达标都不是成功', () => {
    expect(isVerdictSuccess('success')).toBe(true)
    expect(isVerdictSuccess('regular_success')).toBe(true)
    expect(isVerdictSuccess('critical_success')).toBe(true)
    expect(isVerdictSuccess('failure')).toBe(false)
    expect(isVerdictSuccess('critical_failure')).toBe(false)
    expect(isVerdictSuccess('')).toBe(false)
  })

  it('code 优先，其次骰面标记，最后精确标签', () => {
    expect(verdictCodeOf({ verdict_code: 'failure', is_critical: true })).toBe('failure')
    expect(verdictCodeOf({ is_fumble: true, verdict: '困难成功' })).toBe('critical_failure')
    expect(verdictCodeOf({ verdict: '普通成功' })).toBe('regular_success')
    expect(verdictCodeOf({ verdict: '检定成功' })).toBe('')
    expect(verdictCodeOf(null)).toBe('')
  })

  it('只有百分制三档能当作原出目等级', () => {
    expect(plainPercentileLevel('hard_success')).toBe('hard_success')
    expect(plainPercentileLevel('success')).toBe('')
    expect(plainPercentileLevel('critical_success')).toBe('')
    expect(plainPercentileLevel('')).toBe('')
  })
})
