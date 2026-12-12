import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'

export type AdminPlayers = components['schemas']['AdminPlayersResponse']
export type AdminPlayer = components['schemas']['AdminPlayerRow']
export type FestivalTotals = components['schemas']['FestivalTotals']
export type PlayerInventory = components['schemas']['PlayerInventoryResponse']
export type OwnedPrize = components['schemas']['OwnedPrizeView']
export type LedgerEntry = components['schemas']['OwnedItemView']

export const adminPlayersKey = ['admin', 'players'] as const

/** A slow poll under the live notices: somebody joining sends no notice, and a missed one heals by itself. */
const SAFETY_POLL_MS = 20_000

/** The festival's totals and every participant, richest first. Read-only. */
export function useAdminPlayers() {
  return useQuery({
    queryKey: adminPlayersKey,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/players', token)),
    refetchInterval: SAFETY_POLL_MS,
  })
}

/**
 * The festival's time zone, for the hours shown here. It reads the organizer's world under the key
 * the map editor uses, so the copy already loaded by the map is shared and nothing is asked twice.
 */
export function useFestivalTimeZone(): string | undefined {
  return useQuery({
    queryKey: ['admin', 'world'] as const,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/world', token)),
    staleTime: 60_000,
  }).data?.festival.timeZoneId
}

/** What one participant owns: the token ledger and the prizes. Read only while somebody is selected. */
export function usePlayerInventory(playerId: string | null) {
  return useQuery({
    queryKey: [...adminPlayersKey, 'inventory', playerId] as const,
    queryFn: () => withSession('admin', (token) => apiPost('/api/admin/players/inventory', { playerId: playerId ?? '' }, token)),
    enabled: playerId !== null,
  })
}

/** Lower case and without diacritics, so "stefan" finds "Ștefan". */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/** "1 cufăr", "2 cufere", "20 de cufere": Romanian counts, with "de" from 20 up. */
export function count(value: number, one: string, many: string): string {
  if (value === 1) return `1 ${one}`
  const last = value % 100
  return value === 0 || (last >= 1 && last <= 19) ? `${value} ${many}` : `${value} de ${many}`
}

/** What a row of the list says under the name: only the counters that are not zero. */
export function summary(player: AdminPlayer): string {
  const parts = [
    player.chestsOpened > 0 && count(player.chestsOpened, 'cufăr', 'cufere'),
    player.prizes > 0 && count(player.prizes, 'premiu', 'premii'),
    player.questsCompleted > 0 && count(player.questsCompleted, 'misiune', 'misiuni'),
    player.duelsWon > 0 && count(player.duelsWon, 'duel câștigat', 'dueluri câștigate'),
  ].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? parts.join(' · ') : 'încă nimic'
}

const WIDE = '(min-width: 1024px)'

/** True on a screen wide enough for the inventory to sit beside the list instead of over it. */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  )
}
