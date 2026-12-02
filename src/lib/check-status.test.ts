import { describe, expect, it } from 'vitest'

import { checkStatusOf } from './check-status'

describe('checkStatusOf', () => {
  it('is_critical / is_fumble 字段优先', () => {
    expect(checkStatusOf({ is_critical: true, verdict: '失败' })).toBe('critical')
    expect(checkStatusOf({ is_fumble: true, verdict: '成功' })).toBe('fumble')
  })

  it('无字段时按 verdict 文本判定，无法识别视为失败', () => {
    expect(checkStatusOf({ verdict: '检定成功' })).toBe('success')
    expect(checkStatusOf({ verdict: 'Success' })).toBe('success')
    expect(checkStatusOf({ verdict: 'Erfolg' })).toBe('success')
    // 3.3.3 服务端就是这副形状：不带 code、只发引擎的等级标签，按标签表回推后仍是成功
    expect(checkStatusOf({ verdict: '困难成功' })).toBe('success')
    expect(checkStatusOf({ verdict: '检定失败' })).toBe('failure')
    expect(checkStatusOf({})).toBe('failure')
  })

  it('verdict_code 是结论权威：显示文本与之矛盾时按 code', () => {
    // 3.4.0 起 verdict 按对局语言渲染，端上不得再从字样推结论
    expect(checkStatusOf({ verdict_code: 'failure', verdict: '成功' })).toBe('failure')
    expect(checkStatusOf({ verdict_code: 'critical_failure', verdict: 'ファンブル' })).toBe('fumble')
    expect(checkStatusOf({ verdict_code: 'critical_success' })).toBe('critical')
    expect(checkStatusOf({ verdict_code: 'hard_success' })).toBe('success')
    // 难度不达标：骰面等级是普通成功，最终结论仍是失败
    expect(checkStatusOf({ verdict_code: 'failure', achieved_verdict: 'regular_success' })).toBe('failure')
  })
})
