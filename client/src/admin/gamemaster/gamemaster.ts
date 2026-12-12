import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'

export type GameMaster = components['schemas']['AdminQuestsResponse']
export type QuestScenario = components['schemas']['QuestScenario']
export type QuestDraft = components['schemas']['QuestDraftView']
export type PublishedQuest = components['schemas']['AdminQuestView']
export type DraftProblemCode = components['schemas']['DraftProblemCode']
export type QuestRules = components['schemas']['QuestRules']

export const gameMasterKey = ['admin', 'quests'] as const
/** The organizer's world snapshot: the same key the map editor reads, so the two share one copy. */
export const adminWorldKey = ['admin', 'world'] as const

/** Scenarios, drafts, published quests with their counters, and the validator's limits. */
export function useGameMaster() {
  return useQuery({
    queryKey: gameMasterKey,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/quests', token)),
  })
}

/** The festival, its zones and what is placed: used to draw where a draft would put its objects. */
export function useAdminWorld() {
  return useQuery({
    queryKey: adminWorldKey,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/world', token)),
  })
}

/**
 * Asks the Game Master for a draft. Only the request is sent: the server answers with a prepared
 * scenario's draft, already checked by the validator, or says honestly that it has none for this text.
 */
export function useGenerateDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { scenarioId: string | null; intent: string }) =>
      withSession('admin', (token) => apiPost('/api/admin/quest-drafts', input, token)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: gameMasterKey }),
  })
}

export type MissionInput = components['schemas']['WriteDraftRequest']

/**
 * Sends a mission the organizer wrote in the form. The server saves it as a draft and answers with
 * the validator's verdict; like a scenario's draft, it is published only by the approval.
 */
export function useWriteDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: MissionInput) => withSession('admin', (token) => apiPost('/api/admin/quest-drafts/manual', input, token)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: gameMasterKey }),
  })
}

/** The organizer's decision on a draft. Approving is what publishes the quest; the server validates again first. */
export function useDecideDraft(decision: 'approve' | 'reject') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (draftId: string) =>
      withSession('admin', (token) =>
        decision === 'approve'
          ? apiPost('/api/admin/quest-drafts/approve', { draftId }, token)
          : apiPost('/api/admin/quest-drafts/reject', { draftId }, token),
      ),
    onSuccess: (snapshot) => {
      queryClient.setQueryData(gameMasterKey, snapshot)
      // An approved quest puts its objects on the map.
      void queryClient.invalidateQueries({ queryKey: adminWorldKey })
    },
    // Somebody else may have decided it meanwhile: show what is true now.
    onError: () => void queryClient.invalidateQueries({ queryKey: gameMasterKey }),
  })
}
