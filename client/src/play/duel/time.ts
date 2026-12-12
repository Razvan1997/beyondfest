import { useEffect, useState } from 'react'

/**
 * Milliseconds left until a moment (a `Date.now()` value), ticking a few times a second; zero
 * without one. The moment comes from the server's own count ("this many milliseconds are left"),
 * so the participant's clock being wrong does not matter.
 */
export function useMsLeft(until: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === null) return
    const tick = () => setNow(Date.now())
    const first = window.setTimeout(tick, 0)
    const id = window.setInterval(tick, 200)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [until])
  return until === null ? 0 : Math.max(0, until - now)
}
