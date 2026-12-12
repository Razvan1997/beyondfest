import '@/play/map/navigation.css'
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAppearances } from '@/play/map/appearances'
import { useCompass } from '@/play/explore/useCompass'
import { guide } from '@/play/map/guidance'
import { GuidanceBanner, GuidingNote } from '@/play/map/GuidanceBanner'
import { NowOnMap, SelectedSpawnCard, SpawnGuide } from '@/play/map/MapSheet'
import { toMapSpawns, zoneNameOf } from '@/play/map/spawns'
import LeafletWorldMap from '@/shared/LeafletWorldMap'
import { toMapAnnouncements, type LatLng, type MapSpawn, type PlayerPosition, type WorldMapProps } from '@/shared/world'
import type { World } from '@/shared/zones'

// The map library is heavy: it loads only when a participant opens a map.
/** The 3D map's code, fetched when first shown. A new attempt fetches it again: a download that failed on a weak network is not kept. */
const loadPlayMap = () => lazy(() => import('@/play/map/PlayMap'))

type MapScreenProps = {
  /** The published world; undefined while it loads. */
  world: World | undefined
  /** The participant's position, when known. */
  me?: PlayerPosition | null
  /** The participant's avatar, shown standing on their position. */
  meLook?: WorldMapProps['meLook']
  selectedId: string | null
  /** A resource was tapped, on the map or in the list; `null` when the selection is dropped. */
  onSelect: (spawnId: string | null) => void
  /** The map itself was tapped (not a resource). The selection is dropped before this is called. */
  onMapClick?: (position: LatLng) => void
  /**
   * Shown inside the selected resource's card. The map only shows: nothing is opened or taken from
   * it. Left out, the card offers "Du-mă acolo", which guides on the map (needs `onOpenCamera`).
   */
  actions?: ReactNode
  /** Switches to the camera, which guides to the same resource: where it is opened, from close up. */
  onOpenCamera?: () => void
  /** When given, the screen shows a "back to the camera" button that calls it. */
  onClose?: () => void
  /** Shown at the top, above the map (who is playing, the live state…). */
  top?: ReactNode
  /** Extra round buttons, stacked above the "show everything" one. */
  floating?: ReactNode
}

/**
 * The festival as a map that fills the screen: everything published stands on it as the object
 * it is, a tap selects, and a sheet at the bottom lists what is there. The map is for looking:
 * chests, tokens and characters are opened, taken and talked to only in the camera. It owns no data: the
 * world, the position and the selection come from whoever shows it.
 */
export default function MapScreen({ world, me, meLook, selectedId, onSelect, onMapClick, actions, onOpenCamera, onClose, top, floating }: MapScreenProps) {
  const [listOpen, setListOpen] = useState(false)
  // Like a navigation app: the camera follows the participant, or frames the whole festival, or
  // stays where the finger left it. Opened with a position, it follows.
  const [camera, setCamera] = useState<{ mode: 'follow' | 'overview' | 'free'; key: number }>(() => ({
    mode: me ? 'follow' : 'overview',
    key: 0,
  }))
  const moveCamera = useCallback((mode: 'follow' | 'overview' | 'free') => setCamera((current) => ({ mode, key: current.key + 1 })), [])
  const freeCamera = useCallback(() => setCamera((current) => (current.mode === 'free' ? current : { ...current, mode: 'free' })), [])
  // Guided on the map to the selected resource. Opened with a target already chosen (in the camera), it guides at once.
  const canGuide = Boolean(onOpenCamera) && !actions
  const [guiding, setGuiding] = useState(() => canGuide && selectedId !== null)
  const arrivedRef = useRef(false)
  // Set when the main map cannot be shown on this phone: the simple one takes over for good.
  // Set when the main map could not start on this phone: the simple one takes over. It can be tried
  // again by hand, and is tried again once by itself when the screen comes back into view (a
  // throttled background tab or a network that came back).
  const [simpleMap, setSimpleMap] = useState(false)
  const [mapAttempt, setMapAttempt] = useState(0)
  const useSimpleMap = useCallback(() => setSimpleMap(true), [])
  const retryMap = useCallback(() => {
    setSimpleMap(false)
    setMapAttempt((attempt) => attempt + 1)
  }, [])
  const PlayMap = useMemo(() => {
    void mapAttempt
    return loadPlayMap()
  }, [mapAttempt])
  const retriedOnReturn = useRef(false)
  useEffect(() => {
    if (!simpleMap || retriedOnReturn.current) return
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !retriedOnReturn.current) {
        retriedOnReturn.current = true
        retryMap()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [simpleMap, retryMap])

  const spawns: MapSpawn[] = useMemo(() => toMapSpawns(world), [world])
  // The arrow on the map points where the phone faces (compass), like a navigation app; while
  // there is no compass reading it falls back to the direction of travel the GPS reports.
  const compass = useCompass()
  const facing = compass.heading === null ? null : Math.round(compass.heading / 2) * 2
  const meFacing = useMemo(() => (me ? { ...me, heading: facing ?? me.heading ?? null } : me), [me, facing])
  const announcements = useMemo(() => (world ? toMapAnnouncements(world.announcements, world.festival.timeZoneId, world.serverUtc) : []), [world])
  const selected = spawns.find((spawn) => spawn.id === selectedId) ?? null
  useAppearances(world)

  const select = useCallback(
    (spawnId: string) => {
      setListOpen(false)
      setGuiding(false)
      // The camera goes to look at what was picked.
      freeCamera()
      onSelect(spawnId)
    },
    [onSelect, freeCamera],
  )
  const tapMap = useCallback(
    (position: LatLng) => {
      setGuiding(false)
      onSelect(null)
      onMapClick?.(position)
    },
    [onSelect, onMapClick],
  )
  const startGuide = useCallback(() => {
    setGuiding(true)
    moveCamera('follow')
  }, [moveCamera])
  const stopGuide = useCallback(() => {
    setGuiding(false)
    onSelect(null)
  }, [onSelect])

  // The way to the target: a straight line, its distance, time on foot and, once there, "Ai ajuns".
  const guidance =
    guiding && selected && me && !selected.claimed && !selected.closed
      ? guide(me, selected.position, selected.radiusMeters, facing, arrivedRef.current)
      : null
  const arrivedNow = guidance?.arrived ?? false
  // Remembered for the next position: once arrived, a few metres of GPS jitter do not undo it.
  useEffect(() => {
    arrivedRef.current = arrivedNow
  }, [arrivedNow])
  const route = guidance && me && selected && !guidance.arrived ? { from: me, to: selected.position } : null

  const mapProps = world && {
    festival: world.festival,
    zones: world.zones,
    spawns,
    announcements,
    selectedId,
    me: meFacing,
    meLook,
    onSelect: select,
    onMapClick: tapMap,
    route,
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#14161d]">
      <div className="absolute inset-0">
        {mapProps &&
          (simpleMap ? (
            <LeafletWorldMap {...mapProps} />
          ) : (
            <MapBoundary key={mapAttempt} onError={useSimpleMap}>
              <Suspense fallback={<MapNote>Se încarcă harta…</MapNote>}>
                <PlayMap {...mapProps} camera={camera} onCameraFree={freeCamera} onUnavailable={useSimpleMap} />
              </Suspense>
            </MapBoundary>
          ))}
        {!world && <MapNote>Se încarcă festivalul…</MapNote>}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1100] flex flex-col gap-2 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))]">
        {(top || onClose) && (
          <div className="flex items-center gap-2">
            {onClose && (
              <button
                className="pointer-events-auto flex h-12 shrink-0 items-center gap-2 rounded-2xl border border-border bg-background/95 pr-4 pl-3 text-[15px] font-bold text-foreground shadow-lg"
                onClick={onClose}
                type="button"
              >
                <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="20">
                  <path d="m15 5-7 7 7 7" />
                </svg>
                Camera
              </button>
            )}
            {top && (
              // One row that scrolls sideways under the thumb: on a narrow phone the chips do not all fit.
              <div className="pointer-events-auto -my-2 -mr-3 min-w-0 flex-1 touch-pan-x overflow-x-auto overscroll-x-contain py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex w-max items-center pr-3">{top}</div>
              </div>
            )}
          </div>
        )}

        {guidance && selected && onOpenCamera && (
          <GuidanceBanner
            compass={facing !== null}
            guidance={guidance}
            onOpenCamera={onOpenCamera}
            onStop={stopGuide}
            spawn={selected}
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {/* Honesty label: the festival's place and its zones are test data. */}
          <span className="rounded-full border border-warn/60 bg-background/90 px-2.5 py-0.5 text-[11px] font-bold text-warn shadow">
            Locație demo · zone fictive
          </span>
          {simpleMap && (
            <>
              <span className="rounded-full border border-border bg-background/90 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground shadow">
                Hartă simplă
              </span>
              <button
                className="pointer-events-auto flex h-11 items-center rounded-full border border-primary/60 bg-background/95 px-3.5 text-[13px] font-bold text-primary shadow"
                onClick={retryMap}
                type="button"
              >
                Încearcă harta 3D
              </button>
            </>
          )}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1100] flex flex-col gap-2">
        <div className="flex items-end justify-between gap-3 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))]">
          <MapCredit simple={simpleMap} />
          <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-2">
            {floating}
            {me && compass.state === 'needs-permission' && (
              <button
                className="flex h-12 items-center gap-2 rounded-full border border-border bg-background/95 px-4 text-sm font-bold whitespace-nowrap text-foreground shadow-lg"
                onClick={compass.enable}
                type="button"
              >
                <svg aria-hidden fill="currentColor" height="16" viewBox="0 0 24 24" width="16">
                  <path d="M12 2.5 19.5 21 12 16.8 4.5 21 12 2.5Z" />
                </svg>
                Arată direcția
              </button>
            )}
            {!simpleMap && (
              <div className="bf-nav-modes">
                <button
                  aria-label="Tot festivalul"
                  aria-pressed={camera.mode === 'overview'}
                  className="bf-nav-mode"
                  onClick={() => moveCamera('overview')}
                  type="button"
                >
                  <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="20">
                    <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" />
                    <path d="M9 4v14M15 6v14" />
                  </svg>
                  <span>Festival</span>
                </button>
                {me && (
                  <button
                    aria-label="Urmărește-mă"
                    aria-pressed={camera.mode === 'follow'}
                    className="bf-nav-mode"
                    onClick={() => moveCamera('follow')}
                    type="button"
                  >
                    <svg aria-hidden fill="currentColor" height="20" viewBox="0 0 24 24" width="20">
                      <path d="M12 2.5 19.5 21 12 16.8 4.5 21 12 2.5Z" />
                    </svg>
                    <span>{camera.mode === 'follow' ? 'Urmărire' : 'La mine'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <section className="bf-sheet pointer-events-auto rounded-t-[28px] border border-b-0 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {selected ? (
            <SelectedSpawnCard
              actions={
                actions ??
                (canGuide && onOpenCamera ? (
                  guidance ? (
                    <GuidingNote arrived={arrivedNow} onOpenCamera={onOpenCamera} />
                  ) : (
                    <SpawnGuide
                      distance={me ? guide(me, selected.position, 0, null, false).distance : null}
                      // Without a position the map cannot guide: the camera asks for the GPS (or the demo position).
                      onGuide={me ? startGuide : onOpenCamera}
                      spawn={selected}
                    />
                  )
                ) : null)
              }
              onClose={stopGuide}
              spawn={selected}
              zoneName={zoneNameOf(world, selected.id)}
            />
          ) : (
            <NowOnMap
              onSelect={select}
              onToggle={() => setListOpen((open) => !open)}
              open={listOpen}
              ready={Boolean(world)}
              spawns={spawns}
              zoneName={(spawn) => zoneNameOf(world, spawn.id)}
            />
          )}
        </section>
      </div>
    </main>
  )
}

function MapNote({ children }: { children: ReactNode }) {
  return <p className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-slate-500">{children}</p>
}

/** Who made the map underneath. Always on screen: the map data's licence asks for it. */
function MapCredit({ simple }: { simple: boolean }) {
  const link = 'pointer-events-auto underline-offset-2 hover:underline'
  return (
    <p className="mb-1 min-w-0 rounded-md bg-[#0e0f13]/75 px-1.5 py-0.5 text-[10px] leading-4 text-[#a6abbd]">
      {!simple && (
        <>
          <a className={link} href="https://openfreemap.org" rel="noreferrer" target="_blank">
            OpenFreeMap
          </a>{' '}
          ©{' '}
          <a className={link} href="https://www.openmaptiles.org/" rel="noreferrer" target="_blank">
            OpenMapTiles
          </a>{' '}
          ·{' '}
        </>
      )}
      ©{' '}
      <a className={link} href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">
        OpenStreetMap
      </a>
    </p>
  )
}

/** If the map's code itself cannot be loaded (a dropped connection mid-download), the simple map takes over. */
class MapBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
