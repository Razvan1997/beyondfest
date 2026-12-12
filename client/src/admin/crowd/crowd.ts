import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'

export type CrowdView = components['schemas']['CrowdView']
export type WaveView = components['schemas']['WaveView']
export type ZoneCrowd = components['schemas']['ZoneCrowdView']
export type WaveInput = { zoneId: string; chests: number; tokens: number; claimsPerChest: number; text: string | null }

export const CROWD_KEY = ['admin', 'crowd'] as const
const WORLD_KEY = ['admin', 'world'] as const

/** How often the organizer's screen asks; the counts also change by time (90 s without a sample), so it asks rather than waits. */
const EVERY_MS = 5_000

/** The live crowd per zone and the waves, while the organizer's tab is visible. */
export function useCrowd() {
  return useQuery({
    queryKey: CROWD_KEY,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/crowd', token)),
    refetchInterval: EVERY_MS,
    refetchIntervalInBackground: false,
  })
}

/** "Trimite publicul aici": the wave is live as soon as it is saved; the map gets its chests at once. */
export function useStartWave() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: WaveInput) =>
      withSession('admin', (token) =>
        apiPost(
          '/api/admin/crowd/waves',
          { zoneId: input.zoneId, chests: input.chests, tokens: input.tokens, claimsPerChest: input.claimsPerChest, text: input.text },
          token,
        ),
      ),
    onSuccess: (next) => {
      queryClient.setQueryData(CROWD_KEY, next)
      void queryClient.invalidateQueries({ queryKey: WORLD_KEY })
    },
  })
}

export function useStopWave() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (waveId: string) => withSession('admin', (token) => apiPost('/api/admin/crowd/waves/stop', { waveId }, token)),
    onSuccess: (next) => {
      queryClient.setQueryData(CROWD_KEY, next)
      void queryClient.invalidateQueries({ queryKey: WORLD_KEY })
    },
  })
}

/** The map's view of the crowd: per zone, how many (null: some, under the threshold) and how warm its tint is (0–1). */
export type ZoneHeat = { active: number | null; demo: number; level: number }

export function heatByZone(crowd: CrowdView | undefined, threshold = 5): Record<string, ZoneHeat> {
  if (!crowd) return {}
  const most = Math.max(threshold, ...crowd.zones.map((zone) => zone.active ?? 0))
  return Object.fromEntries(
    crowd.zones.map((zone) => [
      zone.zoneId,
      { active: zone.active ?? null, demo: zone.demo, level: zone.active === null || zone.active === undefined ? 0.15 : Math.min(1, zone.active / most) },
    ]),
  )
}

/** A moment from the wire, with or without its Z, as the festival's own clock reads it ("20:41"). */
export function festivalClock(utc: string, timeZoneId: string): string {
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? utc : `${utc}Z`)
  return new Date(ms).toLocaleTimeString('ro-RO', { timeZone: timeZoneId, hour: '2-digit', minute: '2-digit' })
}

/** "38 s" or "2 min 05 s". */
export function shortDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes} min ${String(seconds % 60).padStart(2, '0')} s`
}
