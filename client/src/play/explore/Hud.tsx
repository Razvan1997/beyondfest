import type { ReactNode } from 'react'
import type { LiveState } from '@/api/hub'
import { useInventory } from '@/play/game'
import { formatTokens, kindColor, zoneColor, type Festival, type LatLng, type MapSpawn, type PlayerPosition } from '@/shared/world'
import type { Zone } from '@/shared/zones'

/** Dark glass that stays readable over a bright camera picture. */
export const glass = 'border border-white/15 bg-[rgb(12_13_17/0.68)] text-white shadow-lg backdrop-blur-md'

const liveDot: Record<LiveState, string> = { live: 'bg-ok', connecting: 'bg-warn', offline: 'bg-destructive' }
const liveText: Record<LiveState, string> = { live: 'Live', connecting: 'Se conectează…', offline: 'Fără legătură live' }

/** Who is playing: a drawn avatar disc, the nickname and the state of the live connection. */
type AvatarBadgeProps = {
  nickname: string | undefined
  live: LiveState
  /** The participant's portrait. Without one, the nickname's initial on a disc. */
  avatar?: ReactNode
  onOpen?: () => void
}

export function AvatarBadge({ nickname, live, avatar, onOpen }: AvatarBadgeProps) {
  const content = (
    <>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-lg font-extrabold text-primary-foreground"
      >
        {avatar ?? ((nickname ?? '?').trim().charAt(0).toUpperCase() || '?')}
      </span>
      <span className="min-w-0 text-left">
        <span className="block max-w-[9.5rem] truncate text-[15px] leading-tight font-bold">{nickname ?? '…'}</span>
        <span className="flex items-center gap-1.5 text-[11px] leading-tight font-semibold text-white/70" role="status">
          <span className={`size-2 rounded-full ${liveDot[live]}`} />
          {liveText[live]}
        </span>
      </span>
    </>
  )
  const shape = `pointer-events-auto flex h-14 items-center gap-2.5 rounded-full pr-4 pl-2 ${glass}`
  return onOpen ? (
    <button aria-label={`Profilul tău: ${nickname ?? ''}`} className={shape} onClick={onOpen} type="button">
      {content}
    </button>
  ) : (
    <div className={shape}>{content}</div>
  )
}

/** The participant's tokens, counted by the server from the inventory. Opens the inventory. */
export function TokenBadge({ onOpen }: { onOpen: () => void }) {
  const inventory = useInventory()
  const tokens = inventory.data?.wealth
  return (
    <button
      aria-label={tokens === undefined ? 'Inventarul tău' : `${formatTokens(tokens)} · deschide inventarul`}
      className={`pointer-events-auto flex h-11 items-center gap-2 rounded-full pr-4 pl-2.5 ${glass}`}
      onClick={onOpen}
      type="button"
    >
      <span aria-hidden className="flex size-6 items-center justify-center rounded-full border-2 border-wealth">
        <span className="size-2.5 rounded-full bg-wealth" />
      </span>
      <span className="font-mono text-[17px] font-bold text-wealth tabular-nums">{tokens === undefined ? '—' : tokens.toLocaleString('ro-RO')}</span>
      <span className="text-[12px] font-semibold text-white/70">{tokens === 1 ? 'jeton' : 'jetoane'}</span>
    </button>
  )
}

/** A round HUD button with a drawn icon. */
export function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={label}
      className={`pointer-events-auto flex size-12 items-center justify-center rounded-full ${glass}`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}

export function BagIcon() {
  return (
    <svg aria-hidden fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="22">
      <path d="M5 9h14l-1 10a2 2 0 0 1-2 1.8H8A2 2 0 0 1 6 19L5 9Z" />
      <path d="M9 9V7a3 3 0 0 1 6 0v2" />
    </svg>
  )
}

export function GiftIcon() {
  return (
    <svg aria-hidden fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="22">
      <path d="M4 11h16v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-8Z" />
      <path d="M3 7.5h18V11H3zM12 7.5v13" />
      <path d="M12 7.5C10.5 4 7 4.2 7 6.2c0 1.3 2 1.3 5 1.3Zm0 0c1.5-3.5 5-3.3 5-1.3 0 1.3-2 1.3-5 1.3Z" />
    </svg>
  )
}

export function QuestIcon() {
  return (
    <svg aria-hidden fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="22">
      <path d="M6 21V4" />
      <path d="M6 5h11l-2.500 3.5L17 12H6" fill="currentColor" fillOpacity="0.25" />
    </svg>
  )
}

export function PodiumIcon() {
  return (
    <svg aria-hidden fill="currentColor" height="22" viewBox="0 0 24 24" width="22">
      <rect height="9" rx="1.2" width="5" x="3.5" y="11" />
      <rect height="15" rx="1.2" width="5" x="9.5" y="5" />
      <rect height="6" rx="1.2" width="5" x="15.5" y="14" />
    </svg>
  )
}

/** A small honesty label: what on this screen is simulated or limited. */
export function NoteChip({ children }: { children: ReactNode }) {
  return (
    <span className="flex w-fit items-center gap-1.5 rounded-full border border-warn/70 bg-[rgb(12_13_17/0.72)] px-2.5 py-1 text-[11px] leading-none font-bold text-warn shadow backdrop-blur-md">
      <span aria-hidden className="flex size-3.5 items-center justify-center rounded-full bg-warn text-[9px] font-black text-black">
        i
      </span>
      {children}
    </span>
  )
}

type MiniMapProps = {
  festival: Festival
  zones: Zone[]
  spawns: MapSpawn[]
  me: PlayerPosition | null
  targetId: string | null
}

const MINI = 120
const MINI_PAD = 10

/**
 * A drawn miniature of the festival for the corner of the camera view: its outline, the zones,
 * a dot for everything published and the participant. North is up. It is a sketch, not a map:
 * tapping it opens the real one.
 */
export function MiniMapSketch({ festival, zones, spawns, me, targetId }: MiniMapProps) {
  const lats = festival.perimeter.map((point) => point.lat)
  const lngs = festival.perimeter.map((point) => point.lng)
  const south = Math.min(...lats)
  const north = Math.max(...lats)
  const west = Math.min(...lngs)
  const east = Math.max(...lngs)
  // A degree of longitude is shorter than a degree of latitude away from the equator.
  const shrink = Math.cos((((south + north) / 2) * Math.PI) / 180)
  const width = Math.max((east - west) * shrink, 1e-9)
  const height = Math.max(north - south, 1e-9)
  const scale = (MINI - 2 * MINI_PAD) / Math.max(width, height)
  const offsetX = (MINI - width * scale) / 2
  const offsetY = (MINI - height * scale) / 2
  const project = (point: LatLng): [number, number] => [
    offsetX + (point.lng - west) * shrink * scale,
    offsetY + (north - point.lat) * scale,
  ]
  const path = (points: LatLng[]) => points.map((point) => project(point).map((value) => value.toFixed(1)).join(',')).join(' ')
  const clamp = (value: number) => Math.min(MINI - 6, Math.max(6, value))

  return (
    <svg aria-hidden className="size-full" viewBox={`0 0 ${MINI} ${MINI}`}>
      <rect fill="#1b1d24" height={MINI} width={MINI} />
      <polygon fill="#262932" points={path(festival.perimeter)} stroke="#cdf551" strokeOpacity="0.7" strokeWidth="1.5" />
      {zones.map((zone) => (
        <polygon fill={zoneColor(zone)} fillOpacity="0.22" key={zone.id} points={path(zone.polygon)} stroke={zoneColor(zone)} strokeOpacity="0.8" strokeWidth="1" />
      ))}
      {spawns.map((spawn) => {
        const [x, y] = project(spawn.position)
        const target = spawn.id === targetId
        return (
          <g key={spawn.id} opacity={spawn.claimed ? 0.4 : 1}>
            {target && <circle cx={x} cy={y} fill="none" r="8" stroke="#ffd23f" strokeWidth="2" />}
            <circle cx={x} cy={y} fill={kindColor[spawn.kind]} r="4" stroke="#0c0d11" strokeWidth="1.2" />
          </g>
        )
      })}
      {me && (
        <g transform={`translate(${clamp(project(me)[0]).toFixed(1)} ${clamp(project(me)[1]).toFixed(1)})`}>
          <circle fill="#ffffff" fillOpacity="0.25" r="9" />
          <circle fill="#ffffff" r="4.5" stroke="#0c0d11" strokeWidth="1.5" />
        </g>
      )}
    </svg>
  )
}

/** The mini-map in the corner: whatever miniature it is given, as one big button that opens the map. */
export function MiniMapButton({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    <button
      aria-label="Deschide harta festivalului"
      className="pointer-events-auto relative size-[120px] overflow-hidden rounded-3xl border-2 border-white/25 bg-[#1b1d24] shadow-xl"
      onClick={onOpen}
      type="button"
    >
      {/* The miniature never takes the tap for itself: the whole square opens the map. */}
      <span className="pointer-events-none absolute inset-0">{children}</span>
      <span className="pointer-events-none absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-[rgb(12_13_17/0.8)] text-white">
        <svg aria-hidden fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="14">
          <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
        </svg>
      </span>
    </button>
  )
}
