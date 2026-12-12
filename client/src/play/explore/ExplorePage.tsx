import { useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { apiGet, describeError } from '@/api/client'
import { useGameHub } from '@/api/hub'
import JoinPage from '@/play/JoinPage'
import { inventoryKey, leaderboardKey, questsKey, worldKey } from '@/play/game'
import MiniMap from '@/play/map/MiniMap'
import { toMapSpawns } from '@/play/map/spawns'
import { PocketSheet, type PocketTab } from '@/play/Pockets'
import { usePlayerLocation } from '@/play/position'
import { useSession, withSession } from '@/shared/session'
import { PrimaryButton } from '@/shared/ui'
import ExploreScreen from './ExploreScreen'
import { useQuestPositionReporter } from '@/play/quests/questPosition'
import { noteAnnouncements, useCrowdReporter } from '@/play/crowd'
import NewsBanner from '@/play/NewsBanner'

const MapScreen = lazy(() => import('@/play/map/MapScreen'))

/**
 * The camera screen on its own address (/play/explore), wired to the live world the same way the
 * participant's home is. It exists so the screen can be opened and checked by itself; the
 * participant's home decides where the screen finally lives.
 */
export default function ExplorePage() {
  const session = useSession('player')
  return session ? <Explore /> : <JoinPage />
}

function Explore() {
  const queryClient = useQueryClient()
  const me = useQuery({ queryKey: ['me'], queryFn: () => withSession('player', (token) => apiGet('/api/me', token)) })
  const world = useQuery({
    queryKey: worldKey,
    queryFn: () => withSession('player', (token) => apiGet('/api/world', token)),
  })
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: worldKey }), [queryClient])
  // Quests too: "the places are gone" must show live in the character's panel.
  const refreshQuests = useCallback(() => void queryClient.invalidateQueries({ queryKey: questsKey }), [queryClient])
  const refreshPlayers = useCallback(() => {
    // Tokens can also arrive without a request of the participant's own (a quest, a duel).
    void queryClient.invalidateQueries({ queryKey: inventoryKey })
    void queryClient.invalidateQueries({ queryKey: leaderboardKey })
    void queryClient.invalidateQueries({ queryKey: ['player-inventory'] })
  }, [queryClient])
  const live = useGameHub('player', { worldChanged: refresh, questsChanged: refreshQuests, leaderboardChanged: refreshPlayers })
  const location = usePlayerLocation(world.data?.festival)
  // Presence and steps quests move only with the positions the server receives while this screen is open.
  useQuestPositionReporter(location)
  useCrowdReporter(location)
  useEffect(() => noteAnnouncements(world.data?.announcements), [world.data])

  const [targetId, setTargetId] = useState<string | null>(null)
  const [pocket, setPocket] = useState<PocketTab | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [inAr, setInAr] = useState(false)
  const spawns = useMemo(() => toMapSpawns(world.data), [world.data])

  if (!world.data) {
    return (
      <main className="flex h-dvh items-center justify-center bg-[#0c0d11] p-6 text-center text-sm font-semibold text-muted-foreground">
        {world.isError ? <span className="text-destructive">{describeError(world.error)}</span> : 'Se încarcă festivalul…'}
      </main>
    )
  }

  if (mapOpen) {
    return (
      <Suspense fallback={<main className="flex h-dvh items-center justify-center text-sm text-muted-foreground">Se încarcă harta…</main>}>
        <NewsBanner />
        <MapScreen
          actions={
            <PrimaryButton onClick={() => setMapOpen(false)} type="button">
              Arată-mi drumul în cameră
            </PrimaryButton>
          }
          me={location.position}
          onClose={() => setMapOpen(false)}
          onSelect={setTargetId}
          selectedId={targetId}
          world={world.data}
        />
      </Suspense>
    )
  }

  return (
    <>
      <NewsBanner />
      <ExploreScreen
        festival={world.data.festival}
        // On this address the AR floor mode is offered, so it can be tried on the demo phone.
        floorMode
        live={live}
        location={location}
        me={me.data}
        // During an AR session the street map (a second 3D surface) gives way to the plain diagram.
        miniMap={
          <MiniMap
            className="size-full rounded-none border-0 shadow-none"
            me={location.position}
            mode={inAr ? 'plan' : 'map'}
            world={world.data}
          />
        }
        onFloorModeChange={setInAr}
        onOpenInventory={() => setPocket('inventory')}
        onOpenLeaderboard={() => setPocket('leaderboard')}
        onOpenMap={() => setMapOpen(true)}
        onTargetChange={setTargetId}
        spawns={spawns}
        targetId={targetId}
        zones={world.data.zones}
      />
      {pocket && <PocketSheet myPlayerId={me.data?.id} onClose={() => setPocket(null)} onTab={setPocket} tab={pocket} />}
    </>
  )
}
