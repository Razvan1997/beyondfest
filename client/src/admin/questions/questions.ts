import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { withSession } from '@/shared/session'

export type Question = components['schemas']['AdminQuestionView']
export type QuestionDraft = components['schemas']['SaveQuestionRequest']

export const questionsKey = ['admin-questions'] as const

export const optionLetters = ['A', 'B', 'C', 'D'] as const

/** The limits the server checks, repeated here only to guide typing; the server's answer decides. */
export const limits = { text: 300, option: 120 } as const

/** The organizer's duel questions, newest first, with the right option of each. */
export function useQuestions() {
  return useQuery({
    queryKey: questionsKey,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/questions', token)),
  })
}

function useQuestionMutation<Input>(send: (input: Input, token: string) => Promise<Question>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Input) => withSession('admin', (token) => send(input, token)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: questionsKey }),
  })
}

export const useCreateQuestion = () => useQuestionMutation((draft: QuestionDraft, token) => apiPost('/api/admin/questions', draft, token))

export const useUpdateQuestion = () =>
  useQuestionMutation((input: QuestionDraft & { questionId: string }, token) => apiPost('/api/admin/questions/update', input, token))

export const useSetQuestionActive = () =>
  useQuestionMutation((input: { questionId: string; isActive: boolean }, token) => apiPost('/api/admin/questions/active', input, token))

export const useRemoveQuestion = () =>
  useQuestionMutation((questionId: string, token) => apiPost('/api/admin/questions/remove', { questionId }, token))
