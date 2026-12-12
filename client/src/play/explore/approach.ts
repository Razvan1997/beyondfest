import { useEffect, useRef, useState } from 'react'

/**
 * The walk towards a target on the camera screen: the big distance, the "closer / farther" cue, the
 * buzzes on the way, and where the light beam stands on the screen. Pure rules first, then the hook.
 * Everything here is a hint drawn from GPS and the compass; the server decides what is in reach.
 */

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/**
 * The distance for the big number: 1 m steps up close, 5 m steps further out, then km. Always with
 * "~": it comes from GPS, good to a few metres at best.
 */
export function bigDistance(meters: number): string {
  if (meters >= 1000) return `~${(meters / 1000).toLocaleString('ro-RO', { maximumFractionDigits: 1 })} km`
  const step = meters < 100 ? 1 : 5
  return `~${Math.max(1, Math.round(meters / step) * step)} m`
}

/** A change of at least this many metres since the last cue earns a new "mai aproape / mai departe". */
export const CUE_STEP_METERS = 5

export type Cue = 'closer' | 'farther'

/** The step a cue needs: 5 m, or half the GPS accuracy when that is coarser, so jitter alone says nothing. */
export function cueStep(accuracy: number): number {
  return Math.max(CUE_STEP_METERS, accuracy / 2)
}

/** The cue for walking from `anchor` to `distance`, or null while the change is still under `step`. */
export function nextCue(anchor: number, distance: number, step: number = CUE_STEP_METERS): Cue | null {
  if (distance <= anchor - step) return 'closer'
  if (distance >= anchor + step) return 'farther'
  return null
}

/** Distances on the way at which the phone buzzes once. */
export const BUZZ_AT_METERS = [20, 10, 5] as const
/** A buzz is armed again only after walking this much back out past its distance. */
const BUZZ_REARM_METERS = 3

/**
 * Which buzz distances the walk has just crossed inwards. A distance below the GPS accuracy is
 * skipped: claiming "5 m" from a position good to 30 m would be a fake precision.
 * `done` holds the distances already buzzed; the result says which to buzz now and the new `done`.
 */
export function crossedBuzzes(done: readonly number[], distance: number, accuracy: number): { buzz: number[]; done: number[] } {
  const kept = done.filter((at) => distance <= at + BUZZ_REARM_METERS)
  const buzz = BUZZ_AT_METERS.filter((at) => distance <= at && at >= accuracy && !kept.includes(at))
  return { buzz, done: [...kept, ...buzz] }
}

/** Beam width on screen: about 90 px at 10 m, thinning to 20 px at 200 m (and no further). */
export function beamWidth(distance: number): number {
  const near = 10
  const far = 200
  if (distance <= near) return 90
  if (distance >= far) return 20
  const share = Math.log(distance / near) / Math.log(far / near)
  return Math.round(90 - share * 70)
}

/** How high the phone is held above the ground, for where a thing on the ground shows up. */
const EYE_HEIGHT_METERS = 1.4

/**
 * How high the back camera looks, on the scale of `beta` held in portrait: 90 = at the horizon,
 * less = down, more = up. Unlike raw `beta` it stays right in landscape (beta near 0, gamma near 90)
 * and steady near upright.
 */
export function cameraElevation(beta: number, gamma: number): number {
  const sine = -Math.cos(toRadians(beta)) * Math.cos(toRadians(gamma))
  return 90 + (Math.asin(Math.max(-1, Math.min(1, sine))) * 180) / Math.PI
}

/**
 * Where down the screen (0 = top, 1 = bottom) the ground under a target shows: the horizon line from
 * the camera's elevation (see `cameraElevation`; null counts as level), then a little below it, as
 * much as a point on the ground that far away sits below eye level. Kept off the very top and off
 * the panel at the bottom.
 */
export function groundY(elevation: number | null, distance: number, halfVerticalDegrees: number): number {
  const lookUp = (elevation ?? 90) - 90
  const belowEye = (Math.atan(EYE_HEIGHT_METERS / Math.max(1, distance)) * 180) / Math.PI
  const angle = Math.max(-80, Math.min(80, belowEye + lookUp))
  const y = 0.5 + (0.5 * Math.tan(toRadians(angle))) / Math.tan(toRadians(halfVerticalDegrees))
  return Math.max(0.14, Math.min(0.56, y))
}

/** How long a "mai aproape / mai departe" cue stays on screen. */
const CUE_SHOW_MS = 2800
/** The "in reach" buzz comes at most this often: GPS jitter at the edge of the radius flips in and out. */
export const REACH_BUZZ_GAP_MS = 15_000

/** Whether coming in reach at `now` earns a buzz, given when the last one was (null: never). */
export function reachBuzzDue(lastAt: number | null, now: number): boolean {
  return lastAt === null || now - lastAt > REACH_BUZZ_GAP_MS
}

/**
 * The cues of the walk towards one target. The cue says "closer" or "farther" once the distance has
 * changed by 5 m (more when GPS is coarse); the phone buzzes at 20, 10 and 5 m (not below the GPS
 * accuracy) and when the target comes in reach (at most every 15 s). Starting over when the target
 * changes.
 */
export function useApproachCues(targetId: string | null, distance: number | null, accuracy: number, inReach: boolean): Cue | null {
  // The sequence number restarts the fade when the same cue comes again.
  const [shown, setShown] = useState<{ cue: Cue; seq: number } | null>(null)
  const walk = useRef<{ id: string | null; anchor: number | null; buzzed: number[]; inReach: boolean; reachBuzzAt: number | null }>({
    id: null,
    anchor: null,
    buzzed: [],
    inReach: false,
    reachBuzzAt: null,
  })

  useEffect(() => {
    const now = walk.current
    if (now.id !== targetId) {
      // A new target: no cue and no buzz for the jump in distance that comes with switching.
      walk.current = {
        id: targetId,
        anchor: distance,
        buzzed: distance === null ? [] : crossedBuzzes([], distance, accuracy).done,
        inReach,
        reachBuzzAt: now.reachBuzzAt,
      }
      setShown(null)
      return
    }
    if (inReach && !now.inReach) {
      const at = Date.now()
      if (reachBuzzDue(now.reachBuzzAt, at)) {
        now.reachBuzzAt = at
        navigator.vibrate?.([40, 50, 40])
      }
    }
    now.inReach = inReach
    if (distance === null || inReach) return
    const crossed = crossedBuzzes(now.buzzed, distance, accuracy)
    now.buzzed = crossed.done
    if (crossed.buzz.length > 0) navigator.vibrate?.(35)
    if (now.anchor === null) {
      now.anchor = distance
      return
    }
    const next = nextCue(now.anchor, distance, cueStep(accuracy))
    if (!next) return
    now.anchor = distance
    setShown((current) => ({ cue: next, seq: (current?.seq ?? 0) + 1 }))
  }, [targetId, distance, accuracy, inReach])

  // Each cue fades after a moment; a newer one starts its own moment.
  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => setShown(null), CUE_SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [shown])

  return shown?.cue ?? null
}
