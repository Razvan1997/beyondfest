import { HttpError, HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { useEffect, useRef, useState } from 'react'
import { clearSession, currentSession, type SessionKind } from '@/shared/session'

/**
 * The messages the server sends on /hubs/game: the mirror of IGameClient in the server's
 * Features/World/GameHub.cs. They carry no data; the client reads the snapshot again over REST.
 */
export const hubMessages = {
  worldChanged: 'WorldChanged',
  leaderboardChanged: 'LeaderboardChanged',
  questsChanged: 'QuestsChanged',
  duelsChanged: 'DuelsChanged',
  exchangeChanged: 'ExchangeChanged',
} as const

/** What to do when the server says something changed. Every handler also runs after each (re)connection. */
export type HubHandlers = {
  /** What participants can see on the map has changed. */
  worldChanged?: () => void
  /** Somebody's wealth changed: the leaderboard and the organizer's counters are out of date. */
  leaderboardChanged?: () => void
  /** A quest was published or closed, or somebody accepted or finished one. */
  questsChanged?: () => void
  /** A duel this participant takes part in changed. Sent only to its two participants. */
  duelsChanged?: () => void
  /** An exchange for prizes changed. A participant gets it only for their own; the organizer for every one at the festival. */
  exchangeChanged?: () => void
}

export type LiveState = 'connecting' | 'live' | 'offline'

const RETRY_MS = 3000

function isUnauthorized(error: unknown): boolean {
  if (error instanceof HttpError) return error.statusCode === 401
  return error instanceof Error && error.message.includes("'401'")
}

/** The single-message form of {@link useGameHub}: only the published world is watched. */
export function useWorldChanged(kind: SessionKind, onChanged: () => void): LiveState {
  return useGameHub(kind, { worldChanged: onChanged })
}

/**
 * Keeps a live connection to the game hub for the saved session and calls the matching handler when
 * the server announces a change, and every handler again after each (re)connection, to catch up on
 * what was missed.
 */
export function useGameHub(kind: SessionKind, handlers: HubHandlers): LiveState {
  const [state, setState] = useState<LiveState>('connecting')
  const current = useRef(handlers)
  useEffect(() => {
    current.current = handlers
  })

  useEffect(() => {
    let stopped = false
    let retry: number | undefined

    const connection = new HubConnectionBuilder()
      .withUrl('/hubs/game', {
        accessTokenFactory: () => currentSession(kind)?.token ?? '',
        // ngrok's free tier answers requests without this header with an interstitial page.
        headers: { 'ngrok-skip-browser-warning': '1' },
      })
      .withAutomaticReconnect([0, 1000, 2000, 5000, 5000])
      .configureLogging(LogLevel.Warning)
      .build()

    const catchUp = () => {
      current.current.worldChanged?.()
      current.current.leaderboardChanged?.()
      current.current.questsChanged?.()
      current.current.duelsChanged?.()
      current.current.exchangeChanged?.()
    }

    connection.on(hubMessages.worldChanged, () => current.current.worldChanged?.())
    connection.on(hubMessages.leaderboardChanged, () => current.current.leaderboardChanged?.())
    connection.on(hubMessages.questsChanged, () => current.current.questsChanged?.())
    connection.on(hubMessages.duelsChanged, () => current.current.duelsChanged?.())
    connection.on(hubMessages.exchangeChanged, () => current.current.exchangeChanged?.())
    connection.onreconnecting(() => setState('connecting'))
    connection.onreconnected(() => {
      setState('live')
      catchUp()
    })
    connection.onclose(() => {
      if (stopped) return
      setState('offline')
      retry = window.setTimeout(start, RETRY_MS)
    })

    async function start() {
      if (stopped) return
      try {
        await connection.start()
        if (stopped) return
        setState('live')
        catchUp()
      } catch (error) {
        if (stopped) return
        if (isUnauthorized(error)) {
          // The server no longer accepts this session: back to the sign-in screen.
          clearSession(kind)
          return
        }
        setState('offline')
        retry = window.setTimeout(start, RETRY_MS)
      }
    }

    void start()
    return () => {
      stopped = true
      window.clearTimeout(retry)
      void connection.stop()
    }
  }, [kind])

  return state
}
