import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { inventoryKey, leaderboardKey } from '@/play/game'
import { withSession } from '@/shared/session'
import { formatTokens } from '@/shared/world'

export type Duel = components['schemas']['DuelView']
export type DuelSide = components['schemas']['DuelSideView']
export type DuelStake = components['schemas']['DuelStakeView']
export type DuelStakeObject = components['schemas']['DuelStakeObjectView']
export type DuelQuestion = components['schemas']['DuelQuestionView']
export type DuelReview = components['schemas']['DuelReviewView']
export type DuelOptions = components['schemas']['DuelOptionsResponse']
export type ChallengeBody = components['schemas']['ChallengeRequest']

/** Query key of the participant's duels; refreshed when the server sends DuelsChanged. */
export const duelsKey = ['duels'] as const

/** The address of the duel page. */
export const duelPath = '/play/duel'

export const optionLetters = ['A', 'B', 'C', 'D'] as const

/**
 * What this browser tab already showed, so the game screen does not send the participant to the
 * duel page twice for the same duel, nor announce twice how one ended. Only ids are kept.
 */
function remembered(key: string) {
  return {
    has: (duelId: string): boolean => {
      try {
        return window.sessionStorage.getItem(key) === duelId
      } catch {
        return false
      }
    },
    set: (duelId: string): void => {
      try {
        window.sessionStorage.setItem(key, duelId)
      } catch {
        // No storage (private mode): the notice may show again, nothing breaks.
      }
    },
  }
}

/** The duel being played whose page was already opened. */
export const openedDuel = remembered('bf.duel.opened')
/** The duel whose ending was already shown. */
export const seenDuel = remembered('bf.duel.seen')

/** Pending or being played: the duel that keeps the participant busy. */
export function isOpen(duel: Duel | null | undefined): duel is Duel {
  return duel?.status === 'Pending' || duel?.status === 'Active'
}

export function stakeIsEmpty(stake: DuelStake): boolean {
  return stake.tokens === 0 && stake.objects.length === 0
}

/** "10 jetoane + Șapcă de festival", or "nimic". */
export function describeStake(stake: DuelStake): string {
  const parts = [...(stake.tokens > 0 ? [formatTokens(stake.tokens)] : []), ...stake.objects.map((object) => object.name)]
  return parts.length > 0 ? parts.join(' + ') : 'nimic'
}

/**
 * The duel the participant is in, or the one that just ended. The server's notices refresh it;
 * the slow poll is only the reserve for a notice that got lost, and what makes an unanswered
 * challenge or a question that ran out show up when nobody else is looking.
 */
export function useCurrentDuel() {
  return useQuery({
    queryKey: duelsKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/duels/current', token)),
    refetchInterval: (query) => {
      const status = query.state.data?.duel?.status
      return status === 'Active' ? 4000 : status === 'Pending' ? 6000 : false
    },
  })
}

/** What each of the two could put at stake right now, and whether a challenge can be sent at all. */
export function useDuelOptions(opponentId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['duel-options', opponentId],
    queryFn: () => withSession('player', (token) => apiPost('/api/duels/options', { opponentId }, token)),
    enabled,
    staleTime: 0,
  })
}

/** Stakes got locked or released, or changed owner: everything that shows them is read again. */
function refreshPockets(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: inventoryKey })
  void queryClient.invalidateQueries({ queryKey: leaderboardKey })
  void queryClient.invalidateQueries({ queryKey: ['player-inventory'] })
  void queryClient.invalidateQueries({ queryKey: ['duel-options'] })
}

function useDuelMutation<Input>(send: (input: Input, token: string) => Promise<Duel>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Input) => withSession('player', (token) => send(input, token)),
    onSuccess: (duel) => {
      queryClient.setQueryData(duelsKey, { duel })
      refreshPockets(queryClient)
    },
    // Refused: somebody else moved first (accepted, withdrew, it expired). Show what is true now.
    onError: () => void queryClient.invalidateQueries({ queryKey: duelsKey }),
  })
}

export const useChallenge = () => useDuelMutation((body: ChallengeBody, token) => apiPost('/api/duels/challenge', body, token))
export const useAccept = () => useDuelMutation((duelId: string, token) => apiPost('/api/duels/accept', { duelId }, token))
export const useDecline = () => useDuelMutation((duelId: string, token) => apiPost('/api/duels/decline', { duelId }, token))
export const useCancel = () => useDuelMutation((duelId: string, token) => apiPost('/api/duels/cancel', { duelId }, token))
export const useForfeit = () => useDuelMutation((duelId: string, token) => apiPost('/api/duels/forfeit', { duelId }, token))

/**
 * Sends the participant's answer. Only the option is sent; whether it was right, and what it means
 * for the duel, is the server's answer.
 */
export function useAnswer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (answer: { duelId: string; questionIndex: number; optionIndex: number }) => {
      // A refresh that left before the answer must not put the answered question back on screen.
      await queryClient.cancelQueries({ queryKey: duelsKey })
      return withSession('player', (token) => apiPost('/api/duels/answer', answer, token))
    },
    onSuccess: (result) => {
      queryClient.setQueryData(duelsKey, { duel: result.duel })
      if (result.duel.status === 'Finished') refreshPockets(queryClient)
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: duelsKey }),
  })
}

export { refreshPockets }
