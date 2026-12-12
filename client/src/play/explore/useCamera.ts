import { useCallback, useEffect, useRef, useState } from 'react'
import { reportClientEvent } from '@/shared/clientLog'

export type CameraState = 'idle' | 'asking' | 'on' | 'denied' | 'unavailable' | 'unsupported'

export type Camera = {
  state: CameraState
  /** Put it on the <video> element that shows the camera. */
  attach: (video: HTMLVideoElement | null) => void
  /** Asks for the back camera. Call it from a tap. */
  start: () => void
  /**
   * Lets go of the camera at once, in the same tap that starts an AR session (the two cannot hold
   * it together), and takes it back when called with false.
   */
  setReleased: (released: boolean) => void
}

/** Right after an AR session the camera can stay busy for a moment: tries again after these waits. */
const RETRY_MS = [400, 800, 1600]

function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop())
}

/**
 * The phone's back camera as a live picture behind the HUD. Nothing is recorded or sent anywhere:
 * the stream only feeds a video element, and it is stopped when the screen closes, goes to the
 * background or hands the camera to an AR session.
 */
export function useCamera(): Camera {
  const supported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
  const [state, setState] = useState<CameraState>(supported ? 'idle' : 'unsupported')
  const [wanted, setWanted] = useState(false)
  const [released, setReleasedState] = useState(false)
  // Bumped by a tap on "Pornește camera" after a failure, so the camera is asked for again.
  const [round, setRound] = useState(0)
  const video = useRef<HTMLVideoElement | null>(null)
  const stream = useRef<MediaStream | null>(null)

  const show = useCallback(() => {
    const element = video.current
    if (!element || element.srcObject === stream.current) return
    // Set on the element itself: as attributes they are not always applied before the first frame.
    element.muted = true
    element.playsInline = true
    element.srcObject = stream.current
    // A muted inline video may play without a tap; a refusal only leaves the first frame frozen.
    if (stream.current) void element.play().catch(() => {})
  }, [])

  const attach = useCallback(
    (element: HTMLVideoElement | null) => {
      video.current = element
      show()
    },
    [show],
  )

  const close = useCallback(() => {
    stopTracks(stream.current)
    stream.current = null
    if (video.current) video.current.srcObject = null
  }, [])

  // Starts by itself only where the browser was already allowed: no prompt without a tap.
  useEffect(() => {
    if (!supported || !navigator.permissions) return
    let cancelled = false
    navigator.permissions
      .query({ name: 'camera' as PermissionName })
      .then((status) => {
        if (!cancelled && status.state === 'granted') setWanted(true)
      })
      .catch(() => {
        // Some browsers do not answer for the camera; the tap still works.
      })
    return () => {
      cancelled = true
    }
  }, [supported])

  useEffect(() => {
    if (!wanted || released || !supported) return
    let cancelled = false
    let retry = 0

    const open = (attempt: number) => {
      if (cancelled || stream.current) return
      setState((current) => (current === 'on' ? current : 'asking'))
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
        .then((found) => {
          if (cancelled) {
            stopTracks(found)
            return
          }
          stream.current = found
          show()
          setState('on')
        })
        .catch((reason: unknown) => {
          if (cancelled) return
          const name = reason instanceof DOMException ? reason.name : 'Error'
          // Busy (just handed back by an AR session) or interrupted: a few more tries, further apart.
          if ((name === 'NotReadableError' || name === 'AbortError') && attempt < RETRY_MS.length) {
            retry = window.setTimeout(() => open(attempt + 1), RETRY_MS[attempt])
            return
          }
          reportClientEvent('camera', 'getUserMedia failed', name)
          setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable')
        })
    }

    // In the background the camera is released; it comes back with the screen.
    const onVisibility = () => (document.hidden ? close() : open(0))

    open(0)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisibility)
      close()
    }
  }, [wanted, released, supported, show, close, round])

  const start = useCallback(() => {
    setWanted(true)
    setRound((current) => current + 1)
  }, [])

  const setReleased = useCallback(
    (next: boolean) => {
      // The tracks stop now, not on the next render: the AR session asks for the camera in this same tap.
      if (next) close()
      setReleasedState(next)
    },
    [close],
  )

  return { state, attach, start, setReleased }
}
