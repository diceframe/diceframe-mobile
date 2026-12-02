/**
 * 荣誉殿堂（只读）：GET /honors（本机铭牌与图鉴）、GET /honors/wall（社区荣誉墙）。
 *
 * 契约见上游 frontend-v2/src/api/honors.ts 与 src/webui/routes/honors.py：
 * - `/honors` 只对房主开放（`require_content_owner`，玩家席位拿 403 OWNER_REQUIRED）；
 * - `/honors/wall` 公开，任何身份都能读，离线时 `source: 'offline'` 并带 `reason`；
 * - 本端只读：`/honors/activate`、`/honors/featured`、`DELETE /honors` 是 Web 设置页的
 *   管理动作（点亮、改主打、移除），移动端不做，见 docs/mobile-feature-gaps.md。
 * - 页面参数走 client 的 `query`，不手拼 `?`；徽章名是服务端下发的多语言字典，不走 i18n key。
 */
import { ApiError, api } from './client'
import type { HonorsStateResponse, HonorsWallResponse } from './types'

/** 荣誉墙每页张数：Web 默认 60，手机一屏放不下，取 20 减少长滚与切换成本 */
export const HONORS_WALL_PAGE_SIZE = 20

export function fetchHonorsState(): Promise<HonorsStateResponse> {
  return api<HonorsStateResponse>('/honors')
}

export function fetchHonorsWall(page = 1, limit = HONORS_WALL_PAGE_SIZE): Promise<HonorsWallResponse> {
  return api<HonorsWallResponse>('/honors/wall', { query: { page, limit } })
}

/** `/honors` 对玩家席位是 403 OWNER_REQUIRED：那是「看不到自己的铭牌」，不是页面错误 */
export function isHonorsOwnerOnly(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && error.code === 'OWNER_REQUIRED'
}