import { useEffect, useState } from 'react'

/**
 * True when this browser can start an AR session with spatial tracking (WebXR `immersive-ar`).
 * It asks the browser itself; nothing is assumed from the kind of phone.
 */
export function useArSupport(): boolean {
  const [supported, setSupported] = useState(false)

  useEffect(() => {
    if (!window.isSecureContext || !navigator.xr) return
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
