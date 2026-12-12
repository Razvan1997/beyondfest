import { useEffect, useRef, useSyncExternalStore } from 'react'
import { apiPost } from '@/api/client'
import { distanceMeters, type PlayerLocation } from '@/play/position'
import { withSession } from '@/shared/session'
import type { PlayerPosition } from '@/shared/world'

/**
 * While the app is open, the phone tells the server where it is: every 15 s, or sooner after 15 m,
 * never two within 4 s. The server keeps only the zone it falls in, for 90 s, so the organizer sees
 * how many festival-goers are in each zone (numbers only, never who or where exactly).
 */
const EVERY_MS = 15_000
const MOVED_METERS = 15
const MIN_GAP_MS = 4_000
const TICK_MS = 2_000

export function useCrowdReporter(location: PlayerLocation): void {
  const latest = useRef<PlayerPosition | null>(location.position)
  const sent = useRef<{ at: number; lat: number; lng: number } | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    latest.current = location.position
  }, [location.position])

  useEffect(() => {
    const tick = async () => {
      const position = latest.current
      if (!position || busy.current || document.visibilityState === 'hidden') return
      const now = Date.now()
      const last = sent.current
      const elapsed = last ? now - last.at : Number.POSITIVE_INFINITY
      const moved = last ? distanceMeters(last, position) : Number.POSITIVE_INFINITY
      if (elapsed < EVERY_MS && !(moved >= MOVED_METERS && elapsed >= MIN_GAP_MS)) return

      busy.current = true
      sent.current = { at: now, lat: position.lat, lng: position.lng }
      try {
        await withSession('player', (token) =>
          apiPost(
            '/api/crowd/here',
            { position: { lat: position.lat, lng: position.lng, accuracyMeters: position.accuracyMeters, isDemo: position.isDemo } },
            token,
          ),
        )
      } catch {
        // A weak signal or a lost connection: the next tick tries again.
      } finally {
        busy.current = false
      }
    }
    void tick()
    const timer = window.setInterval(() => void tick(), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])
}

/**
 * The newest announcement that appeared while the app was open: shown as a banner for a few seconds,
 * with a buzz, on whichever screen is up (the AR camera included). Those already there when the app
 * opened are not news. Shared by every screen, so one announcement buzzes once.
 */
type Fresh = { id: string; text: string }
const SHOWN_MS = 9_000
let seen: Set<string> | null = null
let current: Fresh | null = null
let hideTimer: number | undefined
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

export function noteAnnouncements(list: { id: string; text: string }[] | undefined): void {
  if (!list) return
  if (seen === null) {
    seen = new Set(list.map((announcement) => announcement.id))
    return
  }
  const fresh = list.filter((announcement) => !seen!.has(announcement.id))
  if (fresh.length === 0) return
  fresh.forEach((announcement) => seen!.add(announcement.id))
  const newest = fresh[fresh.length - 1]
  current = { id: newest.id, text: newest.text }
  navigator.vibrate?.([220, 90, 220])
  window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    current = null
    emit()
  }, SHOWN_MS)
  emit()
}

export function dismissFresh(): void {
  current = null
  emit()
}

export function useFreshAnnouncement(): Fresh | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
