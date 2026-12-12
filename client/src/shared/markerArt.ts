import { useEffect, useSyncExternalStore } from 'react'

/**
 * The small pictures drawn on maps (`/models/markers/<key>.png`: the megaphone of an announcement,
 * a stage, a partner's stand…). A picture may not exist yet, so each one is asked for once and a
 * map draws it only after it has loaded; until then, and when it is missing, the map draws its own
 * simple shape. Nobody ever sees a broken image.
 */
const state = new Map<string, 'loading' | 'ok' | 'missing'>()
const listeners = new Set<() => void>()

export function markerArtUrl(key: string): string {
  return `/models/markers/${encodeURIComponent(key)}.png`
}

function ask(key: string) {
  if (state.has(key)) return
  state.set(key, 'loading')
  const settle = (result: 'ok' | 'missing') => () => {
    state.set(key, result)
    listeners.forEach((listener) => listener())
  }
  const image = new Image()
  image.onload = settle('ok')
  image.onerror = settle('missing')
  image.src = markerArtUrl(key)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True once the picture is known to exist. False while it loads and when there is none. */
export function useMarkerArt(key: string): boolean {
  useEffect(() => ask(key), [key])
  return useSyncExternalStore(subscribe, () => state.get(key) === 'ok')
}
