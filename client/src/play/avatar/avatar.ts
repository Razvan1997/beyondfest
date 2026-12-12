import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { leaderboardKey } from '@/play/game'
import { withSession } from '@/shared/session'

export type AvatarLook = components['schemas']['AvatarLook']
export type AvatarOptions = components['schemas']['AvatarOptions']

export const avatarOptionsKey = ['avatar-options'] as const

/** The same key the participant's home screen reads the profile with. */
const meKey = ['me'] as const

/** Everything an avatar can be made of. The lists are the server's and do not change during a visit. */
export function useAvatarOptions() {
  return useQuery({
    queryKey: avatarOptionsKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/avatar/options', token)),
    staleTime: Infinity,
  })
}

/** Saves the participant's avatar. The server accepts only its own choices and answers with the profile. */
export function useSaveAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (look: AvatarLook) => withSession('player', (token) => apiPost('/api/avatar', look, token)),
    onSuccess: (profile) => {
      queryClient.setQueryData(meKey, profile)
      // Avatars are shown in the leaderboard.
      void queryClient.invalidateQueries({ queryKey: leaderboardKey })
    },
  })
}

function pick<T>(list: readonly T[], fallback: T): T {
  return list.length > 0 ? list[Math.floor(Math.random() * list.length)] : fallback
}

/** A look drawn at random from the server's lists. */
export function randomLook(options: AvatarOptions): AvatarLook {
  const base = options.default
  return {
    skinColor: pick(options.skinColors, base.skinColor),
    hair: pick(options.hair, { key: base.hair, name: '' }).key,
    hairColor: pick(options.hairColors, base.hairColor),
    outfit: pick(options.outfits, { key: base.outfit, name: '' }).key,
    outfitColor: pick(options.outfitColors, base.outfitColor),
    accessory: pick(options.accessories, { key: base.accessory, name: '' }).key,
  }
}

export function sameLook(a: AvatarLook, b: AvatarLook): boolean {
  return (
    a.skinColor === b.skinColor &&
    a.hair === b.hair &&
    a.hairColor === b.hairColor &&
    a.outfit === b.outfit &&
    a.outfitColor === b.outfitColor &&
    a.accessory === b.accessory
  )
}
