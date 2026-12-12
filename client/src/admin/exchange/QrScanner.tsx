import { useEffect, useRef, useState } from 'react'
import { cameraProblem } from '@/admin/exchange/adminExchange'

type Detected = { rawValue: string }
type Detector = { detect: (source: HTMLVideoElement) => Promise<Detected[]> }
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> }

type Reader = { engine: 'browser' | 'library'; read: (video: HTMLVideoElement) => Promise<string | null> }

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
      const square = Math.min(video.videoWidth, video.videoHeight)
      if (!context || square === 0) return null
      // The middle square of the picture, at most 480 px: enough for a code held in front of the camera.
      const side = Math.min(square, 480)
      canvas.width = side
      canvas.height = side
      context.drawImage(video, (video.videoWidth - square) / 2, (video.videoHeight - square) / 2, square, square, 0, 0, side, side)
      return jsQR(context.getImageData(0, 0, side, side).data, side, side, { inversionAttempts: 'dontInvert' })?.data || null
    },
  }
}

/**
 * The stand's camera: shows the picture, reads QR codes from it and hands each text read to
 * `onText`. It keeps reading until it is closed, so a wrong code does not end the scan.
 */
export function QrScanner({ onText, onClose }: { onText: (text: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const handler = useRef(onText)
  const [problem, setProblem] = useState<string | null>(() => cameraProblem())
  const [engine, setEngine] = useState<Reader['engine'] | null>(null)

  useEffect(() => {
    handler.current = onText
  }, [onText])

  useEffect(() => {
    if (cameraProblem()) return
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      } catch (error) {
        const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
        setProblem(
          denied
            ? 'Nu avem voie la cameră. Permite accesul din browser sau scrie codul de mână.'
            : 'Nu am găsit o cameră care să pornească. Scrie codul de mână.',
        )
        return
      }

      const video = videoRef.current
      if (stopped || !video) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      video.srcObject = stream
      await video.play().catch(() => undefined)

      let reader: Reader
      try {
        reader = await makeReader()
      } catch {
        setProblem('Cititorul de coduri nu s-a putut încărca. Scrie codul de mână.')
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
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return (
    <div className="flex flex-col gap-3">
      {problem ? (
        <p className="rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm font-semibold text-warn" role="alert">
          {problem}
        </p>
      ) : (
        <div className="bf-exchange-scan">
          <video aria-label="Imaginea camerei" autoPlay muted playsInline ref={videoRef} />
          <span aria-hidden className="bf-exchange-scan-frame" />
          <p className="absolute inset-x-0 bottom-3 text-center text-[13px] font-semibold text-white drop-shadow">
            {engine === null ? 'Pornește camera…' : 'Ține codul QR în chenar'}
          </p>
        </div>
      )}
      <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={onClose} type="button">
        Închide camera
      </button>
    </div>
  )
}
