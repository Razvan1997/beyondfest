import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'
import type { PlayerPosition } from '@/shared/world'

export type ClaimResult = components['schemas']['ClaimResponse']
export type Inventory = components['schemas']['InventoryResponse']
export type OwnedItem = components['schemas']['OwnedItemView']
export type OwnedPrize = components['schemas']['OwnedPrizeView']
export type Leaderboard = components['schemas']['LeaderboardResponse']

/** The same key the participant's home screen reads the published world with. */
export const worldKey = ['world'] as const
export const inventoryKey = ['inventory'] as const
export const leaderboardKey = ['leaderboard'] as const
/** The participant's quests. It lives here because a claim refreshes it; `quests/quests.ts` hands it on. */
export const questsKey = ['quests'] as const

/** Everything the participant owns. The token count ("wealth") is summed by the server. */
export function useInventory() {
  return useQuery({
    queryKey: inventoryKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/inventory', token)),
  })
}

/** What another participant owns, as everybody in the festival can see it. Read when its panel opens. */
export function usePlayerInventory(playerId: string | null) {
  return useQuery({
    queryKey: ['player-inventory', playerId],
    queryFn: () => withSession('player', (token) => apiPost('/api/players/inventory', { playerId: playerId ?? '' }, token)),
    enabled: playerId !== null,
  })
}

/** Every player, richest first. Read only while its panel is open; refreshed when the server announces a change. */
export function useLeaderboard(enabled: boolean) {
  return useQuery({
    queryKey: leaderboardKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/leaderboard', token)),
    enabled,
  })
}

/**
 * Opens a chest or picks up tokens. Only the resource and the position are sent: what it gives,
 * and whether the participant is close enough, is decided by the server.
 */
export function useClaim() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ spawnId, position }: { spawnId: string; position: PlayerPosition }) =>
      withSession('player', (token) =>
        apiPost(
          '/api/claims',
          {
            spawnId,
            position: { lat: position.lat, lng: position.lng, accuracyMeters: position.accuracyMeters, isDemo: position.isDemo },
          },
          token,
        ),
      ),
    onSuccess: () => {
      // "Taken by me" is not announced on the hub: the one who acted reads the world again.
      void queryClient.invalidateQueries({ queryKey: worldKey })
      void queryClient.invalidateQueries({ queryKey: inventoryKey })
      void queryClient.invalidateQueries({ queryKey: leaderboardKey })
      // A quest's object counts towards the quest; the last one finishes it.
      void queryClient.invalidateQueries({ queryKey: questsKey })
    },
  })
}
