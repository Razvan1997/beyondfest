import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { worldKey } from '@/play/game'
import type { World } from '@/shared/zones'

/** The earliest of the moments still to come at which what the map shows changes by itself. */
function nextChange(world: World | undefined): number | null {
  const moments = (world?.spawns ?? [])
    .map((spawn) => (spawn.availableFromUtc ? Date.parse(spawn.availableFromUtc) : Number.NaN))
    .filter(Number.isFinite)
  return moments.length > 0 ? Math.min(...moments) : null
}

/**
 * Reads the world again when the next chest's hour comes, so it stops being greyed without a
 * reload. The wait is measured on the server's clock (its "now" in the snapshot against the
 * chest's hour) from the moment the snapshot arrived: the phone's own clock is not trusted.
 */
export function useAppearances(world: World | undefined) {
  const queryClient = useQueryClient()
  const serverUtc = world?.serverUtc
  const next = nextChange(world)

  useEffect(() => {
    if (next === null || !serverUtc) {
      return
    }
    const arrivedAt = queryClient.getQueryState(worldKey)?.dataUpdatedAt || Date.now()
    const wait = next - Date.parse(serverUtc) - (Date.now() - arrivedAt)
    // A second past the hour, so the server surely answers "it is here"; capped at what a timer can hold.
    const timer = window.setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: worldKey }),
      Math.min(Math.max(wait, 0) + 1000, 2_000_000_000),
    )
    return () => window.clearTimeout(timer)
  }, [next, serverUtc, queryClient])
}
