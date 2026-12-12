import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Festival, LatLng, PlayerPosition } from '@/shared/world'

const DEMO_KEY = 'bf.demo-position'
/** A demo position is chosen on the map, not measured: it reports a small fixed accuracy. */
const DEMO_ACCURACY_METERS = 5
const EARTH_RADIUS_METERS = 6_371_000
const METERS_PER_DEGREE_LAT = 111_320

export type GpsState = 'off' | 'asking' | 'on' | 'denied' | 'unavailable' | 'unsupported'

/** Where the participant is, and how the interface can change that. */
export type PlayerLocation = {
  /** The position sent with an action: the demo one when it is set, otherwise the GPS reading. */
  position: PlayerPosition | null
  gps: GpsState
  /** True when the GPS reading is outside the festival's outline. */
  gpsOutside: boolean
  /** True while a demo position replaces the GPS. The interface must say so. */
  demoOn: boolean
  /** Asks the browser for the position. Call it from a tap. */
  startGps: () => void
  /** Sets the labelled demo position, or clears it with null. */
  setDemo: (point: LatLng | null) => void
}

/** Distance for the interface only ("~40 m"). The server measures again when it decides. */
export function distanceMeters(from: LatLng, to: LatLng): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = radians(to.lat - from.lat)
  const dLng = radians(to.lng - from.lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Ray casting, for the interface only. */
export function isInside(point: LatLng, polygon: LatLng[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.lat > point.lat !== b.lat > point.lat && point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng) {
      inside = !inside
    }
  }
  return inside
}

/** A point a few metres south of a resource: where "go there" puts the demo position. */
export function nextTo(target: LatLng, metres = 4): LatLng {
  return { lat: target.lat - metres / METERS_PER_DEGREE_LAT, lng: target.lng }
}

/** A demo position and the festival centre it was chosen against (null when saved by an older version). */
type DemoPoint = { point: LatLng; center: LatLng | null }

function readDemo(): DemoPoint | null {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(DEMO_KEY) ?? 'null')
    if (typeof saved === 'object' && saved !== null && 'lat' in saved && 'lng' in saved) {
      const { lat, lng, centerLat, centerLng } = saved as { lat: unknown; lng: unknown; centerLat?: unknown; centerLng?: unknown }
      if (typeof lat === 'number' && typeof lng === 'number') {
        const center = typeof centerLat === 'number' && typeof centerLng === 'number' ? { lat: centerLat, lng: centerLng } : null
        return { point: { lat, lng }, center }
      }
    }
  } catch {
    // Nothing usable saved.
  }
  return null
}

/**
 * The same place seen from the festival's new centre: when the organizer brings the festival
 * somewhere else, a demo position moves with it, as the server moves everything placed (same
 * metres east and north of the centre). Without this the participant would be left behind,
 * hundreds of kilometres away from every chest.
 */
export function carriedAlong(point: LatLng, from: LatLng, to: LatLng): LatLng {
  if (Math.abs(from.lat - to.lat) < 1e-9 && Math.abs(from.lng - to.lng) < 1e-9) return point
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const degrees = (value: number) => (value * 180) / Math.PI
  const east = radians(point.lng - from.lng) * EARTH_RADIUS_METERS * Math.cos(radians(from.lat))
  const north = radians(point.lat - from.lat) * EARTH_RADIUS_METERS
  return {
    lat: to.lat + degrees(north / EARTH_RADIUS_METERS),
    lng: to.lng + degrees(east / (EARTH_RADIUS_METERS * Math.cos(radians(to.lat)))),
  }
}

/**
 * The participant's position while the game screen is open. The GPS reading lives only in memory
 * and is never saved; the demo position is a point the participant chose on the map, kept for the
 * browser tab so a reload does not lose it.
 */
/** A reading rougher than this, and twice as rough as the last one kept, is skipped for a while. */
const ROUGH_FIX_METERS = 25
/** How long a fine reading holds against rough ones; after that the rough one is taken. */
const ROUGH_HOLD_MS = 12_000

export function usePlayerLocation(festival: Festival | undefined): PlayerLocation {
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator
  const [gps, setGps] = useState<GpsState>(supported ? 'off' : 'unsupported')
  const [watching, setWatching] = useState(false)
  const [reading, setReading] = useState<PlayerPosition | null>(null)
  const [demoSaved, setDemoPoint] = useState<DemoPoint | null>(readDemo)
  const center = festival?.center
  // The centre a new demo position is saved against, read at the moment it is chosen.
  const centerNow = useRef(center)
  centerNow.current = center
  const demo = useMemo(
    () => (demoSaved && demoSaved.center && center ? carriedAlong(demoSaved.point, demoSaved.center, center) : (demoSaved?.point ?? null)),
    [demoSaved, center],
  )

  // Starts by itself only where the browser was already allowed: no prompt without a tap.
  useEffect(() => {
    if (!supported || !navigator.permissions) return
    let cancelled = false
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (!cancelled && status.state === 'granted') {
          setGps('asking')
          setWatching(true)
        }
      })
      .catch(() => {
        // Some browsers do not answer this question; the tap still works.
      })
    return () => {
      cancelled = true
    }
  }, [supported])

  // The last reading kept: a much rougher one right after it is skipped (see below).
  const kept = useRef<{ at: number; accuracy: number } | null>(null)

  useEffect(() => {
    if (!watching || !supported) return
    const watch = navigator.geolocation.watchPosition(
      (found) => {
        setGps('on')
        // Indoors the phone mixes fine GPS fixes with rough Wi-Fi or cell ones (±40 m and more): a rough
        // one right after a fine one would throw the position about and hide the arrows for a moment.
        // It is skipped, unless nothing better has come for a while.
        const now = Date.now()
        const accuracy = found.coords.accuracy
        const last = kept.current
        if (last && now - last.at < ROUGH_HOLD_MS && accuracy > Math.max(ROUGH_FIX_METERS, last.accuracy * 2)) return
        kept.current = { at: now, accuracy }
        setReading({
          lat: found.coords.latitude,
          lng: found.coords.longitude,
          accuracyMeters: found.coords.accuracy,
          isDemo: false,
          heading: typeof found.coords.heading === 'number' && Number.isFinite(found.coords.heading) ? found.coords.heading : null,
        })
      },
      (failure) => setGps(failure.code === failure.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      // A fresh reading every time: an old one held back for seconds makes the distance stand still while walking.
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    )
    return () => navigator.geolocation.clearWatch(watch)
  }, [watching, supported])

  const startGps = useCallback(() => {
    if (!supported) return
    setGps((current) => (current === 'on' ? current : 'asking'))
    setWatching(true)
  }, [supported])

  const setDemo = useCallback((point: LatLng | null) => {
    const against = centerNow.current ?? null
    setDemoPoint(point ? { point, center: against } : null)
    try {
      if (point) {
        const saved = against ? { ...point, centerLat: against.lat, centerLng: against.lng } : point
        window.sessionStorage.setItem(DEMO_KEY, JSON.stringify(saved))
      } else window.sessionStorage.removeItem(DEMO_KEY)
    } catch {
      // Private mode: the demo position simply does not survive a reload.
    }
  }, [])

  // A demo position saved before positions remembered their centre: it is taken as chosen against
  // the festival as it is now, so a later move carries it along.
  useEffect(() => {
    if (demoSaved && !demoSaved.center && center) setDemo(demoSaved.point)
  }, [demoSaved, center, setDemo])

  return useMemo(() => {
    const position: PlayerPosition | null = demo
      ? { lat: demo.lat, lng: demo.lng, accuracyMeters: DEMO_ACCURACY_METERS, isDemo: true, heading: null }
      : reading
    return {
      position,
      gps,
      gpsOutside: reading !== null && festival !== undefined && !isInside(reading, festival.perimeter),
      demoOn: demo !== null,
      startGps,
      setDemo,
    }
  }, [demo, reading, gps, festival, startGps, setDemo])
}
