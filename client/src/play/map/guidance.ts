import { bearingDegrees, turnDegrees } from '@/play/explore/geo'
import { distanceMeters } from '@/play/position'
import type { LatLng } from '@/shared/world'

/** A relaxed walk through a crowd, in metres per second: what "~2 min pe jos" is counted with. */
export const WALK_SPEED = 1.2
/** Once arrived, the participant counts as arrived until this many metres past the target's radius. */
const LEAVE_MARGIN = 3

export type Guidance = {
  /** Straight-line distance to the target, in metres. */
  distance: number
  /** Compass bearing from the participant to the target: 0 = north. */
  bearing: number
  /**
   * Where the banner's arrow points, in degrees clockwise from the top of the screen: relative to
   * where the phone faces when the compass is known, otherwise relative to north.
   */
  arrow: number
  /** Whole minutes on foot at `WALK_SPEED`, at least 1. */
  minutes: number
  /** Inside the target's radius (with a small margin once inside, so the state does not flicker). */
  arrived: boolean
}

/**
 * The way to a target as a navigation banner shows it. The line is straight: the festival has no
 * path network, so nothing here pretends to route around anything.
 */
export function guide(from: LatLng, to: LatLng, radiusMeters: number, heading: number | null, wasArrived: boolean): Guidance {
  const distance = distanceMeters(from, to)
  const bearing = bearingDegrees(from, to)
  return {
    distance,
    bearing,
    arrow: heading === null ? bearing : turnDegrees(bearing, heading),
    minutes: Math.max(1, Math.round(distance / WALK_SPEED / 60)),
    arrived: distance <= radiusMeters + (wasArrived ? LEAVE_MARGIN : 0),
  }
}

/** "~120 m", "~1,2 km": rounded like everything else that comes from a phone's position. */
export function roundedDistance(metres: number): string {
  if (metres < 1000) {
    // Under 100 m to the metre is false precision: steps of 5 m.
    const rounded = metres < 20 ? Math.max(1, Math.round(metres)) : Math.round(metres / 5) * 5
    return `~${rounded} m`
  }
  return `~${(metres / 1000).toLocaleString('ro-RO', { maximumFractionDigits: 1 })} km`
}

/** "~2 min pe jos"; under half a minute it is simply "aproape". */
export function walkingTime(guidance: Guidance): string {
  return guidance.distance / WALK_SPEED < 30 ? 'aproape' : `~${guidance.minutes} min pe jos`
}
