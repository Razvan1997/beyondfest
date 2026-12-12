import { HttpError, HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { useEffect, useRef, useState } from 'react'
import { clearSession, currentSession, type SessionKind } from '@/shared/session'

/**
 * The messages the server sends on /hubs/game: the mirror of IGameClient in the server's
 * Features/World/GameHub.cs. They carry no data; the client reads the snapshot again over REST.
 */
export const hubMessages = {
  worldChanged: 'WorldChanged',
} as const

export type LiveState = 'connecting' | 'live' | 'offline'

const RETRY_MS = 3000

function isUnauthorized(error: unknown): boolean {
  if (error instanceof HttpError) return error.statusCode === 401
  return error instanceof Error && error.message.includes("'401'")
}

/**
 * Keeps a live connection to the game hub for the saved session and calls `onChanged` when
 * the published world changes, and again after every (re)connection, to catch up on what was missed.
 */
export function useWorldChanged(kind: SessionKind, onChanged: () => void): LiveState {
  const [state, setState] = useState<LiveState>('connecting')
  const handler = useRef(onChanged)
  useEffect(() => {
    handler.current = onChanged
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

    connection.on(hubMessages.worldChanged, () => handler.current())
    connection.onreconnecting(() => setState('connecting'))
    connection.onreconnected(() => {
      setState('live')
      handler.current()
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
        handler.current()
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
