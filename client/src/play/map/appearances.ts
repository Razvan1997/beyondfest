import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { worldKey } from '@/play/game'
import type { World } from '@/shared/zones'

/**
 * Reads the world again at the moment the server says it changes by itself (a chest's hour comes,
 * an announcement starts or stops being shown), so the map follows without a reload. The wait is
 * measured on the server's clock (its "now" in the snapshot against that moment) from when the
 * snapshot arrived: the phone's own clock is not trusted.
 */
export function useAppearances(world: World | undefined) {
  const queryClient = useQueryClient()
  const serverUtc = world?.serverUtc
  const next = world?.nextChangeUtc ? Date.parse(world.nextChangeUtc) : null

  useEffect(() => {
    if (next === null || !serverUtc) {
      return
    }
    const arrivedAt = queryClient.getQueryState(worldKey)?.dataUpdatedAt || Date.now()
    const wait = next - Date.parse(serverUtc) - (Date.now() - arrivedAt)
    // A second past the moment, so the server surely answers with the change; capped at what a timer can hold.
    const timer = window.setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: worldKey }),
      Math.min(Math.max(wait, 0) + 1000, 2_000_000_000),
    )
    return () => window.clearTimeout(timer)
  }, [next, serverUtc, queryClient])
}
