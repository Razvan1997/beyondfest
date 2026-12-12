import { Component, lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react'
import { useAppearances } from '@/play/map/appearances'
import { useCompass } from '@/play/explore/useCompass'
import { NowOnMap, SelectedSpawnCard } from '@/play/map/MapSheet'
import { toMapSpawns, zoneNameOf } from '@/play/map/spawns'
import LeafletWorldMap from '@/shared/LeafletWorldMap'
import { toMapAnnouncements, type LatLng, type MapSpawn, type PlayerPosition, type WorldMapProps } from '@/shared/world'
import type { World } from '@/shared/zones'

// The map library is heavy: it loads only when a participant opens a map.
const PlayMap = lazy(() => import('@/play/map/PlayMap'))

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
  /** Shown inside the selected resource's card. The map only shows: nothing is opened or taken from it. */
  actions?: ReactNode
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
export default function MapScreen({ world, me, meLook, selectedId, onSelect, onMapClick, actions, onClose, top, floating }: MapScreenProps) {
  const [listOpen, setListOpen] = useState(false)
  const [recenterKey, setRecenterKey] = useState(0)
  // Set when the main map cannot be shown on this phone: the simple one takes over for good.
  const [simpleMap, setSimpleMap] = useState(false)
  const useSimpleMap = useCallback(() => setSimpleMap(true), [])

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
      onSelect(spawnId)
    },
    [onSelect],
  )
  const tapMap = useCallback(
    (position: LatLng) => {
      onSelect(null)
      onMapClick?.(position)
    },
    [onSelect, onMapClick],
  )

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
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#f1f3f7]">
      <div className="absolute inset-0">
        {mapProps &&
          (simpleMap ? (
            <LeafletWorldMap {...mapProps} />
          ) : (
            <MapBoundary onError={useSimpleMap}>
              <Suspense fallback={<MapNote>Se încarcă harta…</MapNote>}>
                <PlayMap {...mapProps} onUnavailable={useSimpleMap} recenterKey={recenterKey} />
              </Suspense>
            </MapBoundary>
          ))}
        {!world && <MapNote>Se încarcă festivalul…</MapNote>}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1100] flex flex-col gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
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

        <div className="flex flex-wrap items-center gap-2">
          {/* Honesty label: the festival's place and its zones are test data. */}
          <span className="rounded-full border border-warn/60 bg-background/90 px-2.5 py-0.5 text-[11px] font-bold text-warn shadow">
            Locație demo · zone fictive
          </span>
          {simpleMap && (
            <span className="rounded-full border border-border bg-background/90 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground shadow">
              Hartă simplă
            </span>
          )}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1100] flex flex-col gap-2">
        <div className="flex items-end justify-between gap-3 px-3">
          <MapCredit simple={simpleMap} />
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            {floating}
            {me && compass.state === 'needs-permission' && (
              <button
                className="flex h-12 items-center gap-2 rounded-full border border-border bg-background/95 px-4 text-sm font-bold text-foreground shadow-lg"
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
              <button
                aria-label={me ? 'Arată unde sunt' : 'Arată tot festivalul'}
                className="flex size-12 items-center justify-center rounded-full border border-border bg-background/95 text-foreground shadow-lg"
                onClick={() => setRecenterKey((key) => key + 1)}
                type="button"
              >
                <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" viewBox="0 0 24 24" width="20">
                  <circle cx="12" cy="12" r="6" />
                  <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                </svg>
              </button>
            )}
          </div>
        </div>

        <section className="pointer-events-auto rounded-t-3xl border border-b-0 border-border bg-background/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl">
          {selected ? (
            <SelectedSpawnCard actions={actions} onClose={() => onSelect(null)} spawn={selected} zoneName={zoneNameOf(world, selected.id)} />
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
    <p className="mb-1 rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] leading-4 whitespace-nowrap text-slate-600">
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
