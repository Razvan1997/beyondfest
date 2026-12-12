import { useEffect, useRef, type CSSProperties } from 'react'
import { SpawnArt } from '@/play/map/SpawnArt'
import type { MapSpawn } from '@/shared/world'
import { beamWidth, bigDistance, cameraElevation, groundY } from './approach'
import { halfHorizontalView, turnDegrees } from './geo'
import { cameraHeading } from './useCompass'
import './beams.css'

/** The camera's vertical angle in portrait: about 63 degrees on phone main cameras. */
const VERTICAL_VIEW_DEGREES = 63
/** Share of each new sensor reading taken in: low, because phone compasses jitter. */
const SMOOTHING = 0.12

const BEAM_COLOURS: Record<MapSpawn['kind'], string> = {
  Chest: '#cdf551',
  Collectible: '#ffd43b',
  Npc: '#b197fc',
}

export type BeamTarget = {
  spawn: MapSpawn
  bearing: number
  distance: number
  /** The current target: bright, with its picture, name and distance. The others are faint. */
  main: boolean
}

type LightBeamsProps = {
  targets: BeamTarget[]
  /** The compass heading the rest of the screen uses, for when this layer has no reading of its own yet. */
  heading: number | null
  /** Whether the current target is ahead (the turn arrows show it otherwise). */
  mainInView: boolean
  aspect: number
}

/** What a beam's element last got, so the frame loop writes the style only when it changes. */
type Written = { transform: string; opacity: string }

/**
 * Columns of light rising from where the targets stand, over the camera picture, so a chest on the
 * ground can be found from far away. The direction comes from the compass and GPS and is only rough;
 * the screen says so. The columns move on every frame through their style, straight from the
 * orientation sensor: React draws them only when the targets change.
 */
export function LightBeams({ targets, heading, mainInView, aspect }: LightBeamsProps) {
  const root = useRef<HTMLDivElement>(null)
  const elements = useRef(new Map<string, HTMLDivElement>())
  // Kept per element (a new element starts blank), so a re-render does not cost a write.
  const written = useRef(new WeakMap<HTMLDivElement, Written>())
  // What the frame loop reads: the latest props and the smoothed sensor readings.
  const live = useRef({ targets, heading, mainInView, aspect })
  useEffect(() => {
    live.current = { targets, heading, mainInView, aspect }
  })

  useEffect(() => {
    const sensor = { east: 0, north: 0, started: false, absoluteSeen: false, elevation: null as number | null }

    const take = (raw: number, event: DeviceOrientationEvent) => {
      const angle = (raw * Math.PI) / 180
      if (!sensor.started) {
        sensor.east = Math.sin(angle)
        sensor.north = Math.cos(angle)
        sensor.started = true
      } else {
        sensor.east += (Math.sin(angle) - sensor.east) * SMOOTHING
        sensor.north += (Math.cos(angle) - sensor.north) * SMOOTHING
      }
      if (event.beta === null) return
      const elevation = cameraElevation(event.beta, event.gamma ?? 0)
      sensor.elevation = sensor.elevation === null ? elevation : sensor.elevation + (elevation - sensor.elevation) * SMOOTHING
    }
    const onAbsolute = (event: DeviceOrientationEvent) => {
      if (event.alpha === null) return
      sensor.absoluteSeen = true
      take(cameraHeading(event.alpha, event.beta, event.gamma), event)
    }
    const onOrientation = (event: DeviceOrientationEvent & { webkitCompassHeading?: number }) => {
      if (typeof event.webkitCompassHeading === 'number') {
        if (event.webkitCompassHeading >= 0) take(event.webkitCompassHeading, event)
      } else if (!sensor.absoluteSeen && event.absolute && event.alpha !== null) {
        take(cameraHeading(event.alpha, event.beta, event.gamma), event)
      }
    }
    // Writes a style only when it differs from the last one: the phone redraws up to 120 times a second.
    const write = (element: HTMLDivElement, transform: string | null, opacity: string) => {
      let last = written.current.get(element)
      if (!last) {
        last = { transform: '', opacity: '' }
        written.current.set(element, last)
      }
      if (transform !== null && transform !== last.transform) {
        element.style.transform = transform
        last.transform = transform
      }
      if (opacity !== last.opacity) {
        element.style.opacity = opacity
        last.opacity = opacity
      }
    }
    window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener)
    window.addEventListener('deviceorientation', onOrientation as EventListener)

    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const now = live.current
      if (now.targets.length === 0) return
      const heading = sensor.started ? ((Math.atan2(sensor.east, sensor.north) * 180) / Math.PI + 360) % 360 : now.heading
      const width = root.current?.clientWidth ?? window.innerWidth
      const height = root.current?.clientHeight ?? window.innerHeight
      const halfView = halfHorizontalView(now.aspect, VERTICAL_VIEW_DEGREES)
      for (const target of now.targets) {
        const element = elements.current.get(target.spawn.id)
        if (!element) continue
        if (heading === null) {
          write(element, null, '0')
          continue
        }
        const turn = turnDegrees(target.bearing, heading)
        const inView = target.main ? now.mainInView : Math.abs(turn) <= halfView
        // The main beam is held inside the edges while it counts as ahead, like the picture before it.
        const limited = Math.max(-80, Math.min(80, turn))
        const share = 0.5 + (0.5 * Math.tan((limited * Math.PI) / 180)) / Math.tan((halfView * Math.PI) / 180)
        const x = Math.max(0.1, Math.min(0.9, share)) * width
        const y = groundY(sensor.elevation, target.distance, VERTICAL_VIEW_DEGREES / 2) * height
        write(element, `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`, inView ? (target.main ? '1' : '0.45') : '0')
      }
    }
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener)
      window.removeEventListener('deviceorientation', onOrientation as EventListener)
    }
  }, [])

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[4] overflow-hidden" ref={root}>
      {targets.map((target) => {
        const width = beamWidth(target.distance)
        // The picture stands on the base: about the beam's width, never tiny.
        const art = Math.round(Math.max(44, Math.min(68, width * 0.8)))
        const style = { '--beam': BEAM_COLOURS[target.spawn.kind], '--beam-width': `${width}px` } as CSSProperties
        return (
          <div
            className="bf-beam"
            key={target.spawn.id}
            ref={(element) => {
              if (element) elements.current.set(target.spawn.id, element)
              else elements.current.delete(target.spawn.id)
            }}
            style={style}
          >
            <span className="bf-beam__glow" />
            <span className="bf-beam__column">
              <span className="bf-beam__shimmer" />
            </span>
            <span className="bf-beam__base" />
            {target.main && (
              <>
                <span className="bf-beam__picture flex items-center justify-center" style={{ width: art, height: art }}>
                  <SpawnArt assetKey={target.spawn.assetKey} kind={target.spawn.kind} size={art} />
                </span>
                {/* No backdrop blur: this label moves every frame, and blurring the video under it is costly. */}
                <span className="bf-beam__label rounded-2xl border border-white/15 bg-[rgb(12_13_17/0.8)] px-3 py-1.5 text-center text-white">
                  <span className="block max-w-[11rem] truncate text-[11px] leading-tight font-bold tracking-[0.06em] text-white/80 uppercase">
                    {target.spawn.name}
                  </span>
                  <span className="block font-mono text-lg leading-tight font-bold text-wealth tabular-nums">
                    {bigDistance(target.distance)}
                  </span>
                </span>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
