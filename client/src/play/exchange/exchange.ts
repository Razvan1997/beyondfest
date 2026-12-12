import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'

export type ExchangeState = components['schemas']['ExchangeResponse']
export type ExchangeOffer = components['schemas']['ExchangeOfferView']
export type Exchange = components['schemas']['ExchangeView']
export type ExchangeLine = components['schemas']['ExchangeLineView']
export type ExchangeStatus = components['schemas']['ExchangeStatus']

/** Query key of the participant's exchange for prizes; refreshed when the server sends ExchangeChanged. */
export const exchangeKey = ['exchange'] as const

/**
 * The prize ladder, the participant's free tokens and objects, and the exchange that waits at the
 * stand. The hub announces the stand's decision; reading again now and then covers a lost connection.
 */
export function useExchange() {
  return useQuery({
    queryKey: exchangeKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/exchange', token)),
    refetchInterval: (query) => (query.state.data?.pending ? 4000 : 20000),
  })
}

/**
 * Makes the exchange. Only what and how many are sent: the cost and the total are the server's,
 * and so is the answer to "do I have enough tokens".
 */
export function useCreateExchange() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (pick: { offers: { offerId: string; quantity: number }[]; prizeGrantIds: string[] }) =>
      withSession('player', (token) => apiPost('/api/exchange', pick, token)),
    onSuccess: (state) => queryClient.setQueryData(exchangeKey, state),
    // Refused: the stock or the tokens changed since the screen was read, so it is read again.
    onError: () => void queryClient.invalidateQueries({ queryKey: exchangeKey }),
  })
}

/** Gives the waiting exchange up: the tokens, the pieces and the objects are free again. */
export function useCancelExchange() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (exchangeId: string) => withSession('player', (token) => apiPost('/api/exchange/cancel', { exchangeId }, token)),
    onSuccess: (state) => queryClient.setQueryData(exchangeKey, state),
    onError: () => void queryClient.invalidateQueries({ queryKey: exchangeKey }),
  })
}

/** "K7M 2QX": the code in two groups, as it is read aloud at the stand. */
export function formatCode(code: string): string {
  const half = Math.ceil(code.length / 2)
  return `${code.slice(0, half)} ${code.slice(half)}`
}

/** "1 premiu", "3 premii", "20 de premii". */
export function formatPieces(count: number): string {
  if (count === 1) return '1 premiu'
  const last = count % 100
  return count === 0 || (last >= 1 && last <= 19) ? `${count} premii` : `${count} de premii`
}

/** The hour and minute of a server time, on the phone's clock. */
export function formatHour(utc: string): string {
  return new Date(utc).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
}
