import { useEffect, useRef, useState } from 'react'
import { cameraProblem } from '@/admin/exchange/adminExchange'
import { PrimaryButton } from '@/shared/ui'

type Detected = { rawValue: string }
type Detector = { detect: (source: HTMLVideoElement) => Promise<Detected[]> }
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> }

type Reader = { engine: 'browser' | 'library'; read: (video: HTMLVideoElement) => Promise<string | null> }

/** The part of the picture's short side that the library reads: a little more than the frame drawn over it (68%). */
const FRAMED_PART = 0.74

/**
 * How QR codes are read from the camera picture: the browser's own detector where it exists
 * (Chrome on Android), otherwise a small library that is downloaded only then.
 */
async function makeReader(): Promise<Reader> {
  const BarcodeDetector = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector
  if (BarcodeDetector) {
    try {
      if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
        const detector = new BarcodeDetector({ formats: ['qr_code'] })
        return { engine: 'browser', read: async (video) => (await detector.detect(video))[0]?.rawValue ?? null }
      }
    } catch {
      // The detector is there but cannot be used: the library reads instead.
    }
  }

  const loaded = (await import('jsqr')) as unknown as { default: unknown }
  const inner = loaded.default as { default?: unknown }
  const jsQR = (typeof loaded.default === 'function' ? loaded.default : inner.default) as typeof import('jsqr').default
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  return {
    engine: 'library',
    read: async (video) => {
      const short = Math.min(video.videoWidth, video.videoHeight)
      if (!context || short === 0) return null
      // Only the framed middle of the picture, at the camera's own sharpness (at most 720 px across):
      // a code shown from arm's length still gets a few pixels for each of its squares.
      const crop = Math.round(short * FRAMED_PART)
      const side = Math.min(crop, 720)
      canvas.width = side
      canvas.height = side
      context.drawImage(video, (video.videoWidth - crop) / 2, (video.videoHeight - crop) / 2, crop, crop, 0, 0, side, side)
      return jsQR(context.getImageData(0, 0, side, side).data, side, side, { inversionAttempts: 'dontInvert' })?.data || null
    },
  }
}

/** What went wrong with the camera, in words, and whether trying again can help. */
type Problem = { text: string; retry: boolean }

const TRY_OR_TYPE = 'Încearcă din nou sau scrie codul de mână.'
const STREAM_ENDED: Problem = { text: `Camera s-a oprit. ${TRY_OR_TYPE}`, retry: true }
/** How long a started camera may show nothing before we say so. */
const NO_PICTURE_MS = 6000

/** Why the camera did not start, for the person at the stand. */
function startProblem(error: unknown): Problem {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return {
      text: 'Nu avem voie la cameră. Permite accesul la cameră pentru această pagină, apoi încearcă din nou, sau scrie codul de mână.',
      retry: true,
    }
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return { text: `Nu am găsit nicio cameră pe acest dispozitiv. ${TRY_OR_TYPE}`, retry: true }
  }
  return { text: `Camera nu a pornit: poate o folosește altă aplicație. ${TRY_OR_TYPE}`, retry: true }
}

/**
 * The stand's camera: shows the picture, reads QR codes from it and hands each text read to
 * `onText`. It keeps reading until it is closed, so a wrong code does not end the scan.
 *
 * The camera is asked for only as the result of a tap (the scan button, or "Încearcă din nou").
 * When it cannot start, gives no picture or stops, the picture is replaced by a sentence that says
 * so, with a way to try again and a way to type the code: never a black box.
 */
export function QrScanner({ onText, onClose, onType }: { onText: (text: string) => void; onClose: () => void; onType: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const handler = useRef(onText)
  const [attempt, setAttempt] = useState(0)
  const [problem, setProblem] = useState<Problem | null>(() => {
    const text = cameraProblem()
    return text ? { text, retry: false } : null
  })
  const [engine, setEngine] = useState<Reader['engine'] | null>(null)

  useEffect(() => {
    handler.current = onText
  }, [onText])

  useEffect(() => {
    if (cameraProblem()) return
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    let watchdog = 0

    const release = () => {
      stopped = true
      window.clearTimeout(timer)
      window.clearTimeout(watchdog)
      stream?.getTracks().forEach((track) => track.stop())
    }

    const fail = (next: Problem) => {
      if (stopped) return
      release()
      setProblem(next)
    }

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          // The back camera, sharp enough to read a small code; the browser gives the nearest it has.
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
      } catch (error) {
        fail(startProblem(error))
        return
      }

      const video = videoRef.current
      if (stopped || !video) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      const track = stream.getVideoTracks()[0]
      if (!track || track.readyState === 'ended') {
        fail(STREAM_ENDED)
        return
      }
      // The system took the camera away (another app, a call, the phone locked).
      track.addEventListener('ended', () => fail(STREAM_ENDED))

      video.srcObject = stream
      await video.play().catch(() => undefined)
      if (stopped) return
      watchdog = window.setTimeout(() => {
        if (video.videoWidth === 0 || video.readyState < 2) {
          fail({ text: `Camera a pornit, dar nu dă nicio imagine. ${TRY_OR_TYPE}`, retry: true })
        }
      }, NO_PICTURE_MS)

      let reader: Reader
      try {
        reader = await makeReader()
      } catch {
        fail({ text: `Cititorul de coduri nu s-a putut încărca. ${TRY_OR_TYPE}`, retry: true })
        return
      }
      if (stopped) return
      setEngine(reader.engine)

      const tick = async () => {
        if (stopped) return
        if (video.readyState >= 2) {
          const text = await reader.read(video).catch(() => null)
          if (text && !stopped) handler.current(text)
        }
        timer = window.setTimeout(() => void tick(), 220)
      }
      void tick()
    }

    void start()
    return release
  }, [attempt])

  if (problem) {
    return (
      <div className="flex flex-col gap-3">
        <p className="rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3 text-[15px] leading-snug font-semibold text-warn" role="alert">
          {problem.text}
        </p>
        <div className="flex gap-2">
          {problem.retry && (
            <PrimaryButton
              className="flex-1 px-3"
              onClick={() => {
                setProblem(null)
                setEngine(null)
                setAttempt((count) => count + 1)
              }}
              type="button"
            >
              Încearcă din nou
            </PrimaryButton>
          )}
          <button className="h-14 flex-1 rounded-2xl border border-input px-3 text-base font-bold" onClick={onType} type="button">
            Scrie codul
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="bf-exchange-scan">
        <video aria-label="Imaginea camerei" autoPlay muted playsInline ref={videoRef} />
        <span aria-hidden className="bf-exchange-scan-frame" />
        <p className="absolute inset-x-0 bottom-3 text-center text-[13px] font-semibold text-white drop-shadow">
          {engine === null ? 'Pornește camera…' : 'Ține codul QR în chenar'}
        </p>
      </div>
      <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={onClose} type="button">
        Închide camera
      </button>
    </div>
  )
}
