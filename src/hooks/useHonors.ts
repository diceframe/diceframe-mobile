import * as React from 'react'

import { errorMessage } from '@/api/client'
import { fetchHonorsState, fetchHonorsWall, isHonorsOwnerOnly } from '@/api/honors'
import type { HonorsStateResponse, HonorsWallResponse } from '@/api/types'

/**
 * 荣誉殿堂只读数据源。
 *
 * 两条独立请求：`/honors` 只对房主开放（玩家席位 403 时不报错，只收起「我的勋章」），
 * `/honors/wall` 任何身份都能读。翻页只重拉荣誉墙，不重拉本机铭牌。
 */
export function useHonors() {
  const [mine, setMine] = React.useState<HonorsStateResponse | null>(null)
  /** 玩家席位看不到本机铭牌：收起「我的勋章」而不是整页报错 */
  const [mineRestricted, setMineRestricted] = React.useState(false)
  const [wall, setWall] = React.useState<HonorsWallResponse | null>(null)
  const [page, setPage] = React.useState(1)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState('')

  async function loadMine() {
    try {
      setMine(await fetchHonorsState())
      setMineRestricted(false)
    } catch (cause) {
      if (isHonorsOwnerOnly(cause)) {
        setMine(null)
        setMineRestricted(true)
        return
      }
      // 本机铭牌失败不挡住荣誉墙
      setMine(null)
    }
  }

  async function loadWall(nextPage: number) {
    try {
      const result = await fetchHonorsWall(nextPage)
      setWall(result)
      setPage(nextPage)
      setError('')
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  async function load() {
    setLoading(true)
    await Promise.all([loadMine(), loadWall(1)])
    setLoading(false)
  }

  async function goPage(nextPage: number) {
    setLoading(true)
    await loadWall(nextPage)
    setLoading(false)
  }

  React.useEffect(() => { queueMicrotask(() => void load()) }, [])

  return { mine, mineRestricted, wall, page, loading, error, refresh: load, goPage }
}