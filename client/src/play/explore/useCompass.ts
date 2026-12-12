import { useCallback, useEffect, useState } from 'react'

export type CompassState = 'waiting' | 'needs-permission' | 'on' | 'unavailable'

export type Compass = {
  /** Where the back of the phone (its camera) points: 0 = north, 90 = east. Null until known. */
  heading: number | null
  state: CompassState
  /** Asks for the motion sensors where the browser wants a tap for it (iPhone). */
  enable: () => void
}

type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number }
type PermissionGate = { requestPermission?: () => Promise<'granted' | 'denied'> }

const toRadians = (degrees: number) => (degrees * Math.PI) / 180
/** Share of each new reading that goes into the shown heading: low, because phone compasses jitter. */
const SMOOTHING = 0.15

/** The shortest way from one angle to another, within -180..180. */
function shortest(delta: number): number {
  return ((((delta % 360) + 540) % 360) - 180)
}

/**
 * The compass direction the back camera looks at, from the device's absolute orientation.
 * It takes the vector that comes out of the back of the phone and reads its direction on the
 * ground, so it holds while the phone is held up like a camera. When the phone lies almost
 * flat that vector points at the floor, and the direction of the phone's top edge is used.
 */
export function cameraHeading(alpha: number, beta: number | null, gamma: number | null): number {
  const x = toRadians(beta ?? 0)
  const y = toRadians(gamma ?? 0)
  const z = toRadians(alpha)
  const east = -Math.cos(z) * Math.sin(y) - Math.sin(z) * Math.sin(x) * Math.cos(y)
  const north = -Math.sin(z) * Math.sin(y) + Math.cos(z) * Math.sin(x) * Math.cos(y)
  if (Math.hypot(east, north) < 0.3) return (360 - alpha + 360) % 360
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360
}

/**
 * The phone's compass, for the direction signs. It only works on a phone; a browser without the
 * sensor reports "unavailable" after a short wait, and the screen then shows distances only.
 */
export function useCompass(): Compass {
  const supported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window
  const gate = supported ? (window.DeviceOrientationEvent as unknown as PermissionGate) : null
  const needsTap = typeof gate?.requestPermission === 'function'
  const [state, setState] = useState<CompassState>(!supported ? 'unavailable' : needsTap ? 'needs-permission' : 'waiting')
  // Raised when the permission is answered: listen again and wait again for a first reading.
  const [round, setRound] = useState(0)
  const [heading, setHeading] = useState<number | null>(null)

  // The listeners are always on: where no permission is needed, readings simply start to arrive.
  useEffect(() => {
    if (!supported) return
    // Smoothed as a direction (sine and cosine), so 359 and 1 average to 0 and not to 180.
    let east = 0
    let north = 0
    let started = false
    let shown: number | null = null
    let shownAt = 0
    let absoluteSeen = false

    const accept = (raw: number) => {
      const angle = toRadians(raw)
      if (!started) {
        east = Math.sin(angle)
        north = Math.cos(angle)
        started = true
      } else {
        east += (Math.sin(angle) - east) * SMOOTHING
        north += (Math.cos(angle) - north) * SMOOTHING
      }
      // The sensor fires up to 60 times a second; the screen follows at most 10 times a second.
      const now = performance.now()
      if (shown !== null && now - shownAt < 100) return
      const smoothed = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360
      if (shown !== null && Math.abs(shortest(smoothed - shown)) < 2) return
      shown = smoothed
      shownAt = now
      setHeading(Math.round(smoothed) % 360)
      setState('on')
    }

    const onAbsolute = (event: DeviceOrientationEvent) => {
      if (event.alpha === null) return
      absoluteSeen = true
      accept(cameraHeading(event.alpha, event.beta, event.gamma))
    }

    const onOrientation = (event: CompassEvent) => {
      // Safari gives the compass heading directly.
      if (typeof event.webkitCompassHeading === 'number') {
        // A negative accuracy means the compass is not calibrated: the reading is not usable.
        if (event.webkitCompassHeading >= 0 && (event.webkitCompassAccuracy ?? 0) >= 0) accept(event.webkitCompassHeading)
      } else if (!absoluteSeen && event.absolute && event.alpha !== null) {
        accept(cameraHeading(event.alpha, event.beta, event.gamma))
      }
    }

    window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener)
    window.addEventListener('deviceorientation', onOrientation as EventListener)
    // Where no tap is needed, or once the tap was answered: no reading within 3 seconds means no compass.
    const giveUp =
      !needsTap || round > 0 ? window.setTimeout(() => setState((current) => (current === 'on' ? current : 'unavailable')), 3000) : 0
    return () => {
      window.clearTimeout(giveUp)
      window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener)
      window.removeEventListener('deviceorientation', onOrientation as EventListener)
    }
  }, [supported, needsTap, round])

  const enable = useCallback(() => {
    if (!gate?.requestPermission) return
    const unlessOn = (next: CompassState) => setState((current) => (current === 'on' ? current : next))
    unlessOn('waiting')
    // Called straight from the tap, before anything is awaited: the browser asks for that.
    gate.requestPermission().then(
      (answer) => {
        if (answer === 'granted') setRound((current) => current + 1)
        else unlessOn('unavailable')
      },
      () => unlessOn('unavailable'),
    )
  }, [gate])

  return { heading, state, enable }
}
