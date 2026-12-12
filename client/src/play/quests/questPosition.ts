import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { apiPost, ApiRequestError } from '@/api/client'
import { distanceMeters, type PlayerLocation } from '@/play/position'
import { withSession } from '@/shared/session'
import type { PlayerPosition } from '@/shared/world'
import { inventoryKey, leaderboardKey } from '@/play/game'
import { questsKey, useQuests, useServerNow, type Quest } from './quests'

/**
 * A sample every 10 s, or sooner once the participant has moved 10 m, never two within 3 s. The
 * server forgets a stay after 90 s without a sample and counts no step across a gap over 30 s.
 */
const EVERY_MS = 10_000
const MOVED_METERS = 10
const MIN_GAP_MS = 3_000
const TICK_MS = 1_000
const refusalKey = ['quests', 'position-refusal'] as const

/** A quest whose progress the server counts from the positions the phone sends, while a reward is still possible. */
export function countsPositions(quest: Quest): boolean {
  return quest.state === 'Accepted' && quest.placesLeft > 0 && (quest.objectiveKind === 'Attend' || quest.objectiveKind === 'Steps')
}

/** Milliseconds of a UTC moment from the wire, with or without its Z. */
function utcMs(utc: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? utc : `${utc}Z`)
}

/**
 * Keeps the screen on while `on`, in browsers that have a screen wake lock: a
 * locked phone sends no position, and a stay ends after 90 s without one. Released when it turns
 * off or the screen is left; asked for again when the page comes back.
 */
function useScreenAwake(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let stopped = false
    let lock: WakeLockSentinel | null = null
    const hold = () => {
      if (stopped || document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((next) => {
          if (stopped) void next.release().catch(() => undefined)
          else lock = next
        })
        .catch(() => undefined)
    }

    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release().catch(() => undefined)
    }
  }, [on])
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
  const now = useServerNow()
  // A stay is counted only from a phone that keeps reporting, so its screen stays on meanwhile.
  const staying = (quests.data?.quests ?? []).some(
    (quest) => countsPositions(quest) && quest.objectiveKind === 'Attend' && utcMs(quest.startsUtc) <= now && now <= utcMs(quest.endsUtc),
  )
  useScreenAwake(staying)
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
        const before = queryClient.getQueryData<{ quests: Quest[] }>(questsKey)?.quests ?? []
        const finished = answer.quests.some(
          (quest) => quest.state === 'Completed' && before.find((old) => old.id === quest.id)?.state !== 'Completed',
        )
        queryClient.setQueryData(questsKey, answer)
        queryClient.setQueryData(refusalKey, null)
        if (finished) {
          // The reward is in: the pockets and the leaderboard change with it.
          void queryClient.invalidateQueries({ queryKey: inventoryKey })
          void queryClient.invalidateQueries({ queryKey: leaderboardKey })
        }
      } catch (error) {
        // A refused sample is said on the quest; a lost connection is simply tried again on the next tick.
        if (error instanceof ApiRequestError && error.status === 422) {
          queryClient.setQueryData(refusalKey, error.error?.message ?? null)
        }
      } finally {
        busy.current = false
      }
    }

    const timer = window.setInterval(() => void tick(), TICK_MS)
    void tick()
    return () => window.clearInterval(timer)
  }, [needed, queryClient])
}
