import { useEffect, useState } from 'react'

/**
 * Development only: `?xr-emulate` on a local dev server lets the desktop browser pretend to be an AR
 * device, to try the floor mode without a phone. Never in a build, and labelled on screen when on.
 */
export const XR_EMULATED =
  import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('xr-emulate')

/**
 * True when this browser can start an AR session with spatial tracking (WebXR `immersive-ar`).
 * It asks the browser itself; nothing is assumed from the kind of phone.
 */
export function useArSupport(): boolean {
  // The emulator replaces the browser's WebXR only once the 3D part loads: in development, trust the flag.
  const [supported, setSupported] = useState(XR_EMULATED)

  useEffect(() => {
    if (XR_EMULATED || !window.isSecureContext || !navigator.xr) return
    let cancelled = false
    navigator.xr.isSessionSupported('immersive-ar').then(
      (answer) => {
        if (!cancelled) setSupported(answer)
      },
      () => {
        // A browser that cannot answer has no AR to offer.
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  return supported
}
