import { useSyncExternalStore } from 'react'

// The occlusion's switches and what the AR screen shows about it. Kept apart from occlusion.tsx so the
// camera screen can read it without loading three.js.
//
// Switches, kept for the tab like "?fara-ar": "?fara-ocluzie" turns it off, "?cu-ocluzie" back on;
// "?ocluzie-test" paints the measured depth over the camera (red near, blue far), to check on the phone that
// it matches what is really there; "?fara-ocluzie-test" stops that.

function readSwitch(on: string, off: string, key: string): boolean {
  if (typeof window === 'undefined') return false
  const query = new URLSearchParams(window.location.search)
  try {
    if (query.has(on)) sessionStorage.setItem(key, '1')
    if (query.has(off)) sessionStorage.removeItem(key)
    return sessionStorage.getItem(key) === '1'
  } catch {
    return query.has(on)
  }
}

/** Off for this tab with "?fara-ocluzie" (or after the phone refused AR with it once). */
export const OCCLUSION_WANTED = !readSwitch('fara-ocluzie', 'cu-ocluzie', 'bf-fara-ocluzie')
/** "?ocluzie-test": the depth is painted over the camera. */
export const OCCLUSION_TEST = readSwitch('ocluzie-test', 'fara-ocluzie-test', 'bf-ocluzie-test')

/** The phone refused the request with depth: the next AR in this tab starts without it. */
export function forgetOcclusion() {
  try {
    sessionStorage.setItem('bf-fara-ocluzie', '1')
  } catch {
    // Nothing to keep it in: this page load still drops it (the caller clears the request).
  }
}

// What the AR screen says about it: off (switched off), unsupported (AR started without depth),
// waiting (granted, no depth yet), on. objectHidden: the object's middle has had something real in front of
// it for a moment (the screen then tells the player to step aside).
export type OcclusionState = { status: 'off' | 'unsupported' | 'waiting' | 'on'; objectHidden: boolean }
let current: OcclusionState = { status: OCCLUSION_WANTED ? 'waiting' : 'off', objectHidden: false }
const listeners = new Set<() => void>()
export function setOcclusion(next: Partial<OcclusionState>) {
  const merged = { ...current, ...next }
  if (merged.status === current.status && merged.objectHidden === current.objectHidden) return
  current = merged
  listeners.forEach((listener) => listener())
}
export function useOcclusion(): OcclusionState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}

