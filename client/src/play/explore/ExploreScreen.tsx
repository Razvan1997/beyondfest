import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { LiveState } from '@/api/hub'
import { ClaimAction, RewardCard } from '@/play/Collect'
import type { ClaimResult } from '@/play/game'
import { SpawnArt } from '@/play/map/SpawnArt'
import { distanceMeters, type PlayerLocation } from '@/play/position'
import { NpcTalk } from '@/play/quests/NpcTalk'
import { nextMissionTarget, useQuests } from '@/play/quests/quests'
import { reportClientEvent } from '@/shared/clientLog'
import { PrimaryButton } from '@/shared/ui'
import NewsBanner from '@/play/NewsBanner'
import { resourceKindLabel, type Festival, type MapSpawn } from '@/shared/world'
import type { Zone } from '@/shared/zones'
import {
  bearingDegrees,
  besideTarget,
  candidates,
  cardinal,
  closedLine,
  defaultTarget,
  formatDistance,
  offsetMeters,
  turnDegrees,
  turnKind,
  type TurnKind,
} from './geo'
import { bigDistance, useApproachCues, type Cue } from './approach'
import { AvatarBadge, glass, MiniMapButton, MiniMapSketch, NoteChip, PodiumIcon, RoundButton, TokenBadge } from './Hud'
import type { FloorApi, FloorPhase, GeoAim } from './ObjectStage'
import { useOcclusion } from './occlusionState'
import { formatNear, gateAllows, gateLine, REVEAL_LEAVE_METERS, REVEAL_METERS, revealLimit, type CloseGate, type Reach } from './reach'
import { useArSupport, XR_EMULATED } from './useArSupport'
import { useCamera, type CameraState } from './useCamera'
import { useCompass } from './useCompass'

// three.js and the models are heavy: they load only when something is in reach, after the HUD is on screen.
const ObjectStage = lazy(() => import('./ObjectStage'))

/** What rises out of a chest when it opens: the festival's tokens. */
const CHEST_REWARD_KEY = 'coin_bundle'
/** How long the opened chest stays in view before the reward card covers it, in milliseconds. */
const ADMIRE_MS = 1100
/** If the opening cannot play (the 3D part did not load, the tab is hidden), the reward still shows. */
const OPENING_LIMIT_MS = 4000
/** Looking for the floor this long without finding it: the floor HUD says how to go back to the GPS rule. */
const NO_FLOOR_MS = 6000
/**
 * The 3D part (and with it the AR session) must be ready this soon after the object comes in reach.
 * If it is not (the chunk does not come through the tunnel, WebGL fails), the GPS rule takes over.
 */
const STAGE_READY_MS = 8000
/**
 * From this close, an AR phone can open the AR view: the object stands on the floor where GPS puts it,
 * small in the distance, and grows as the participant walks up. The 3D part is loaded from here too.
 */
const AR_FROM_METERS = 60
/** GPS rougher than this cannot give a direction to trust over a few metres: the AR object goes straight ahead. */
const ROUGH_GPS_METERS = 20
/** "Ești aproape" (no arrow) only after it held this long, so a rough GPS reading does not blink the arrows away. */
const CLOSE_HOLD_MS = 4_000
/** The accuracy that counts for "too close to tell the way": a worse one would hide the arrows across a small festival. */
const CLOSE_ACCURACY_CAP = 25

/** True once `value` has been true for `afterMs` without a break; false at once when it is not. */
function useHeldTrue(value: boolean, afterMs: number): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!value) {
      setHeld(false)
      return
    }
    const timer = window.setTimeout(() => setHeld(true), afterMs)
    return () => window.clearTimeout(timer)
  }, [value, afterMs])
  return value && held
}

export type ExploreScreenProps = {
  festival: Festival
  zones: Zone[]
  /** Everything published, with `claimed` set for what this participant already took. */
  spawns: MapSpawn[]
  me: { nickname: string } | undefined
  /** The participant's portrait for the badge. Without it the badge shows the nickname's initial. */
  avatar?: ReactNode
  location: PlayerLocation
  live: LiveState
  /** The resource to guide to. Null or missing: the nearest one not taken yet. */
  targetId?: string | null
  onTargetChange?: (spawnId: string | null) => void
  /** A live miniature of the map for the corner. Without it a drawn sketch is shown. */
  miniMap?: ReactNode
  /**
   * Offers "Vezi pe podea (AR)" where the phone supports an AR session: the object in reach is placed
   * on the real floor. Off unless asked for, until it has been checked on the demo phone.
   */
  floorMode?: boolean
  /** Told when an AR session starts and ends, so whoever shows the screen can lighten what it passes in (the mini-map). */
  onFloorModeChange?: (active: boolean) => void
  onOpenMap: () => void
  onOpenInventory: () => void
  onOpenLeaderboard: () => void
  onOpenProfile?: () => void
  /** More round buttons for the badge row (prizes, quests), drawn after the leaderboard one. */
  extraBadges?: ReactNode
}

type Opening = { spawn: MapSpawn; result: ClaimResult; stage: 'opening' | 'reward' }

const secondaryButton =
  'flex h-12 items-center justify-center gap-2 rounded-2xl border border-input px-3 text-sm font-bold active:bg-surface-2'

/**
 * The participant's main screen: the phone's camera with the game on top of it. It shows who is
 * playing, their tokens, the map in the corner, where the next thing to collect is and which way
 * to turn, and the object itself once it is in reach.
 *
 * The camera view has no spatial tracking: the object is drawn in a fixed place on the screen.
 * The label on the screen says so. Whether something is close enough and what it gives is decided
 * by the server; the distance shown here is only a hint.
 */
export default function ExploreScreen({
  festival,
  zones,
  spawns,
  me,
  avatar,
  location,
  live,
  targetId,
  onTargetChange,
  miniMap,
  floorMode = false,
  onFloorModeChange,
  onOpenMap,
  onOpenInventory,
  onOpenLeaderboard,
  onOpenProfile,
  extraBadges,
}: ExploreScreenProps) {
  const camera = useCamera()
  const compass = useCompass()
  const arSupported = useArSupport()
  const [ownTargetId, setOwnTargetId] = useState<string | null>(null)
  const [opening, setOpening] = useState<Opening | null>(null)
  // Floor mode (an AR session): how to start it, whether it runs, and what it is showing.
  const [floor, setFloor] = useState<FloorApi | null>(null)
  const [floorActive, setFloorActive] = useState(false)
  const [floorPhase, setFloorPhase] = useState<FloorPhase>('searching')
  const [floorSpawn, setFloorSpawn] = useState<MapSpawn | null>(null)
  const [floorError, setFloorError] = useState(false)
  // The session ended after looking for the floor without finding it.
  const [floorNotFound, setFloorNotFound] = useState(false)
  const [placement, setPlacement] = useState(0)
  // The participant asked for the object straight ahead (a wrong compass): kept until the AR session ends.
  const [forceAhead, setForceAhead] = useState(false)
  // How far the phone is from the object standing on the floor, measured by the AR session.
  const [reach, setReach] = useState<Reach | null>(null)
  // The spawn whose 3D part failed or never got ready: for it, the GPS rule decides.
  const [stageFailedFor, setStageFailedFor] = useState<string | null>(null)
  // A character's dialogue, once opened from up close, stays open for the rest of the AR session.
  const [talkOpen, setTalkOpen] = useState(false)
  const claimArea = useRef<HTMLDivElement>(null)
  const quests = useQuests()

  const { position } = location
  const list = useMemo(() => candidates(spawns, position), [spawns, position])
  const wantedId = targetId === undefined ? ownTargetId : targetId
  const wanted = wantedId ? list.find((entry) => entry.spawn.id === wantedId) : undefined
  // A chest that is opening, or an object standing on the floor in AR, stays on screen whatever
  // happens to the list meanwhile: the 3D view must not be taken away under an animation or a session.
  // The object in AR is followed in the live list: when the organizer moves it, it moves in AR too.
  const floorLive = floorSpawn ? (spawns.find((entry) => entry.id === floorSpawn.id) ?? floorSpawn) : null
  const held = opening?.spawn ?? floorLive
  const active = held ? { spawn: held, distance: position ? distanceMeters(position, held.position) : null } : (wanted ?? defaultTarget(list))
  const spawn = active?.spawn ?? null
  const distance = active?.distance ?? null
  // A chest picked on purpose that cannot be opened now: shown with why, and nothing to tap.
  const closedNow = spawn ? closedLine(spawn) : null
  // The object shows on the camera only from about 5 m (see reach.ts); further away, only the arrows.
  // It is in reach (drawn, with something to do) when it shows and the server's GPS radius holds too.
  const accuracy = position?.accuracyMeters ?? 0
  const revealAt = revealLimit(accuracy, position?.isDemo ?? false)
  // Once shown, the threshold of that moment is kept for this target, and it hides again only a GPS
  // accuracy further out: a new reading (or a better accuracy) must not make it blink in and out.
  const [shownFor, setShownFor] = useState<{ id: string; limit: number } | null>(null)
  const latched = shownFor && spawn && shownFor.id === spawn.id ? shownFor.limit : null
  const leave = position?.isDemo ? REVEAL_LEAVE_METERS - REVEAL_METERS : Math.max(REVEAL_LEAVE_METERS - REVEAL_METERS, accuracy)
  const revealNow = spawn !== null && distance !== null && distance <= (latched !== null ? latched + leave : revealAt)
  if (revealNow !== (latched !== null)) setShownFor(revealNow && spawn ? { id: spawn.id, limit: revealAt } : null)
  const inReach = Boolean(held) || (revealNow && spawn !== null && distance !== null && distance <= spawn.radiusMeters)
  // Close enough for the AR view (which also measures the walk): further than the reach of the GPS rule.
  // Once offered, it is taken back only a little further out, so GPS jitter at 60 m does not flicker it.
  const [arArmed, setArArmed] = useState(false)
  const arLimit = arArmed ? AR_FROM_METERS + Math.max(10, position?.accuracyMeters ?? 0) : AR_FROM_METERS
  const arRange = inReach || (spawn !== null && distance !== null && distance <= arLimit)
  if (arRange !== arArmed) setArArmed(arRange)

  // The arrows lead all the way to where the object shows. Only a position rougher than that (±15-25 m)
  // leaves a band where the way cannot be told: no arrow there, only "close". That starts once it has
  // held for a few seconds, so a rough reading now and then does not make the arrows blink.
  const closeNow = Boolean(position) && !inReach && distance !== null && distance < Math.max(revealAt, Math.min(accuracy, CLOSE_ACCURACY_CAP))
  const almostThere = useHeldTrue(closeNow, CLOSE_HOLD_MS)
  const bearing = spawn && position && !inReach && !almostThere ? bearingDegrees(position, spawn.position) : null
  const turn = bearing !== null && compass.heading !== null ? turnDegrees(bearing, compass.heading) : null
  // The sign on screen is remembered, so it only changes once the angle has clearly left its range.
  const [shownSign, setShownSign] = useState<TurnKind | null>(null)
  const sign = turn === null ? null : turnKind(turn, shownSign)
  if (sign !== shownSign) setShownSign(sign)

  const cue = useApproachCues(spawn?.id ?? null, position ? distance : null, accuracy, inReach)

  const setTarget = (spawnId: string | null) => {
    setOwnTargetId(spawnId)
    onTargetChange?.(spawnId)
  }

  const nextTarget = () => {
    if (!spawn || list.length < 2) return
    const index = list.findIndex((entry) => entry.spawn.id === spawn.id)
    setTarget(list[(index + 1) % list.length].spawn.id)
  }

  // Called only with the server's answer: the lid opens after the claim is confirmed.
  const onClaimed = (result: ClaimResult, claimed: MapSpawn) => {
    const plays = claimed.kind === 'Chest' && !result.alreadyClaimed
    setOpening({ spawn: claimed, result, stage: plays ? 'opening' : 'reward' })
  }

  const openingStage = opening?.stage
  useEffect(() => {
    if (openingStage !== 'opening') return
    const limit = window.setTimeout(() => setOpening((current) => current && { ...current, stage: 'reward' }), OPENING_LIMIT_MS)
    return () => window.clearTimeout(limit)
  }, [openingStage])

  const onOpened = useCallback(() => {
    window.setTimeout(() => setOpening((current) => current && { ...current, stage: 'reward' }), ADMIRE_MS)
  }, [])

  const closeReward = () => {
    // A running mission: on to its next object. Otherwise the nearest thing (null).
    const next = opening ? nextMissionTarget(quests.data?.quests, opening.result.quest, spawns, position, opening.spawn.id) : null
    setOpening(null)
    setTarget(next)
    // The AR session was for this one object: back to the camera screen.
    if (floorActive) floor?.exit()
  }

  // One tap starts the camera and, where the browser asks for it, the compass.
  const startCamera = () => {
    camera.start()
    if (compass.state === 'needs-permission') compass.enable()
  }

  const releaseCamera = camera.setReleased
  const tellFloorMode = useRef(onFloorModeChange)
  useEffect(() => {
    tellFloorMode.current = onFloorModeChange
  })
  // Whether this AR session ever found the floor: a session that ends without it gives way to GPS,
  // and a later one that finds it gives AR back.
  const session = useRef({ sawFloor: false })
  const onFloorPhase = useCallback((phase: FloorPhase) => {
    setFloorPhase(phase)
    if (phase === 'searching') return
    session.current.sawFloor = true
    setFloorNotFound(false)
  }, [])
  const onReach = useCallback((next: Reach | null) => {
    setReach(next)
    if (next?.near) setTalkOpen(true)
  }, [])
  const onFloorActive = useCallback(
    (running: boolean) => {
      setFloorActive(running)
      tellFloorMode.current?.(running)
      setTalkOpen(false)
      if (running) {
        session.current = { sawFloor: false }
        return
      }
      if (!session.current.sawFloor) setFloorNotFound(true)
      setReach(null)
      setForceAhead(false)
      // However the session ended (the button, the phone's back gesture, an error), the camera comes back.
      setFloorSpawn(null)
      releaseCamera(false)
    },
    [releaseCamera],
  )

  const enterFloor = () => {
    if (!floor || !spawn) return
    setFloorError(false)
    setFloorSpawn(spawn)
    setFloorPhase('searching')
    setPlacement((current) => current + 1)
    // In this same tap, before the session is asked for: the camera and AR cannot hold the camera together.
    releaseCamera(true)
    floor.enter().catch((reason: unknown) => {
      reportClientEvent('ar', 'floor mode did not start', reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason))
      setFloorSpawn(null)
      releaseCamera(false)
      setFloorError(true)
    })
  }

  const cameraOn = camera.state === 'on'
  const canOfferFloor = floorMode && arSupported && floor !== null && arRange && !opening && !floorActive

  // Which rule lets the participant act on the object in reach (see reach.ts). The server's GPS
  // radius is checked in every case; this only decides when the button and the tap are offered.
  const stageFailed = spawn !== null && stageFailedFor === spawn.id
  const arWorks = floorMode && arSupported && !floorError && !floorNotFound && !stageFailed
  const gate: CloseGate = floorActive
    ? { kind: 'measured', near: reach?.near ?? false, distance: reach?.distance ?? null }
    : arWorks
      ? { kind: 'start-ar' }
      : { kind: 'gps', why: !arSupported ? 'no-ar' : floorMode ? 'ar-failed' : 'ar-off' }
  const allowed = gateAllows(gate)
  // The words of the reach note: talk to a character, pick up tokens, open anything else.
  const target = spawn?.kind === 'Npc' ? 'character' : spawn?.kind === 'Collectible' ? 'pickup' : 'object'

  // A buzz when the object appears on the camera (5 m), so the participant looks up from the arrows.
  const shownNow = revealNow && inReach && !floorActive && !opening
  useEffect(() => {
    if (shownNow) navigator.vibrate?.([40, 60, 40])
  }, [shownNow])

  // A short buzz when the phone gets close enough, where the phone can do it.
  const nearNow = floorActive && (reach?.near ?? false)
  useEffect(() => {
    if (nearNow) navigator.vibrate?.(30)
  }, [nearNow])

  // The AR path must not wait forever: no 3D part (and so no session) within a few seconds of the
  // object coming in reach, and the GPS rule takes over for this object.
  const waitingForStage = floorMode && arSupported && arRange && floor === null ? (spawn?.id ?? null) : null
  useEffect(() => {
    if (!waitingForStage) return
    const timer = window.setTimeout(() => setStageFailedFor(waitingForStage), STAGE_READY_MS)
    return () => window.clearTimeout(timer)
  }, [waitingForStage])

  // A tap on the object: in the camera view of an AR phone it starts the floor mode; otherwise it does
  // what the panel's marked button does, and only when the rule allows it. Read through a ref, because
  // the AR scene keeps the first function it was given.
  const tapNow = useRef({ gate, enter: enterFloor, closed: closedNow !== null })
  useEffect(() => {
    tapNow.current = { gate, enter: enterFloor, closed: closedNow !== null }
  })
  const tapObject = useCallback(() => {
    const now = tapNow.current
    if (now.closed) return
    if (now.gate.kind === 'start-ar') {
      now.enter()
      return
    }
    if (!gateAllows(now.gate)) {
      // Tapped from too far: a double buzz says "not yet" without words.
      navigator.vibrate?.([15, 60, 15])
      return
    }
    const action = claimArea.current?.querySelector<HTMLButtonElement>('button[data-object-action]:not(:disabled)')
    if (action) action.click()
    // Close in AR but not yet inside the GPS radius the server checks: the same "not yet" buzz.
    else navigator.vibrate?.([15, 60, 15])
  }, [])

  // Where the object is from here, for the AR scene to put it there by itself (see ObjectStage). The
  // direction is trusted only from real, fine GPS and a compass; otherwise it goes straight ahead.
  const headingNow = useRef(compass.heading)
  headingNow.current = compass.heading
  const roughDirection = !position || position.isDemo || position.accuracyMeters > ROUGH_GPS_METERS || compass.heading === null
  const ahead = forceAhead || roughDirection
  const targetLat = spawn?.position.lat
  const targetLng = spawn?.position.lng
  const aim = useMemo<GeoAim | undefined>(
    () =>
      targetLat === undefined || targetLng === undefined
        ? undefined
        : {
            offset: position ? offsetMeters(position, { lat: targetLat, lng: targetLng }) : null,
            ahead,
            heading: headingNow,
            target: { lat: targetLat, lng: targetLng },
          },
    [targetLat, targetLng, position, ahead],
  )
  // In AR the object is "reached" at 2 m, but the server still opens it only inside the GPS radius.
  const gpsInRadius = spawn !== null && distance !== null && distance <= spawn.radiusMeters
  const placedInAr = floorActive && floorPhase === 'placed'

  // What can be done with the target. It is drawn in one place only: on the camera screen, or over the AR session.
  const targetPanel = !spawn ? (
    <NothingLeft onOpenMap={onOpenMap} />
  ) : (
    <div className="flex flex-col gap-3">
      <TargetHeader
        arDistance={floorActive ? (reach?.distance ?? null) : null}
        cue={cue}
        distance={position ? distance : null}
        inReach={inReach}
        roughlyHere={almostThere}
        onNext={list.length > 1 && !held ? nextTarget : undefined}
        spawn={spawn}
        where={
          inReach
            ? floorActive
              ? reach?.near
                ? 'Lângă tine · măsurat în AR'
                : placedInAr
                  ? 'Mergi spre el · distanța e măsurată în AR'
                  : 'Caută podeaua cu camera'
              : 'În raza ta'
            : almostThere
              ? `GPS imprecis aici · mergi încet, apare de la ~${Math.round(revealAt)} m`
              : sign
                ? turnText[sign]
                : bearing !== null
                  ? `spre ${cardinal(bearing)}`
                  : ''
        }
      />

      {opening ? (
        <p aria-live="polite" className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm font-semibold">
          {opening.stage === 'opening' ? 'Se deschide…' : 'Deschis.'}
        </p>
      ) : inReach && closedNow ? (
        <ClosedNote line={closedNow} />
      ) : inReach ? (
        <div className="flex flex-col gap-2.5" ref={claimArea}>
          {gate.kind === 'start-ar' ? (
            // An AR phone: the object is opened (or the character talked to) in AR, from up close.
            <>
              <ReachNote allowed={false} gate={gate} target={target} />
              <PrimaryButton disabled={!canOfferFloor} onClick={enterFloor} type="button">
                <FloorIcon />
                {floor ? 'Vezi pe podea (AR)' : 'Se pregătește AR…'}
              </PrimaryButton>
            </>
          ) : spawn.kind === 'Npc' ? (
            // A character is talked to here and only here, once the rule allows it.
            <>
              <ReachNote allowed={allowed} gate={gate} target={target} />
              {(allowed || talkOpen) && (
                <NpcTalk
                  key={spawn.id}
                  location={location}
                  onGuide={(id) => {
                    setTarget(id)
                    if (floorActive) floor?.exit()
                  }}
                  spawn={spawn}
                  spawns={spawns}
                />
              )}
            </>
          ) : (
            <ClaimAction allowed={allowed} location={location} note={<ReachNote allowed={allowed} gate={gate} target={target} />} onClaimed={onClaimed} spawn={spawn} />
          )}
          {canOfferFloor && gate.kind !== 'start-ar' && (
            <button className={secondaryButton} onClick={enterFloor} type="button">
              <FloorIcon />
              Încearcă AR (pe podea)
            </button>
          )}
        </div>
      ) : !position ? (
        <NoPosition location={location} onOpenMap={onOpenMap} spawn={spawn} />
      ) : (
        <div className="flex flex-col gap-2.5">
          {canOfferFloor && arWorks && (
            <PrimaryButton onClick={enterFloor} type="button">
              <FloorIcon />
              Vezi-l în AR de aici
            </PrimaryButton>
          )}
          <Far compassState={compass.state} hasArrows={turn !== null} location={location} onEnableCompass={compass.enable} onOpenMap={onOpenMap} revealAt={revealAt} spawn={spawn} />
        </div>
      )}
    </div>
  )

  const reward = opening?.stage === 'reward' && <RewardCard onClose={closeReward} result={opening.result} title={opening.spawn.name} />
  const overFloor = floorActive && floor?.overlayRoot ? floor.overlayRoot : null

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#0c0d11] text-foreground select-none">
      <video
        aria-hidden
        autoPlay
        className={`absolute inset-0 size-full object-cover ${cameraOn ? '' : 'invisible'}`}
        muted
        playsInline
        ref={camera.attach}
      />
      {!cameraOn && <div aria-hidden className="bf-explore-floor absolute inset-0 overflow-hidden" />}

      {spawn && (inReach || (arRange && floorMode && arSupported)) && (
        <div className="absolute inset-0">
          <StageBoundary fallback={inReach ? <StagePicture spawn={spawn} /> : null} key={spawn.id} onFail={() => setStageFailedFor(spawn.id)}>
            <Suspense fallback={inReach ? <StagePicture spawn={spawn} /> : null}>
              <ObjectStage
                assetKey={spawn.assetKey ?? 'fallback'}
                greeting={spawn.kind === 'Npc'}
                onFloorActive={onFloorActive}
                onFloorApi={setFloor}
                onFloorPhase={onFloorPhase}
                onObjectTap={tapObject}
                onOpened={onOpened}
                aim={aim}
                distance={position ? distance : null}
                onReach={onReach}
                open={Boolean(opening)}
                placement={placement}
                showFixed={inReach}
                rewardKey={spawn.kind === 'Chest' ? CHEST_REWARD_KEY : undefined}
              />
            </Suspense>
          </StageBoundary>
        </div>
      )}

      {/* The object can be tapped where it is drawn, like a thing and not only through a button. */}
      {spawn && inReach && !opening && spawn.kind !== 'Npc' && !closedNow && (
        <button
          aria-label={gate.kind === 'start-ar' ? `Vezi pe podea (AR): ${spawn.name}` : `Deschide: ${spawn.name}`}
          className="absolute top-[52%] left-1/2 z-[6] size-44 -translate-x-1/2 -translate-y-1/2 rounded-full"
          onClick={tapObject}
          type="button"
        />
      )}

      {/* Until it shows (5 m), only arrows: which way to go, never where it stands on the picture. */}
      {spawn && !inReach && !floorActive && turn !== null && sign !== null && distance !== null && (
        <DirectionSign distance={distance} kind={sign} spawn={spawn} turn={turn} />
      )}

      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col items-start gap-2">
            <AvatarBadge avatar={avatar} live={live} nickname={me?.nickname} onOpen={onOpenProfile} />
            {/* Wraps: next to the mini-map a phone has room for about three of these in a row. */}
            <div className="flex flex-wrap items-center gap-2">
              <TokenBadge onOpen={onOpenInventory} />
              <RoundButton label="Clasament" onClick={onOpenLeaderboard}>
                <PodiumIcon />
              </RoundButton>
              {extraBadges}
            </div>
            {/* Honesty labels: what on this screen is limited or simulated. */}
            <NoteChip>Cameră · fără tracking spațial</NoteChip>
            {location.demoOn && <NoteChip>Locație demo</NoteChip>}
            {turn !== null && !inReach && <NoteChip>Direcție aproximativă (busolă + GPS)</NoteChip>}
            {XR_EMULATED && <NoteChip>AR emulat · doar în dezvoltare</NoteChip>}
          </div>
          <MiniMapButton onOpen={onOpenMap}>
            {miniMap ?? <MiniMapSketch festival={festival} me={position} spawns={spawns} targetId={spawn?.id ?? null} zones={zones} />}
          </MiniMapButton>
        </div>

        <div className="flex flex-col gap-2">
          {/* In reach the panel has the one thing to do; the camera can wait. */}
          {!inReach && <CameraNote onStart={startCamera} state={camera.state} />}

          <section
            aria-label="Ținta ta"
            className="pointer-events-auto mx-auto w-full max-w-md rounded-3xl border border-white/12 bg-card/92 p-3 shadow-2xl backdrop-blur-md"
          >
            {/* During an AR session the browser shows only the overlay below, so the panel is drawn there. */}
            {overFloor ? <p className="text-sm text-muted-foreground">Sesiune AR în curs…</p> : targetPanel}
          </section>
        </div>
      </div>

      {overFloor
        ? createPortal(
            <>
            <NewsBanner />
            <FloorHud
              ahead={ahead}
              auto={Boolean(aim?.offset)}
              demoOn={location.demoOn}
              gpsDistance={distance}
              gpsInRadius={gpsInRadius}
              onAhead={() => {
                setForceAhead(true)
                setPlacement((current) => current + 1)
              }}
              reach={reach}
              onExit={() => floor?.exit()}
              onReplace={opening ? undefined : () => setPlacement((current) => current + 1)}
              phase={floorPhase}
              reward={reward}
              spawn={spawn}
            >
              {targetPanel}
            </FloorHud>
            </>,
            overFloor,
          )
        : reward}
    </main>
  )
}

/** A tap on the HUD must not also count as a tap on the AR scene behind it. */
function blockSceneTap(element: HTMLElement | null) {
  if (!element) return
  const cancel = (event: Event) => event.preventDefault()
  element.addEventListener('beforexrselect', cancel)
  return () => element.removeEventListener('beforexrselect', cancel)
}

type FloorHudProps = {
  spawn: MapSpawn | null
  /** The object places itself where GPS and the compass say (a position is known); otherwise a tap places it. */
  auto: boolean
  /** It goes straight ahead, at the GPS distance (the direction is not trusted). */
  ahead: boolean
  /** Puts it again straight ahead of the phone. */
  onAhead: () => void
  /** The server opens it only inside its GPS radius: the GPS distance and whether it is inside. */
  gpsDistance: number | null
  gpsInRadius: boolean
  phase: FloorPhase
  /** The measured distance to the placed object; null until it stands on the floor. */
  reach: Reach | null
  demoOn: boolean
  onExit: () => void
  /** Takes the object off the floor so it can be placed again; missing while a chest is opening. */
  onReplace?: () => void
  reward: ReactNode
  children: ReactNode
}

/**
 * What is shown over the camera during the AR session: fewer things than on the camera screen,
 * because the session is a short moment for one object. Here the object does stay on the floor.
 */
function FloorHud({ spawn, auto, ahead, onAhead, gpsDistance, gpsInRadius, phase, reach, demoOn, onExit, onReplace, reward, children }: FloorHudProps) {
  const occlusion = useOcclusion()
  const npc = spawn?.kind === 'Npc'
  // Further than 5 m by GPS: once on the floor it is not drawn yet, an arrow shows the way first.
  const farStart = gpsDistance !== null && gpsDistance > REVEAL_METERS
  // Still no floor after a while: say how to get out, where leaving gives the GPS rule.
  const [slowFloor, setSlowFloor] = useState(false)
  useEffect(() => {
    if (phase !== 'searching') return
    const timer = window.setTimeout(() => setSlowFloor(true), NO_FLOOR_MS)
    return () => {
      window.clearTimeout(timer)
      setSlowFloor(false)
    }
  }, [phase])
  const hint =
    phase === 'searching'
      ? slowFloor
        ? `Nu găsim podeaua. «Înapoi la cameră» și ${npc ? 'vorbești' : 'deschizi'} după GPS.`
        : auto
          ? farStart
            ? 'Îndreaptă telefonul spre podea și mișcă-l încet: apare o săgeată spre locul lui.'
            : `Îndreaptă telefonul spre podea și mișcă-l încet: ${npc ? 'personajul apare' : 'obiectul apare'} singur unde l-a pus organizatorul.`
          : 'Îndreaptă telefonul spre podea și mișcă-l încet.'
      : phase === 'ready'
        ? auto
          ? farStart
            ? 'Săgeata apare acum…'
            : `${npc ? 'Personajul apare' : 'Obiectul apare'} acum…`
          : `Atinge ecranul ca să așezi ${npc ? 'personajul' : 'obiectul'} pe podea.`
        : reach && !reach.revealed
          ? `Urmează săgeata de pe podea: ${formatNear(reach.distance, 'up')}. ${npc ? 'Personajul apare' : 'Obiectul apare'} de la ${REVEAL_METERS} m.`
          : reach && occlusion.objectHidden
            ? `${npc ? 'Personajul e' : 'Obiectul e'} în spatele a ceva real: fă un pas în lateral sau ocolește.`
            : !reach?.near
            ? `Mergi spre ${npc ? 'personaj' : 'obiect'}${reach ? `: ${formatNear(reach.distance, 'up')}` : ''}. ${npc ? 'Vorbești' : 'Îl deschizi'} de la 2 m.`
            : !gpsInRadius && spawn
              ? `Ai ajuns în AR. GPS-ul te arată la ${gpsDistance === null ? 'distanță' : formatDistance(gpsDistance)}; ${npc ? 'vorbești' : 'se deschide'} în raza de ${spawn.radiusMeters} m.`
              : npc
                ? `Ești lângă ${spawn?.name ?? 'personaj'}.`
                : 'Atinge obiectul ca să-l deschizi.'

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-foreground select-none">
      <div className="flex flex-col items-center gap-2">
        <div className="pointer-events-auto flex w-full items-start justify-between gap-2" ref={blockSceneTap}>
          <div className="flex flex-col items-start gap-2">
            <NoteChip>
              {reach && !reach.revealed
                ? `AR · ${npc ? 'personajul' : 'obiectul'} apare de la ${REVEAL_METERS} m`
                : npc
                  ? 'AR · personajul stă pe podea'
                  : 'AR · obiectul stă pe podea'}
            </NoteChip>
            {occlusion.status === 'on' && <NoteChip>Ocluzie: lucrurile reale îl pot ascunde</NoteChip>}
            {occlusion.status === 'unsupported' && <NoteChip>Fără ocluzie pe acest telefon</NoteChip>}
            {auto && <NoteChip>{ahead ? 'Distanța din GPS · pus în fața ta' : 'Loc estimat din GPS + busolă (câțiva metri)'}</NoteChip>}
            {demoOn && <NoteChip>Locație demo</NoteChip>}
            {XR_EMULATED && <NoteChip>AR emulat · doar în dezvoltare</NoteChip>}
          </div>
          <button className={`flex h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ${glass}`} onClick={onExit} type="button">
            Înapoi la cameră
          </button>
        </div>
        <p aria-live="polite" className={`w-fit max-w-full rounded-2xl px-3.5 py-2 text-center text-sm font-semibold ${glass}`}>
          {hint}
        </p>
      </div>

      <div className="pointer-events-auto mx-auto flex w-full max-w-md flex-col gap-2" ref={blockSceneTap}>
        {phase === 'placed' && onReplace && (
          <div className="mx-auto flex flex-wrap justify-center gap-2">
            {auto && (
              // A wrong compass or GPS puts it off to a side: this brings it in front of the phone.
              <button className={`flex h-11 items-center rounded-full px-4 text-sm font-bold ${glass}`} onClick={onAhead} type="button">
                Pune-l în fața mea
              </button>
            )}
            {(!auto || !ahead) && (
              <button className={`flex h-11 items-center rounded-full px-4 text-sm font-bold ${glass}`} onClick={onReplace} type="button">
                {auto ? 'Pune-l din nou după GPS' : 'Așază din nou'}
              </button>
            )}
          </div>
        )}
        {/* While the floor arrow is the only guide, the panel would cover it (it sits low on the screen at a
            walking angle); the hint at the top already gives the distance. */}
        {!(phase === 'placed' && reach && !reach.revealed) && (
          <section aria-label="Ținta ta" className="rounded-3xl border border-white/12 bg-card/92 p-3 shadow-2xl backdrop-blur-md">
            {children}
          </section>
        )}
      </div>

      {reward && (
        // No box of its own: the card inside covers the screen by itself.
        <div className="pointer-events-auto contents" ref={blockSceneTap}>
          {reward}
        </div>
      )}
    </div>
  )
}

/** A chest that cannot be opened now, in reach: why, and when to come back. Nothing to tap. */
function ClosedNote({ line }: { line: string }) {
  return (
    <p aria-live="polite" className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm font-semibold">
      {line.startsWith('Se deschide') ? 'Revino atunci: până la ora lui nu se poate deschide.' : 'Și-a dat toate deschiderile; caută alt cufăr.'}
    </p>
  )
}

/**
 * The rule that decides, in one line: measured in AR ("Apropie-te: ~3,4 m"), waiting for AR, or the
 * GPS radius alone on a phone without AR. Lime when the participant may act.
 */
function ReachNote({ gate, target, allowed }: { gate: CloseGate; target: 'object' | 'character' | 'pickup'; allowed: boolean }) {
  return (
    <p aria-live="polite" className="flex items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5 text-sm font-semibold">
      <span
        aria-hidden
        className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${allowed ? 'border-primary bg-primary/25' : 'border-white/45'}`}
      >
        <span className={`size-1.5 rounded-full ${allowed ? 'bg-primary' : 'bg-white/45'}`} />
      </span>
      <span className="min-w-0">{gateLine(gate, target)}</span>
    </p>
  )
}

function FloorIcon() {
  return (
    <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="18">
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="m12 8 4 2.2v4.4L12 17l-4-2.4v-4.4z" />
    </svg>
  )
}

/** What the camera is doing, when it is not simply showing its picture. */
function CameraNote({ state, onStart }: { state: CameraState; onStart: () => void }) {
  if (state === 'on') return null

  // Also after a failure: the camera may simply have been busy (just after an AR session), a tap tries again.
  if (state === 'idle' || state === 'unavailable') {
    return (
      <button
        className="pointer-events-auto mx-auto flex h-12 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground shadow-xl"
        onClick={onStart}
        type="button"
      >
        <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="20">
          <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.2-2h6.6l1.2 2h2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5v-9Z" />
          <circle cx="12" cy="13" r="3.4" />
        </svg>
        Pornește camera
      </button>
    )
  }

  return (
    <p className={`mx-auto w-fit max-w-full rounded-2xl px-3.5 py-2 text-center text-sm font-semibold ${glass}`} role="status">
      {state === 'asking' ? 'Se cere acces la cameră…' : 'Camera nu e disponibilă. Poți juca și pe hartă.'}
    </p>
  )
}

const turnText: Record<TurnKind, string> = {
  ahead: 'drept înainte',
  left: 'la stânga',
  right: 'la dreapta',
  behind: 'în spatele tău',
}

type TargetHeaderProps = {
  spawn: MapSpawn
  distance: number | null
  /** In AR, once the object stands on the floor: the distance measured by the phone's tracking. */
  arDistance: number | null
  inReach: boolean
  /** Closer than the GPS can tell: "Ești aproape" instead of a metre count it cannot back. */
  roughlyHere: boolean
  cue: Cue | null
  /** Which way it is, in words: from the compass, or as a cardinal direction without one. */
  where: string
  onNext?: () => void
}

/** Picture, name and distance of what the participant is going for. */
function TargetHeader({ spawn, distance, arDistance, inReach, roughlyHere, cue, where, onNext }: TargetHeaderProps) {
  // Always a number while walking: measured in AR when it can be, from GPS otherwise.
  const big = arDistance !== null ? formatNear(arDistance, 'up') : distance !== null ? (roughlyHere ? 'Ești aproape' : bigDistance(distance)) : null

  return (
    <div className="flex items-center gap-3">
      <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
        <SpawnArt assetKey={spawn.assetKey} kind={spawn.kind} size={48} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] leading-tight font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {inReach ? resourceKindLabel[spawn.kind] : `Ținta ta · ${resourceKindLabel[spawn.kind]}`}
        </p>
        <h2 className="truncate text-lg leading-tight font-extrabold">{spawn.name}</h2>
        {closedLine(spawn) && (
          <p className="mt-0.5 w-fit rounded-full bg-amber-300/15 px-2 py-0.5 text-xs font-bold text-amber-300">{closedLine(spawn)}</p>
        )}
        {big !== null && (
          // The big number counts down as the participant walks; a short cue says which way it went.
          <p className="mt-0.5 flex items-baseline gap-2">
            <span className={`font-mono leading-none font-extrabold text-wealth tabular-nums ${roughlyHere && arDistance === null ? 'text-2xl' : 'text-3xl'}`}>
              {big}
            </span>
            <span aria-live="polite" className="text-xs font-bold">
              {cue && !roughlyHere && arDistance === null && !inReach && (
                <span className={`rounded-full px-2 py-0.5 ${cue === 'closer' ? 'bg-primary/15 text-primary' : 'bg-amber-300/15 text-amber-300'}`}>
                  {cue === 'closer' ? 'mai aproape' : 'mai departe'}
                </span>
              )}
            </span>
          </p>
        )}
        {where && <p className="truncate text-sm text-muted-foreground">{where}</p>}
      </div>
      {onNext && (
        <button
          aria-label="Altă țintă"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground"
          onClick={onNext}
          type="button"
        >
          <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="20">
            <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />
          </svg>
        </button>
      )}
    </div>
  )
}

function MapIcon() {
  return (
    <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="18">
      <path d="m9 5-5 2v12l5-2 6 2 5-2V5l-5 2-6-2ZM9 5v12M15 7v12" />
    </svg>
  )
}

function NothingLeft({ onOpenMap }: { onOpenMap: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        <span className="block text-base font-bold text-foreground">Nimic de luat acum.</span>
        Ce pune organizatorul pe hartă apare aici pe loc.
      </p>
      <button className={secondaryButton} onClick={onOpenMap} type="button">
        <MapIcon />
        Deschide harta
      </button>
    </div>
  )
}

function gpsText(location: PlayerLocation): string {
  if (location.gps === 'asking') return 'Căutăm semnalul GPS…'
  if (location.gps === 'denied') return 'Locația e blocată în browser. Poți folosi locația demo.'
  if (location.gps === 'unavailable') return 'Nu primim poziția de la telefon. Poți folosi locația demo.'
  if (location.gps === 'unsupported') return 'Acest browser nu ne dă poziția. Poți folosi locația demo.'
  return 'Nu știm încă unde ești, deci nu îți putem arăta drumul. Organizatorul vede doar câți sunteți în fiecare zonă, nu cine.'
}

type GuideProps = { spawn: MapSpawn; location: PlayerLocation; onOpenMap: () => void }

/** No position yet: the participant chooses how to give one. */
function NoPosition({ spawn, location, onOpenMap }: GuideProps) {
  const canAsk = location.gps === 'off'
  return (
    <div className="flex flex-col gap-2.5">
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {gpsText(location)}
      </p>
      {canAsk && (
        <PrimaryButton onClick={location.startGps} type="button">
          Folosește GPS-ul
        </PrimaryButton>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button className={secondaryButton} onClick={onOpenMap} type="button">
          <MapIcon />
          Deschide harta
        </button>
        <button className={secondaryButton} onClick={() => location.setDemo(besideTarget(spawn.position))} type="button">
          Locație demo
        </button>
      </div>
    </div>
  )
}

type FarProps = GuideProps & { compassState: ReturnType<typeof useCompass>['state']; onEnableCompass: () => void; revealAt: number; hasArrows: boolean }

/** The target is known but not in reach: how to get to it. */
function Far({ spawn, location, onOpenMap, compassState, onEnableCompass, revealAt, hasArrows }: FarProps) {
  const outside = !location.position?.isDemo && location.gpsOutside
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-muted-foreground">
        {outside
          ? 'GPS-ul te arată în afara festivalului demo. Poți folosi locația demo.'
          : `${hasArrows ? 'Urmează săgețile' : 'Mergi după distanță și direcția de sus'}: ${spawn.kind === 'Npc' ? 'personajul apare' : 'obiectul apare'} pe cameră când ajungi la ${Math.round(revealAt)} m de el.`}
        {compassState === 'unavailable' && ' Busola nu e disponibilă aici, deci fără săgeți.'}
      </p>
      {compassState === 'needs-permission' && (
        <button className={secondaryButton} onClick={onEnableCompass} type="button">
          Pornește busola (săgețile de direcție)
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button className={secondaryButton} onClick={onOpenMap} type="button">
          <MapIcon />
          Deschide harta
        </button>
        <button className={secondaryButton} onClick={() => location.setDemo(besideTarget(spawn.position))} type="button">
          Mergi aici · demo
        </button>
      </div>
    </div>
  )
}

function Arrow({ kind }: { kind: 'left' | 'right' | 'behind' | 'ahead' }) {
  if (kind === 'ahead') {
    return (
      <svg aria-hidden fill="none" height="44" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.8" viewBox="0 0 24 24" width="44">
        <path d="M12 20V5M5 11l7-7 7 7" />
      </svg>
    )
  }
  if (kind === 'behind') {
    return (
      <svg aria-hidden fill="none" height="44" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" viewBox="0 0 24 24" width="44">
        <path d="M8 20V10a5 5 0 0 1 10 0v2" />
        <path d="m4.5 16.5 3.5 3.5 3.5-3.5" />
      </svg>
    )
  }
  return (
    <svg aria-hidden className={kind === 'left' ? '' : '-scale-x-100'} fill="none" height="44" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.8" viewBox="0 0 24 24" width="44">
      <path d="M20 12H5M11 5l-7 7 7 7" />
    </svg>
  )
}

type DirectionSignProps = { spawn: MapSpawn; kind: TurnKind; turn: number; distance: number }

/**
 * Which way to go until the object shows (5 m): ahead, a big arrow up in the middle; otherwise a big
 * arrow on the side to turn to, with the target's picture and distance. Never a mark on the spot
 * itself (owner, 12 Dec). It follows the phone's compass, which is rough (about 10-15 degrees).
 */
function DirectionSign({ spawn, kind, turn, distance }: DirectionSignProps) {
  if (kind === 'ahead') {
    return (
      <div
        aria-label={`${spawn.name}: drept înainte, ${formatDistance(distance)}`}
        className="pointer-events-none absolute top-[44%] left-1/2 z-[5] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2"
        role="img"
      >
        <span className="bf-nudge-up flex size-[84px] items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl">
          <Arrow kind="ahead" />
        </span>
        <span className={`rounded-2xl px-3 py-1.5 text-center ${glass}`}>
          <span className="block text-[11px] leading-tight font-bold tracking-[0.08em] text-white/70 uppercase">Drept înainte</span>
          <span className="block font-mono text-lg leading-tight font-bold text-wealth tabular-nums">{formatDistance(distance)}</span>
          <span className="block text-[11px] leading-tight text-white/70">apare de la {REVEAL_METERS} m</span>
        </span>
      </div>
    )
  }
  const beacon = (
    <span className="bf-beacon-ring flex size-[76px] shrink-0 items-center justify-center rounded-full border-[3px] border-wealth bg-[rgb(12_13_17/0.62)]">
      <SpawnArt assetKey={spawn.assetKey} kind={spawn.kind} size={52} />
    </span>
  )
  const label = (title: string) => (
    <span className={`rounded-2xl px-3 py-1.5 text-center ${glass}`}>
      <span className="block text-[11px] leading-tight font-bold tracking-[0.08em] text-white/70 uppercase">{title}</span>
      <span className="block font-mono text-lg leading-tight font-bold text-wealth tabular-nums">{formatDistance(distance)}</span>
    </span>
  )

  const side = kind === 'behind' ? (turn < 0 ? 'left' : 'right') : kind
  const arrow = (
    <span
      className={`flex size-[76px] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl ${side === 'left' ? 'bf-nudge-left' : 'bf-nudge-right'}`}
    >
      <Arrow kind={kind === 'behind' ? 'behind' : side} />
    </span>
  )

  return (
    <div
      aria-label={`${spawn.name}: ${turnText[kind]}, ${formatDistance(distance)}`}
      className={`pointer-events-none absolute top-[42%] z-[5] flex -translate-y-1/2 items-center gap-2.5 ${side === 'left' ? 'left-3' : 'right-3 flex-row-reverse'}`}
      role="img"
    >
      {arrow}
      <span className="flex flex-col items-center gap-2">
        {beacon}
        {label(kind === 'behind' ? 'În spate' : side === 'left' ? 'La stânga' : 'La dreapta')}
      </span>
    </div>
  )
}

/** The object's picture, in the place where the 3D object goes: shown until that loads, or instead of it. */
function StagePicture({ spawn }: { spawn: MapSpawn }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[52%] flex -translate-y-1/2 justify-center">
      <SpawnArt assetKey={spawn.assetKey} kind={spawn.kind} size={160} />
    </div>
  )
}

/** If the 3D part cannot load or draw on this phone, the picture stays and the screen keeps working. */
class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode; onFail?: () => void }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    // Without the 3D part there is no AR session either: the screen moves to the GPS rule.
    this.props.onFail?.()
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
