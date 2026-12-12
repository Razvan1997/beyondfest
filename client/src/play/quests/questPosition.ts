import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { apiPost, ApiRequestError } from '@/api/client'
import { distanceMeters, type PlayerLocation } from '@/play/position'
import { withSession } from '@/shared/session'
import type { PlayerPosition } from '@/shared/world'
import { questsKey, useQuests, type Quest } from './quests'

/** A sample about every 3 s, or sooner once the participant has moved 5 m, but never more than one a second. */
const EVERY_MS = 3_000
const MOVED_METERS = 5
const MIN_GAP_MS = 1_000
const refusalKey = ['quests', 'position-refusal'] as const

/** A quest whose progress the server counts from the positions the phone sends. */
export function countsPositions(quest: Quest): boolean {
  return quest.state === 'Accepted' && (quest.objectiveKind === 'Attend' || quest.objectiveKind === 'Steps')
}

/** Why the server did not take the last position (weak signal, demo location off), or null. */
export function useQuestPositionRefusal(): string | null {
  return useQuery<string | null>({ queryKey: refusalKey, queryFn: () => null, enabled: false, initialData: null }).data
}

/**
 * While the game screen is open and a presence or steps quest is under way, sends the position to
 * the server. Only the point and its accuracy go: the server checks them, counts the minutes or the
 * steps itself and keeps no position. Nothing is sent while the tab is hidden.
 */
export function useQuestPositionReporter(location: PlayerLocation): void {
  const quests = useQuests()
  const queryClient = useQueryClient()
  const needed = (quests.data?.quests ?? []).some(countsPositions)
  const latest = useRef<PlayerPosition | null>(location.position)
  const sent = useRef<{ at: number; lat: number; lng: number } | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    latest.current = location.position
  }, [location.position])

  useEffect(() => {
    if (!needed) return

    const tick = async () => {
      const position = latest.current
      if (!position || busy.current || document.visibilityState === 'hidden') return
      const now = Date.now()
      const last = sent.current
      const elapsed = last ? now - last.at : Number.POSITIVE_INFINITY
      const moved = last ? distanceMeters(last, position) : Number.POSITIVE_INFINITY
      if (elapsed < EVERY_MS && !(moved >= MOVED_METERS && elapsed >= MIN_GAP_MS)) return

      busy.current = true
      sent.current = { at: now, lat: position.lat, lng: position.lng }
      try {
        const answer = await withSession('player', (token) =>
          apiPost(
            '/api/quests/position',
            {
              position: { lat: position.lat, lng: position.lng, accuracyMeters: position.accuracyMeters, isDemo: position.isDemo },
            },
            token,
          ),
        )
        queryClient.setQueryData(questsKey, answer)
        queryClient.setQueryData(refusalKey, null)
      } catch (error) {
        // A refused sample is said on the quest; a lost connection is simply tried again on the next tick.
        if (error instanceof ApiRequestError && error.status === 422) {
          queryClient.setQueryData(refusalKey, error.error?.message ?? null)
        }
      } finally {
        busy.current = false
      }
    }

    const timer = window.setInterval(() => void tick(), MIN_GAP_MS)
    void tick()
    return () => window.clearInterval(timer)
  }, [needed, queryClient])
}
