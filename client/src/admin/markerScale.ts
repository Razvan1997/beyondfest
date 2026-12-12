const STORAGE_KEY = 'bf.admin.marker-scale'
export const MARKER_SCALE_MIN = 0.5
export const MARKER_SCALE_MAX = 1.6

export function clampScale(value: number): number {
  return Math.min(MARKER_SCALE_MAX, Math.max(MARKER_SCALE_MIN, value))
}

/** The size of the objects on the organizer's map that was last chosen on this device, 1 when none. */
export function readMarkerScale(): number {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(stored) && stored > 0 ? clampScale(stored) : 1
  } catch {
    return 1
  }
}

export function saveMarkerScale(value: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(value))
  } catch {
    // Private mode: the size simply is not remembered.
  }
}
