import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiGet, describeError } from '@/api/client'
import { useGameHub } from '@/api/hub'
import { type AvatarLook } from '@/play/avatar/avatar'
import AvatarEditor from '@/play/avatar/AvatarEditor'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { duelsKey } from '@/play/duel/duel'
import DuelLayer from '@/play/duel/DuelLayer'
import { exchangeKey } from '@/play/exchange/exchange'
import ExchangeScreen from '@/play/exchange/ExchangeScreen'
import { GiftIcon, RoundButton } from '@/play/explore/Hud'
import ExploreScreen from '@/play/explore/ExploreScreen'
import { candidates } from '@/play/explore/geo'
import { inventoryKey, leaderboardKey, worldKey } from '@/play/game'
import JoinPage from '@/play/JoinPage'
import MapScreen from '@/play/map/MapScreen'
import MiniMap from '@/play/map/MiniMap'
import { toMapSpawns } from '@/play/map/spawns'
import { PocketSheet, WealthChip, type PocketTab } from '@/play/Pockets'
import { usePlayerLocation } from '@/play/position'
import { questsKey } from '@/play/quests/quests'
import { QuestButton, QuestSheet } from '@/play/quests/QuestSheet'
import { clearSession, useSession, withSession } from '@/shared/session'
import { PrimaryButton, Wordmark } from '@/shared/ui'
import { useQuestPositionReporter } from '@/play/quests/questPosition'
import { noteAnnouncements, useCrowdReporter } from '@/play/crowd'
import NewsBanner from '@/play/NewsBanner'

/** Participant entry: the join screen until there is a session, then the festival. */
export default function PlayHome() {
  const session = useSession('player')
  return session ? <Festival /> : <JoinPage />
}

/**
 * What the participant sees after joining. The camera view is the main screen; the map opens from
 * its corner. This component owns the data, the position and what is selected; the screens only
 * draw them. Everything that counts (what a chest gives, who is close enough, how many tokens
 * somebody has) comes from the server.
 */
/**
 * The demo's safety switch: "?fara-ar" in the address turns the AR distance rule off for this tab
 * (the GPS radius decides, as on a phone without AR) and "?cu-ar" turns it back on. Remembered for
 * the tab, because the app drops the address's query once it has joined.
 */
function arSwitchedOff(): boolean {
  const query = new URLSearchParams(window.location.search)
  if (query.has('fara-ar')) sessionStorage.setItem('bf-fara-ar', '1')
  if (query.has('cu-ar')) sessionStorage.removeItem('bf-fara-ar')
  return sessionStorage.getItem('bf-fara-ar') === '1'
}

function Festival() {
  const queryClient = useQueryClient()
  const me = useQuery({ queryKey: ['me'], queryFn: () => withSession('player', (token) => apiGet('/api/me', token)) })
  const world = useQuery({ queryKey: worldKey, queryFn: () => withSession('player', (token) => apiGet('/api/world', token)) })

  const refreshWorld = useCallback(() => void queryClient.invalidateQueries({ queryKey: worldKey }), [queryClient])
  const refreshPlayers = useCallback(() => {
    // Tokens can also arrive without a request of the participant's own (a quest, a duel).
    void queryClient.invalidateQueries({ queryKey: inventoryKey })
    void queryClient.invalidateQueries({ queryKey: leaderboardKey })
    void queryClient.invalidateQueries({ queryKey: ['player-inventory'] })
  }, [queryClient])
  const refreshQuests = useCallback(() => void queryClient.invalidateQueries({ queryKey: questsKey }), [queryClient])
  // A duel that ends without a winner, or an exchange decided at the stand, unlocks or hands over
  // what the participant holds while their own screen for it may be closed: the pockets reload too.
  const refreshDuels = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: duelsKey })
    void queryClient.invalidateQueries({ queryKey: ['duel-options'] })
    refreshPlayers()
  }, [queryClient, refreshPlayers])
  const refreshExchange = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: exchangeKey })
    refreshPlayers()
  }, [queryClient, refreshPlayers])
  const live = useGameHub('player', {
    worldChanged: refreshWorld,
    leaderboardChanged: refreshPlayers,
    questsChanged: refreshQuests,
    duelsChanged: refreshDuels,
    exchangeChanged: refreshExchange,
  })

  const location = usePlayerLocation(world.data?.festival)
  // Presence and steps quests move only with the positions the server receives while this screen is open.
  useQuestPositionReporter(location)
  // The organizer's live crowd view: only the zone this phone is in reaches the server.
  useCrowdReporter(location)
  // A new announcement (a wave of chests, a set about to start) is said across the screen, with a buzz.
  useEffect(() => noteAnnouncements(world.data?.announcements), [world.data])
  const spawns = useMemo(() => toMapSpawns(world.data), [world.data])

  const [view, setView] = useState<'camera' | 'map'>('camera')
  // One selection for both screens: what is picked on the map is what the camera guides to.
  const [targetId, setTargetId] = useState<string | null>(null)
  const [pocket, setPocket] = useState<PocketTab | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [exchangeOpen, setExchangeOpen] = useState(false)
  const [questsOpen, setQuestsOpen] = useState(false)
  const [inAr, setInAr] = useState(false)
  // The avatar editor: opened from the profile, and once by itself for a participant without an avatar.
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [avatarPutOff, setAvatarPutOff] = useState(false)

  if (!world.data) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
        <Wordmark className="text-3xl" />
        {world.isError ? (
          <>
            <p className="text-sm text-destructive" role="alert">
              {describeError(world.error)}
            </p>
            <PrimaryButton onClick={() => void world.refetch()} type="button">
              Încearcă din nou
            </PrimaryButton>
            <button className="h-11 text-sm font-semibold text-muted-foreground" onClick={() => clearSession('player')} type="button">
              Ieși din festival
            </button>
          </>
        ) : (
          <p className="text-muted-foreground">Se încarcă festivalul…</p>
        )}
      </main>
    )
  }

  // The editor takes the whole screen in place of the game, so only one 3D view is alive at a time.
  const firstAvatar = me.data !== undefined && me.data.avatar === null && !avatarPutOff
  if (me.data && (firstAvatar || avatarOpen)) {
    return (
      <AvatarEditor
        firstTime={firstAvatar}
        initial={me.data.avatar}
        nickname={me.data.nickname}
        onDone={() => {
          setAvatarOpen(false)
          setAvatarPutOff(true)
        }}
      />
    )
  }

  return (
    <>
      <NewsBanner />
      {view === 'camera' ? (
        <ExploreScreen
          avatar={me.data?.avatar ? <AvatarPortrait look={me.data.avatar} size={40} /> : undefined}
          extraBadges={
            <>
              <QuestButton onOpen={() => setQuestsOpen(true)} />
              <RoundButton label="Premii" onClick={() => setExchangeOpen(true)}>
                <GiftIcon />
              </RoundButton>
            </>
          }
          festival={world.data.festival}
          // The owner's rule: objects are opened and characters talked to in AR, from 1-2 m, where the
          // phone has AR. Without it the GPS radius decides and the screen says so. "?fara-ar" in the
          // address turns the rule off on this phone (a safety switch for the live demo).
          floorMode={!arSwitchedOff()}
          live={live}
          location={location}
          me={me.data}
          // During an AR session the street map (a second 3D surface) gives way to the plain diagram.
          miniMap={
            <MiniMap className="size-full rounded-none border-0 shadow-none" me={location.position} mode={inAr ? 'plan' : 'map'} world={world.data} />
          }
          onFloorModeChange={setInAr}
          onOpenInventory={() => setPocket('inventory')}
          onOpenLeaderboard={() => setPocket('leaderboard')}
          onOpenMap={() => {
            // The camera's target, even when it picked the nearest on its own, is what the map guides to.
            if (!targetId) setTargetId(candidates(spawns, location.position)[0]?.spawn.id ?? null)
            setView('map')
          }}
          onOpenProfile={() => setProfileOpen(true)}
          onTargetChange={setTargetId}
          spawns={spawns}
          targetId={targetId}
          zones={world.data.zones}
        />
      ) : (
        <MapScreen
          me={location.position}
          meLook={me.data?.avatar ?? null}
          onClose={() => setView('camera')}
          // "Du-mă acolo" guides on the map; once there, the camera opens on the same target.
          onOpenCamera={() => setView('camera')}
          onSelect={setTargetId}
          selectedId={targetId}
          top={
            <div className="flex items-center gap-2">
              <WealthChip onClick={() => setPocket('inventory')} />
              <button
                className="h-11 rounded-full border border-border bg-card/95 px-4 text-sm font-bold shadow-lg backdrop-blur"
                onClick={() => setPocket('leaderboard')}
                type="button"
              >
                Clasament
              </button>
              <button
                className="h-11 rounded-full border border-border bg-card/95 px-4 text-sm font-bold shadow-lg backdrop-blur"
                onClick={() => setExchangeOpen(true)}
                type="button"
              >
                Premii
              </button>
            </div>
          }
          world={world.data}
        />
      )}

      {pocket && (
        <PocketSheet
          myPlayerId={me.data?.id}
          onClose={() => setPocket(null)}
          onOpenExchange={() => {
            setPocket(null)
            setExchangeOpen(true)
          }}
          onTab={setPocket}
          tab={pocket}
        />
      )}
      {exchangeOpen && <ExchangeScreen onClose={() => setExchangeOpen(false)} />}
      {questsOpen && (
        <QuestSheet onClose={() => setQuestsOpen(false)} onGuide={setTargetId} position={location.position} spawns={spawns} />
      )}
      <DuelLayer me={me.data} />
      {profileOpen && (
        <ProfileSheet
          avatar={me.data?.avatar ?? null}
          nickname={me.data?.nickname}
          onClose={() => setProfileOpen(false)}
          onEditAvatar={() => {
            setProfileOpen(false)
            setAvatarOpen(true)
          }}
        />
      )}
    </>
  )
}

/** Who is playing, and the way out. */
function ProfileSheet({
  nickname,
  avatar,
  onClose,
  onEditAvatar,
}: {
  nickname: string | undefined
  avatar: AvatarLook | null
  onClose: () => void
  onEditAvatar: () => void
}) {
  return (
    <div aria-label="Profilul tău" aria-modal className="fixed inset-0 z-[1900] flex items-end justify-center bg-black/55" role="dialog">
      <button aria-label="Închide" className="absolute inset-0 cursor-default" onClick={onClose} type="button" />
      <div className="bf-rise relative flex w-full max-w-md flex-col gap-3 rounded-t-3xl border border-b-0 border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-4">
          <AvatarPortrait look={avatar} size={72} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Joci ca</p>
            <h2 className="truncate text-2xl font-extrabold">{nickname ?? '…'}</h2>
          </div>
          <button className="h-11 shrink-0 rounded-full border border-input px-4 text-sm font-bold" onClick={onEditAvatar} type="button">
            {avatar ? 'Schimbă avatarul' : 'Fă-ți avatarul'}
          </button>
        </div>
        <p className="text-sm text-muted-foreground">Fără cont și fără date personale: doar acest nickname, în acest festival.</p>
        <PrimaryButton onClick={onClose} type="button">
          Înapoi la joc
        </PrimaryButton>
        <div className="grid grid-cols-2 gap-2">
          <Link className="flex h-12 items-center justify-center rounded-2xl border border-input text-sm font-bold" to="/play/ar-test">
            Test AR pe podea
          </Link>
          <button
            className="h-12 rounded-2xl border border-input text-sm font-bold text-muted-foreground"
            onClick={() => clearSession('player')}
            type="button"
          >
            Ieși din festival
          </button>
        </div>
      </div>
    </div>
  )
}
