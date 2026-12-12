import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { apiGet, apiPost } from '@/api/client'
import { useGameHub } from '@/api/hub'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'

export type AdminExchange = components['schemas']['AdminExchangeResponse']
export type AdminOffer = components['schemas']['AdminOfferView']
export type StandExchange = components['schemas']['StandExchangeView']
export type SaveOffer = components['schemas']['SaveOfferRequest']

export const adminExchangeKey = ['admin-exchange'] as const

/** How often the overview is read again while the hub is connected: only a safety net. */
const SLOW_POLL_MS = 30_000
/** The same, while the hub is not connected and nothing announces a change. */
const FAST_POLL_MS = 5000

/**
 * The ladder, the numbers and the latest handovers. The server announces every exchange that is
 * created, given up or decided (`ExchangeChanged` on the hub), and the overview is read again then;
 * the slow poll only covers a notice that got lost.
 */
export function useAdminExchange() {
  const queryClient = useQueryClient()
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: adminExchangeKey }), [queryClient])
  const live = useGameHub('admin', { exchangeChanged: refresh })
  return useQuery({
    queryKey: adminExchangeKey,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/exchange', token)),
    refetchInterval: live === 'live' ? SLOW_POLL_MS : FAST_POLL_MS,
  })
}

/** The exchange behind a code, read again quietly: for a card that is already on the screen. */
export function readExchange(code: string) {
  return withSession('admin', (token) => apiPost('/api/admin/exchange/lookup', { code }, token))
}

/** Writes an offer: a new one, or an existing one when it carries its id. The server checks every field. */
export function useSaveOffer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (offer: SaveOffer) => withSession('admin', (token) => apiPost('/api/admin/exchange/offers', offer, token)),
    onSuccess: (overview) => queryClient.setQueryData(adminExchangeKey, overview),
  })
}

export function useRemoveOffer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (offerId: string) => withSession('admin', (token) => apiPost('/api/admin/exchange/offers/remove', { offerId }, token)),
    onSuccess: (overview) => queryClient.setQueryData(adminExchangeKey, overview),
  })
}

/** Finds an exchange by the code scanned or typed at the stand. */
export function useLookup() {
  return useMutation({
    mutationFn: (code: string) => withSession('admin', (token) => apiPost('/api/admin/exchange/lookup', { code }, token)),
  })
}

/** Hands the prizes over, or refuses the exchange. Either happens once: the server answers a second try with a refusal. */
export function useDecide() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ exchangeId, decision }: { exchangeId: string; decision: 'confirm' | 'reject' }) =>
      withSession('admin', (token) =>
        apiPost(decision === 'confirm' ? '/api/admin/exchange/confirm' : '/api/admin/exchange/reject', { exchangeId }, token),
      ),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: adminExchangeKey }),
  })
}

/** The letters and digits a code is made of: no 0/O and no 1/I, so it can be read aloud and typed. */
const CODE_LETTERS = /[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g
export const CODE_LENGTH = 6

/** What was scanned or typed, as a code: upper-case, without spaces or dashes. Null when it cannot be one. */
export function asCode(text: string): string | null {
  const upper = text.toUpperCase().replace(/[\s-]/g, '')
  return upper.length === CODE_LENGTH && upper.replace(CODE_LETTERS, '').length === CODE_LENGTH ? upper : null
}

/** Why the camera cannot be used, in words for the person at the stand. Null when it can be tried. */
export function cameraProblem(): string | null {
  if (!window.isSecureContext) return 'Camera merge doar pe o adresă sigură (HTTPS) sau pe localhost. Scrie codul de mână.'
  if (!navigator.mediaDevices?.getUserMedia) return 'Browserul acesta nu dă acces la cameră. Scrie codul de mână.'
  return null
}
