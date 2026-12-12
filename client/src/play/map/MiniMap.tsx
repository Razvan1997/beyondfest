import { Component, lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useAppearances } from '@/play/map/appearances'
import { SpawnArt } from '@/play/map/SpawnArt'
import { toMapSpawns } from '@/play/map/spawns'
import type { LatLng, MapSpawn, PlayerPosition } from '@/shared/world'
import type { World } from '@/shared/zones'

const PlayMap = lazy(() => import('@/play/map/PlayMap'))

type MiniMapProps = {
  world: World | undefined
  me?: PlayerPosition | null
  /**
   * `plan` draws the festival as a plain diagram instead of a street map: no map tiles and no
   * WebGL, for where a second drawing surface is unwelcome. It is also what shows when the
   * street map cannot be loaded.
   */
  mode?: 'map' | 'plan'
  /** Size and placement; the default is a 120 px square. */
  className?: string
}

/**
 * The small map for the corner of the camera view: where the participant is and what is around.
 * It only shows; it takes no taps, so whoever places it decides what a tap does (wrap it in a button).
 */
export default function MiniMap({ world, me, mode = 'map', className }: MiniMapProps) {
  const [unavailable, setUnavailable] = useState(false)
  const usePlan = useCallback(() => setUnavailable(true), [])
  const spawns = useMemo(() => toMapSpawns(world), [world])
  const plan = mode === 'plan' || unavailable
  // The corner map is what stays on screen, so it is also what notices a chest's hour coming.
  useAppearances(world)

  return (
    <div
      className={cn(
        'pointer-events-none relative size-[120px] overflow-hidden rounded-2xl border-2 border-background bg-[#14161d] shadow-lg',
        className,
      )}
    >
      {world &&
        (plan ? (
          <FestivalPlan me={me} spawns={spawns} world={world} />
        ) : (
          <MiniBoundary onError={usePlan}>
            <Suspense fallback={null}>
              <PlayMap festival={world.festival} me={me} onUnavailable={usePlan} spawns={spawns} variant="mini" zones={world.zones} />
            </Suspense>
          </MiniBoundary>
        ))}
      {/* The map data's licence asks for the credit on every map, however small. */}
      {!plan && (
        <span className="absolute right-0 bottom-0 rounded-tl-md bg-white/80 px-1 text-[8px] leading-[11px] text-slate-600">© OpenStreetMap</span>
      )}
    </div>
  )
}

/**
 * The festival as a diagram: its zones, what is published and the participant, placed by plain
 * proportion inside the festival's bounding box. No tiles, no WebGL, nothing to download.
 */
function FestivalPlan({ world, spawns, me }: { world: World; spawns: MapSpawn[]; me?: PlayerPosition | null }) {
  const box = useMemo(() => {
    const points = world.festival.perimeter
    const lats = points.map((point) => point.lat)
    const lngs = points.map((point) => point.lng)
    return { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) }
  }, [world.festival.perimeter])

  // The box is stretched to the square; at this size the distortion matters less than using all of it.
  const place = (point: LatLng) => ({
    x: ((point.lng - box.west) / (box.east - box.west || 1)) * 100,
    y: ((box.north - point.lat) / (box.north - box.south || 1)) * 100,
  })
  const outline = (points: LatLng[]) =>
    points
      .map(place)
      .map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`)
      .join(' ')
  const inside = (point: LatLng) =>
    point.lat >= box.south && point.lat <= box.north && point.lng >= box.west && point.lng <= box.east

  return (
    <div className="absolute inset-2">
      <svg aria-hidden className="absolute inset-0 size-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 100">
        <polygon fill="#ffffff" points={outline(world.festival.perimeter)} stroke="#1f2632" strokeDasharray="3 2" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        {world.zones.map((zone) => (
          <polygon
            fill={zone.kind === 'Forbidden' ? '#f87171' : '#2fd6a3'}
            fillOpacity={zone.kind === 'Forbidden' ? 0.45 : 0.3}
            key={zone.id}
            points={outline(zone.polygon)}
            stroke={zone.kind === 'Forbidden' ? '#c92a2a' : '#0a7f5e'}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {spawns.map((spawn) => {
        const { x, y } = place(spawn.position)
        return (
          <span
            className={cn('bf-mini-pin absolute -translate-x-1/2 -translate-y-[85%]', spawn.closed && 'bf-mini-pin-greyed')}
            key={spawn.id}
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <SpawnArt assetKey={spawn.assetKey} claimed={spawn.claimed} kind={spawn.kind} size={22} />
          </span>
        )
      })}
      {me && inside(me) && (
        <span
          aria-label="Poziția ta"
          className="bf-me bf-me-mini absolute -translate-x-1/2 -translate-y-1/2"
          role="img"
          style={{ left: `${place(me).x}%`, top: `${place(me).y}%` }}
        >
          <span aria-hidden className="bf-me-dot" />
        </span>
      )}
    </div>
  )
}

class MiniBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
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
