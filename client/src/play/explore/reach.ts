/**
 * The "close enough" rule of the camera screen, on top of the server's GPS radius.
 *
 * The server decides whether a claim or an accepted mission is allowed at all, from the GPS radius
 * of the resource. This file adds the owner's rule for the hand-held moment: the object is opened,
 * picked up or talked to from about 1-2 m, measured by the phone's AR tracking (the distance from the
 * phone to the object standing on the floor). It is a rule of the interface: nothing measured here
 * is ever sent to the server.
 *
 * Without an AR session there is nothing that can measure 1-2 m (GPS is 5-50 m off), so the GPS
 * radius stays the only rule and the screen says so.
 */

/** At or under this distance from the object, measured in AR, the action is allowed. */
export const NEAR_ENTER_METERS = 2.0
/** Once allowed, it is taken back only past this distance, so it does not flicker at the edge. */
export const NEAR_LEAVE_METERS = 2.4
/** The distance on screen is updated only when it has changed by this much. */
export const SHOWN_STEP_METERS = 0.2

/**
 * The object shows on the camera only from this close (owner, 12 Dec): further away the participant
 * gets only the arrows, never where it stands. Measured in AR, and with the demo location, exactly.
 */
export const REVEAL_METERS = 5
/** Once shown, it hides again only past this, so it does not blink at the edge. */
export const REVEAL_LEAVE_METERS = 6.5
/**
 * On real GPS, which is metres off, the threshold grows with the reading's accuracy up to this:
 * a phone reading ±12 m may never show 5 m while standing on the spot, and then it would never appear.
 */
export const REVEAL_GPS_MAX_METERS = 15

/** How close the camera view shows the object, from the position's accuracy (see above). */
export function revealLimit(accuracyMeters: number, isDemo: boolean): number {
  return isDemo ? REVEAL_METERS : Math.max(REVEAL_METERS, Math.min(accuracyMeters, REVEAL_GPS_MAX_METERS))
}

/** The reveal rule with its margin: `wasShown` is the answer on screen now. */
export function nextRevealed(distance: number, wasShown: boolean, limit = REVEAL_METERS): boolean {
  return distance <= (wasShown ? limit + (REVEAL_LEAVE_METERS - REVEAL_METERS) : limit)
}

/**
 * What the AR session measured: the horizontal distance from the phone to the object, whether it is
 * close enough to act (2 m) and whether it is close enough to be drawn at all (5 m).
 */
export type Reach = { distance: number; near: boolean; revealed: boolean }

/** The rule with its margin: `wasNear` is the answer on screen now. */
export function nextNear(distance: number, wasNear: boolean): boolean {
  return distance <= (wasNear ? NEAR_LEAVE_METERS : NEAR_ENTER_METERS)
}

/** True when what is on screen must change: the answer flipped, or the distance moved by a step. */
export function worthTelling(next: Reach, shown: Reach | null): boolean {
  return shown === null || next.near !== shown.near || next.revealed !== shown.revealed || Math.abs(next.distance - shown.distance) >= SHOWN_STEP_METERS
}

/** Distance on the floor between two points of the AR scene, ignoring height (metres). */
export function floorDistance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

/** "~3,4 m": one decimal, the Romanian way. */
export function formatNear(meters: number, round: 'nearest' | 'up' = 'nearest'): string {
  // 'up' for a distance still too far: 2.04 m reads "~2,1 m", never "~2,0 m" next to "from 2 m".
  const shown = round === 'up' ? Math.ceil(meters * 10 - 1e-9) / 10 : meters
  return `~${shown.toLocaleString('ro-RO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`
}

/**
 * Which rule decides on this screen right now.
 * - `measured`: an AR session runs; `distance` is null until the object stands on the floor.
 * - `start-ar`: the phone has AR, the camera view does not measure: the action waits for AR.
 * - `gps`: no AR to measure with; the GPS radius alone decides. `why` says why, for an honest line.
 */
export type CloseGate =
  | { kind: 'measured'; near: boolean; distance: number | null }
  | { kind: 'start-ar' }
  | { kind: 'gps'; why: 'no-ar' | 'ar-failed' | 'ar-off' }

export function gateAllows(gate: CloseGate): boolean {
  return gate.kind === 'gps' || (gate.kind === 'measured' && gate.near)
}

/** The one line that tells the participant which rule decides and where they stand with it. */
export function gateLine(gate: CloseGate, target: 'object' | 'character' | 'pickup'): string {
  const thing = target === 'character' ? 'personajul' : 'obiectul'
  const act = target === 'character' ? 'vorbești' : target === 'pickup' ? 'le iei' : 'deschizi'
  switch (gate.kind) {
    case 'measured':
      if (gate.distance === null) return `Așază ${thing} pe podea, apoi apropie-te la 2 m.`
      if (gate.near) return target === 'character' ? 'Ești aproape. Vorbește cu personajul.' : 'Ești aproape. Atinge obiectul.'
      return `Apropie-te: ${formatNear(gate.distance, 'up')} (de la 2 m ${act}).`
    case 'start-ar':
      return target === 'character' ? 'Vorbești cu personajul în AR, de la 1–2 m.' : target === 'pickup' ? 'Le iei în AR, de la 1–2 m.' : 'Se deschide în AR, de la 1–2 m.'
    case 'gps':
      if (gate.why === 'no-ar') return `Fără AR pe acest telefon: ${act} când GPS-ul te arată aproape.`
      if (gate.why === 'ar-failed') return `AR n-a mers aici: ${act} când GPS-ul te arată aproape.`
      return `Ești în raza GPS: ${act} de aici.`
  }
}
