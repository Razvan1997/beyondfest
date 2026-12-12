import { useSyncExternalStore } from 'react'
import { ApiRequestError } from '@/api/client'

/** A participant and the organizer can be signed in on the same browser, independently. */
export type SessionKind = 'player' | 'admin'

export type Session = { token: string; expiresUtc: string }

const storageKeys: Record<SessionKind, string> = { player: 'bf.session.player', admin: 'bf.session.admin' }
const listeners = new Set<() => void>()
const cache = new Map<SessionKind, { raw: string | null; session: Session | null }>()

function readRaw(kind: SessionKind): string | null {
  try {
    return window.localStorage.getItem(storageKeys[kind])
  } catch {
    return null
  }
}

/** The saved session, or null when there is none or it has expired. */
export function currentSession(kind: SessionKind): Session | null {
  const raw = readRaw(kind)
  const cached = cache.get(kind)
  if (cached && cached.raw === raw) return cached.session

  let session: Session | null = null
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<Session>
      if (typeof parsed.token === 'string' && typeof parsed.expiresUtc === 'string' && Date.parse(parsed.expiresUtc) > Date.now()) {
        session = { token: parsed.token, expiresUtc: parsed.expiresUtc }
      }
    } catch {
      session = null
    }
  }

  cache.set(kind, { raw, session })
  return session
}

export function saveSession(kind: SessionKind, session: Session): void {
  try {
    window.localStorage.setItem(storageKeys[kind], JSON.stringify(session))
  } catch {
    // Storage can be unavailable (private mode): the session then lasts until the page is closed.
    cache.set(kind, { raw: readRaw(kind), session })
  }
  listeners.forEach((listener) => listener())
}

export function clearSession(kind: SessionKind): void {
  try {
    window.localStorage.removeItem(storageKeys[kind])
  } catch {
    // Nothing to remove.
  }
  cache.delete(kind)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** The saved session, re-rendering when it is saved or cleared (also from another tab). */
export function useSession(kind: SessionKind): Session | null {
  return useSyncExternalStore(subscribe, () => currentSession(kind))
}

/**
 * Runs a request with the saved session. When the server no longer accepts the session
 * (expired, or the demo data was recreated), it is dropped and the sign-in screen comes back.
 */
export async function withSession<T>(kind: SessionKind, call: (token: string) => Promise<T>): Promise<T> {
  const session = currentSession(kind)
  if (!session) throw new ApiRequestError(401, null)
  try {
    return await call(session.token)
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) clearSession(kind)
    throw error
  }
}
