import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { apiGet, apiPost } from '@/api/client'
import type { components } from '@/api/schema'
import { questsKey, worldKey } from '@/play/game'
import { distanceMeters } from '@/play/position'
import { withSession } from '@/shared/session'
import { festivalHour, formatTokens, type MapSpawn, type PlayerPosition } from '@/shared/world'

/** Query key of the participant's quests; refreshed when the server sends QuestsChanged and after a claim. */
export { questsKey }

/** A quest as this participant sees it: offered by its character, accepted, or completed. */
export type Quest = components['schemas']['QuestView']
type QuestList = components['schemas']['QuestsResponse']

/** The quests open now and the ones this participant finished. Progress is counted by the server. */
export function useQuests() {
  return useQuery({
    queryKey: questsKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/quests', token)),
  })
}

/**
 * Takes a quest from its character. Only the quest and the position are sent: whether the
 * participant is close enough, and everything the quest later gives, is decided by the server.
 */
export function useAcceptQuest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ questId, position }: { questId: string; position: PlayerPosition }) =>
      withSession('player', (token) =>
        apiPost(
          '/api/quests/accept',
          {
            questId,
            position: { lat: position.lat, lng: position.lng, accuracyMeters: position.accuracyMeters, isDemo: position.isDemo },
          },
          token,
        ),
      ),
    onSuccess: (quest) => {
      // The answer is the quest as it is now: shown at once, then read again with the rest.
      queryClient.setQueryData<QuestList>(questsKey, (current) =>
        current ? { ...current, quests: current.quests.map((entry) => (entry.id === quest.id ? quest : entry)) } : current,
      )
      void queryClient.invalidateQueries({ queryKey: questsKey })
      // The quest's objects are on the map only for those who accepted it.
      void queryClient.invalidateQueries({ queryKey: worldKey })
    },
  })
}

const stateOrder: Record<Quest['state'], number> = { Accepted: 0, Offered: 1, Completed: 2 }

/** The quest a character has for this participant: the one in progress first, then a new one, then a finished one. */
export function questOf(quests: Quest[] | undefined, npcSpawnId: string): Quest | null {
  const theirs = (quests ?? []).filter((quest) => quest.npcSpawnId === npcSpawnId)
  theirs.sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || b.startsUtc.localeCompare(a.startsUtc))
  return theirs[0] ?? null
}

/** "22:00" on the festival's clock, the one the organizer picked the hours on; the phone's own without it. */
function clockText(utc: string, timeZoneId: string | undefined): string {
  const moment = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? utc : `${utc}Z`)
  if (timeZoneId) return festivalHour(moment, timeZoneId)
  return moment.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** The festival's time zone, from the world the game screen has already read. */
export function useFestivalTimeZone(): string | undefined {
  const queryClient = useQueryClient()
  return queryClient.getQueryData<{ festival: { timeZoneId: string } }>(worldKey)?.festival.timeZoneId
}

/** What has to be done, in one sentence: "Adună 2 × Teanc de jetoane în zona Discovery Stage". */
export function objectiveText(quest: Quest, timeZoneId?: string): string {
  const where = quest.zoneName ? ` în zona ${quest.zoneName}` : ''
  switch (quest.objectiveKind) {
    case 'Collect':
      return `Adună ${quest.targetCount} × ${quest.resourceName}${where}`
    case 'Attend': {
      const minutes = quest.targetCount === 1 ? 'un minut' : `${quest.targetCount}${quest.targetCount >= 20 ? ' de' : ''} minute`
      return `Fii la ${quest.zoneName} între ${clockText(quest.startsUtc, timeZoneId)} și ${clockText(quest.endsUtc, timeZoneId)}, cel puțin ${minutes} fără să ieși din zonă`
    }
    case 'Steps':
      return `Fă ~${quest.targetCount} de pași prin festival până la ${clockText(quest.endsUtc, timeZoneId)}`
    case 'DuelStreak': {
      const different = quest.differentOpponents ? ', cu adversari diferiți' : ''
      const only = quest.onlyAgainst.length > 0 ? `, doar cu ${quest.onlyAgainst.join(', ')}` : ''
      return `Câștigă ${quest.targetCount} dueluri la rând${different}${only}, până la ${clockText(quest.endsUtc, timeZoneId)}`
    }
    default:
      return `Fii prezent${where}`
  }
}

/** "încă 1 h 20 min", "încă 12 min", "mai puțin de un minut"; null once the time is up. */
export function timeLeftText(endsUtc: string, nowMs: number): string | null {
  const left = Date.parse(endsUtc) - nowMs
  if (!Number.isFinite(left) || left <= 0) return null
  const minutes = Math.floor(left / 60_000)
  if (minutes < 1) return 'mai puțin de un minut'
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return `încă ${minutes} min`
  const rest = minutes % 60
  return rest === 0 ? `încă ${hours} h` : `încă ${hours} h ${rest} min`
}

/** What the quest gives besides its objects, in words: "25 de jetoane + Voucher cafea". */
export function rewardText(quest: Quest): string {
  const tokens = formatTokens(quest.rewardTokens)
  return quest.rewardPrize ? `${tokens} + ${quest.rewardPrize.name}` : tokens
}

/**
 * The quest's next object to go for: the nearest one not taken yet, or simply the first when the
 * position is not known. Right after accepting, the map may not have the objects yet; the first
 * id is still returned, and the camera starts guiding to it once the map has it.
 */
export function nextTargetId(quest: Quest, spawns: MapSpawn[], position: PlayerPosition | null): string | null {
  if (quest.state !== 'Accepted') return null
  const byId = new Map(spawns.map((spawn) => [spawn.id, spawn]))
  const open = quest.targetSpawnIds.filter((id) => !byId.get(id)?.claimed)
  if (open.length === 0) return null
  if (!position) return open[0]
  const far = Number.POSITIVE_INFINITY
  const distance = (id: string) => {
    const spawn = byId.get(id)
    return spawn ? distanceMeters(position, spawn.position) : far
  }
  return [...open].sort((a, b) => distance(a) - distance(b))[0]
}

/** What the round quest button says on its small pill: progress for a running quest, a dot for a new one. */
export function questBadge(quests: Quest[] | undefined): { pill: string | null; offered: boolean } {
  const running = (quests ?? []).find((quest) => quest.state === 'Accepted')
  if (running) return { pill: `${running.collected}/${running.targetCount}`, offered: false }
  return { pill: null, offered: (quests ?? []).some((quest) => quest.state === 'Offered') }
}

/**
 * The server's clock, as far as the client can tell: the time the quests were read at, carried
 * forward by this device's clock. It ticks twice a minute, enough for "încă 12 min".
 */
export function useServerNow(): number {
  const quests = useQuests()
  const serverUtc = quests.data?.serverUtc
  const readAt = quests.dataUpdatedAt
  const offset = serverUtc ? Date.parse(serverUtc) - readAt : 0
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(tick)
  }, [])
  // A fresh answer moves the clock at once, without waiting for the next tick.
  return Math.max(now, readAt) + offset
}

/**
 * True when the claim that just came back is the one that finished the quest: the server stamps
 * both with the same moment. A later claim of an extra object carries a finished quest too, and
 * must not celebrate again.
 */
export function completedByClaim(quest: Quest, claimedUtc: string): boolean {
  if (quest.state !== 'Completed' || !quest.completedUtc) return false
  const utc = (value: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`)
  return Math.abs(utc(quest.completedUtc) - utc(claimedUtc)) < 1500
}

/**
 * Where to guide after a claim: the next object of the mission that is running (the one this claim
 * belonged to, if it is still running, else any other), or null for "the nearest thing". The object
 * just claimed is left out even if the map has not caught up yet.
 */
export function nextMissionTarget(
  quests: Quest[] | undefined,
  justClaimed: Quest | null,
  spawns: MapSpawn[],
  position: PlayerPosition | null,
  claimedSpawnId: string,
): string | null {
  const running =
    justClaimed?.state === 'Accepted'
      ? justClaimed
      : (quests ?? []).find((quest) => quest.state === 'Accepted' && quest.id !== justClaimed?.id)
  if (!running) return null
  const marked = spawns.map((spawn) => (spawn.id === claimedSpawnId ? { ...spawn, claimed: true } : spawn))
  return nextTargetId({ ...running, targetSpawnIds: running.targetSpawnIds.filter((id) => id !== claimedSpawnId) }, marked, position)
}
