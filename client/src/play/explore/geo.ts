import { distanceMeters } from '@/play/position'
import type { LatLng, MapSpawn, PlayerPosition } from '@/shared/world'

const toRadians = (degrees: number) => (degrees * Math.PI) / 180
const toDegrees = (radians: number) => (radians * 180) / Math.PI

/** Compass bearing from one point to another: 0 = north, 90 = east. For the interface only. */
export function bearingDegrees(from: LatLng, to: LatLng): number {
  const fromLat = toRadians(from.lat)
  const toLat = toRadians(to.lat)
  const deltaLng = toRadians(to.lng - from.lng)
  const y = Math.sin(deltaLng) * Math.cos(toLat)
  const x = Math.cos(fromLat) * Math.sin(toLat) - Math.sin(fromLat) * Math.cos(toLat) * Math.cos(deltaLng)
  return (toDegrees(Math.atan2(y, x)) + 360) % 360
}

/** Where `to` lies from `from`, in metres east and north (flat over a festival's few hundred metres). For the interface only. */
export function offsetMeters(from: LatLng, to: LatLng): { east: number; north: number } {
  return {
    east: (to.lng - from.lng) * 111_320 * Math.cos(toRadians((from.lat + to.lat) / 2)),
    north: (to.lat - from.lat) * 111_320,
  }
}

/** How far to turn to face a bearing: negative = left, positive = right, within -180..180. */
export function turnDegrees(bearing: number, heading: number): number {
  return ((((bearing - heading) % 360) + 540) % 360) - 180
}

export type TurnKind = 'ahead' | 'left' | 'right' | 'behind'

/** Up to this many degrees off, the target counts as "ahead"; a phone compass is not finer than that. */
const AHEAD_DEGREES = 30
/** Past this, the target is behind. */
const BEHIND_DEGREES = 150
/** A sign changes only once the angle is this far past the limit, so it does not flicker at the edge. */
const STICKY_DEGREES = 5

/**
 * Which sign to show for a turn angle. `previous` is the sign on screen now: it is kept until the
 * angle has clearly left its range.
 */
export function turnKind(turn: number, previous: TurnKind | null = null): TurnKind {
  const size = Math.abs(turn)
  const side: TurnKind = turn < 0 ? 'left' : 'right'
  if (previous === 'ahead' && size <= AHEAD_DEGREES + STICKY_DEGREES) return 'ahead'
  if (previous === 'behind' && size >= BEHIND_DEGREES - STICKY_DEGREES) return 'behind'
  if ((previous === 'left' || previous === 'right') && size > AHEAD_DEGREES - STICKY_DEGREES && size < BEHIND_DEGREES + STICKY_DEGREES) {
    // Left and right swap only through "ahead" or "behind", never directly at +-180.
    return size > 170 ? previous : side
  }
  if (size <= AHEAD_DEGREES) return 'ahead'
  if (size >= BEHIND_DEGREES) return 'behind'
  return side
}

/**
 * Half of the horizontal angle the phone camera shows, in degrees, for a screen of this shape.
 * The vertical angle is taken as about 60 degrees, which is what phone main cameras give in portrait.
 */
export function halfHorizontalView(aspect: number, verticalDegrees = VIEW_VERTICAL_DEGREES): number {
  return toDegrees(Math.atan(Math.tan(toRadians(verticalDegrees / 2)) * aspect))
}

export const VIEW_VERTICAL_DEGREES = 60

/**
 * Where across the screen (0 = left edge, 1 = right edge) something at this turn angle shows up,
 * kept away from the edges so its picture stays whole.
 */
export function screenX(turn: number, halfView: number): number {
  const limited = Math.max(-80, Math.min(80, turn))
  const x = 0.5 + (Math.tan(toRadians(limited)) / Math.tan(toRadians(halfView))) * 0.5
  return Math.max(0.16, Math.min(0.84, x))
}

/**
 * Below this distance the direction signs are hidden: the position is not precise enough to say
 * which way a thing a few metres away is.
 */
export function tooCloseToPoint(distance: number, accuracyMeters: number): boolean {
  return distance < Math.max(15, accuracyMeters)
}

export type Ranged = { spawn: MapSpawn; distance: number | null }

/**
 * What the participant can still go for, nearest first: chests and tokens not taken yet and the
 * characters, what is already in reach before the rest. A chest that cannot be opened now (its hour
 * has not come, its openings are used up) comes after everything else: it can be picked on purpose,
 * never be the default. Without a position the order is the one the server gave.
 */
export function candidates(spawns: MapSpawn[], position: PlayerPosition | null): Ranged[] {
  const ranged = spawns
    .filter((spawn) => spawn.kind === 'Npc' || !spawn.claimed)
    .map((spawn) => ({ spawn, distance: position ? distanceMeters(position, spawn.position) : null }))
  // The nearest thing comes first, a character as much as a chest: one the organizer has just put
  // next to the participant must be what the camera shows. Whatever is already in reach goes first.
  const inReach = (entry: Ranged) => (entry.distance !== null && entry.distance <= entry.spawn.radiusMeters ? 0 : 1)
  const closed = (entry: Ranged) => (entry.spawn.closed ? 1 : 0)
  return ranged.sort((a, b) => closed(a) - closed(b) || inReach(a) - inReach(b) || (a.distance ?? 0) - (b.distance ?? 0))
}

/** The first thing the participant can actually do something with: never a closed chest. */
export function defaultTarget(list: Ranged[]): Ranged | null {
  return list.find((entry) => !entry.spawn.closed) ?? null
}

/** Why a chest cannot be opened now, in a few words ("Se deschide la 21:00", "S-a epuizat"), or null. */
export function closedLine(spawn: MapSpawn): string | null {
  if (spawn.closed === 'exhausted') return 'S-a epuizat'
  if (spawn.closed === 'notYet') {
    // The map's line is "apare la 21:00"; the camera says what happens then.
    const when = spawn.note?.replace(/^apare\s+/, '')
    return when ? `Se deschide ${when}` : 'Se deschide mai târziu'
  }
  return null
}

/** "~40 m", "~1,2 km": a rounded distance, never an exact one (the position is not exact either). */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `~${Math.max(1, Math.round(meters))} m`
  return `~${(meters / 1000).toLocaleString('ro-RO', { maximumFractionDigits: 1 })} km`
}

const CARDINALS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-vest', 'vest', 'nord-vest'] as const

/** The bearing in words ("nord-est"), for when the phone has no compass to turn it into an arrow. */
export function cardinal(bearing: number): string {
  return CARDINALS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]
}

/** A point a few metres south of a target: where the labelled demo position is put to stand next to it. */
export function besideTarget(target: LatLng, metres = 4): LatLng {
  return { lat: target.lat - metres / 111_320, lng: target.lng }
}
