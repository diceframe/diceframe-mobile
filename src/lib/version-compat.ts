/**
 * 服务器 ↔ App 双向版本兼容判定（纯逻辑）。
 *
 * 契约与上游对齐：
 * - 服务器经公开的 GET /api/config 下发 `server_version` 与
 *   `min_client_version`（见上游 web_server.py `_public_config`）。
 * - App 自身要求服务器的最低版本（APP_MIN_SERVER_VERSION）。
 * - 两条版本线独立（服务器 2.x、App 0.x），不比大小，只比"是否低于对方
 *   声明的最低兼容版本"：
 *   - App 版本 < 服务器的 min_client_version → 服务器较新，提示升级 App；
 *   - 服务器版本 < App 的最低服务器版本 → 服务器较旧，提示升级服务器。
 * - 服务器不下发版本字段（或字段不可解析）→ 按"服务器过旧"阻断：版本元数据自
 *   2.5.9 起就随 /api/config 下发，拿不到版本号的服务器必然早于
 *   APP_MIN_SERVER_VERSION。
 *
 * 比较语义与上游 src/version.py `version_below` 一致：点分数字段逐段比较、
 * 短侧补 0；beta/rc 后缀按主版本号（"1.9.12-beta.1" 视为满足 "1.9.12"）。
 */

/**
 * 本 App 能正确对接的最低服务器版本（低于它在连接入口提示升级服务器）。
 *
 * 0.7.0 的下限定在 v3.3.3：本端硬依赖的契约都在这条线以内——席位控制
 * （`players[].control`、`away_control_policy`）、货币 V2（`rule_meta.currency_system`）、
 * 结团流程（`run_lifecycle`）、待报价（`pending_purchase_quotes`）、扫码登录的配对端点，
 * 以及房间密码加固（上游 92f91d6e，已在 v3.3.3 内）。
 *
 * 不抬到 3.4.0：ADR-0015 的 `verdict_code` 确实从 3.4.0 才有，但 3.3.3 服务端仍能给出
 * 可判定的等级（只发标签文本，`src/lib/check-verdict.ts` 的精确标签表覆盖四语）。
 * 抬到 3.4.0 只是把一批本来能正常玩的服务器挡在门外，换不来任何可删的兼容代码。
 *
 * 移动端不做跨版本降级：缺了上面那些字段不是"少一个功能"，而是余额显示成基础单位
 * 整数、AI 托管席位被当成真人等待——界面会给出错误的事实。与其在每个读取点写降级分支，
 * 不如在入口一次性报"服务器版本过旧"。升级这里时同步复核 README 与 AGENTS 的兼容说明。
 */
export const APP_MIN_SERVER_VERSION = '3.3.3'

export type ServerCompatStatus = 'ok' | 'app-too-old' | 'server-too-old'

/** 服务器在 /api/config 里下发的版本元数据（AppConfig 的相关子集） */
export interface ServerVersionMeta {
  server_version?: unknown
  min_client_version?: unknown
}

/** 与上游 version_below 同语义：非数字段按 0，beta/rc 后缀不参与比较 */
export function parseVersionParts(value: string): number[] {
  return String(value)
    .trim()
    .replace(/^[vV]/, '')
    .split('.')
    .map((chunk) => {
      const n = Number.parseInt(chunk.split('-')[0] ?? '', 10)
      return Number.isFinite(n) && n >= 0 ? n : 0
    })
}

/** 语义化比较：current 是否低于 minimum（等号视为满足） */
export function versionBelow(minimum: string, current: string): boolean {
  const min = parseVersionParts(minimum)
  const cur = parseVersionParts(current)
  const len = Math.max(min.length, cur.length)
  for (let i = 0; i < len; i++) {
    const a = min[i] ?? 0
    const b = cur[i] ?? 0
    if (a !== b) return a > b
  }
  return false
}

/**
 * 双向兼容判定。缺失或不可解析的 server_version 一律按"服务器过旧"处理。
 * 单独缺失 min_client_version 时跳过"App 过旧"检查（服务器没声明下限就不拦）。
 * 两边阈值同时不满足时优先报 App 过旧（升级 App 总是用户能自己完成的那条路）。
 */
export function serverCompatibility(
  meta: ServerVersionMeta,
  appVersion: string,
  appMinServerVersion: string = APP_MIN_SERVER_VERSION,
): ServerCompatStatus {
  const serverVersion = typeof meta.server_version === 'string' ? meta.server_version.trim() : ''
  // 解析不出任何非零数字段（缺失/"unknown" 之类占位）→ 一定早于本 App 要求的版本
  if (!serverVersion || parseVersionParts(serverVersion).every((n) => n === 0)) return 'server-too-old'

  const minClient = typeof meta.min_client_version === 'string' ? meta.min_client_version.trim() : ''
  if (minClient && appVersion && versionBelow(minClient, appVersion)) return 'app-too-old'
  if (versionBelow(appMinServerVersion, serverVersion)) return 'server-too-old'
  return 'ok'
}
