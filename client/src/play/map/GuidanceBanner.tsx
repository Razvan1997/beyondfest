import { useEffect, useRef } from 'react'
import { cardinal } from '@/play/explore/geo'
import { roundedDistance, walkingTime, type Guidance } from '@/play/map/guidance'
import { SpawnArt } from '@/play/map/SpawnArt'
import type { MapSpawn } from '@/shared/world'

type GuidanceBannerProps = {
  spawn: MapSpawn
  guidance: Guidance
  /** True when the arrow turns with the phone's compass; false: it is drawn relative to north. */
  compass: boolean
  /** The participant's position is the labelled demo one. */
  demo: boolean
  onStop: () => void
  onOpenCamera: () => void
}

/**
 * The navigation banner at the top of the map while the participant is guided to a resource: a big
 * arrow, how far, how long on foot, and what is waiting there. The way is a straight line and the
 * banner says so. Inside the resource's radius it turns into "Ai ajuns · deschide camera".
 */
export function GuidanceBanner({ spawn, guidance, compass, demo, onStop, onOpenCamera }: GuidanceBannerProps) {
  // One short buzz when the participant arrives, not on every position after that.
  const buzzed = useRef(false)
  useEffect(() => {
    if (guidance.arrived && !buzzed.current) {
      buzzed.current = true
      navigator.vibrate?.([40, 60, 40])
    }
    if (!guidance.arrived) {
      buzzed.current = false
    }
  }, [guidance.arrived])

  if (guidance.arrived) {
    return (
      <section aria-live="polite" className="bf-nav-banner bf-nav-arrived pointer-events-auto">
        <span aria-hidden className="bf-nav-arrow bf-nav-arrow-done">
          <svg fill="none" height="30" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2" viewBox="0 0 24 24" width="30">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[22px] leading-7 font-extrabold">Ai ajuns</span>
          <span className="block truncate text-[13px] font-semibold opacity-80">{spawn.name}</span>
        </span>
        <button className="bf-nav-open" onClick={onOpenCamera} type="button">
          <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="18">
            <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.4-2h5.6l1.4 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
            <circle cx="12" cy="13" r="3.4" />
          </svg>
          Deschide camera
        </button>
      </section>
    )
  }

  return (
    <section aria-label={`Spre ${spawn.name}`} className="bf-nav-banner pointer-events-auto">
      <span aria-hidden className="bf-nav-arrow">
        <svg fill="currentColor" height="34" style={{ transform: `rotate(${Math.round(guidance.arrow)}deg)` }} viewBox="0 0 24 24" width="34">
          <path d="M12 2.5 19.5 21 12 16.8 4.5 21 12 2.5Z" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="font-mono text-[26px] leading-8 font-bold tabular-nums">{roundedDistance(guidance.distance)}</span>
          <span className="truncate text-[13px] font-semibold opacity-75">{walkingTime(guidance)}</span>
        </span>
        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
          <span className="bf-nav-art">
            <SpawnArt assetKey={spawn.assetKey} claimed={spawn.claimed} kind={spawn.kind} size={22} />
          </span>
          <span className="truncate">{spawn.name}</span>
        </span>
        <span className="block truncate text-[11px] font-semibold opacity-60">
          în linie dreaptă{compass ? '' : ` · spre ${cardinal(guidance.bearing)}`}
          {demo ? ' · de la poziția demo' : ''}
        </span>
      </span>
      <button aria-label="Oprește ghidarea" className="bf-nav-stop" onClick={onStop} type="button">
        <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" viewBox="0 0 24 24" width="18">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </section>
  )
}

/** In the bottom card while guided: what happens next, and the camera for whoever wants it now. */
export function GuidingNote({ arrived, onOpenCamera }: { arrived: boolean; onOpenCamera: () => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-muted-foreground">
        {arrived ? (
          <>
            <span className="font-semibold text-foreground">Ești în raza lui.</span> Îl deschizi prin cameră, de aproape.
          </>
        ) : (
          <>
            <span className="font-semibold text-foreground">Te ghidez pe hartă.</span> Când ajungi, îl deschizi prin cameră, de aproape.
          </>
        )}
      </p>
      <button
        className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-input text-[15px] font-bold"
        onClick={onOpenCamera}
        type="button"
      >
        Deschide camera acum
      </button>
    </div>
  )
}
