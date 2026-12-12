import { useEffect, useState } from 'react'
import '@/play/map/meFigure.css'
import type { AvatarLook } from '@/play/avatar/avatar'

/** The figure's width on the big map, in CSS pixels. */
export const ME_FIGURE_SIZE = 72

const FALLBACK = '/models/markers/me.png'

type Figure = { src: string; anchor: { x: number; y: number } }

// One picture per look and size for the whole page: the map is opened and closed many times.
const pictures = new Map<string, Promise<string>>()
// After one refusal (no WebGL) the default picture is used for good: every try logs an error.
let cannotDraw = false

async function figureFor(look: AvatarLook | null): Promise<Figure> {
  // Loaded on first use, so the map's own code does not carry the 3D library.
  const module = await import('@/play/models/avatar/mapFigure')
  const anchor = module.AVATAR_MAP_FIGURE_ANCHOR
  if (!look || cannotDraw) return { src: FALLBACK, anchor }

  const pixels = Math.min(512, Math.round(ME_FIGURE_SIZE * Math.min(3, window.devicePixelRatio || 1)))
  const key = `${pixels}:${JSON.stringify(look)}`
  let picture = pictures.get(key)
  if (!picture) {
    picture = module.renderAvatarMapFigure(look, pixels).catch(() => {
      cannotDraw = true
      pictures.delete(key)
      return FALLBACK
    })
    pictures.set(key, picture)
  }
  return { src: await picture, anchor }
}

/**
 * The participant on the map as their own avatar, a small game piece standing on a lime-ringed
 * base. It faces the viewer and never turns; the direction they face is the arrow on the ground.
 * Shows nothing until the picture is ready, so the caller keeps its plain dot meanwhile.
 */
export function MeFigure({ look, onReady }: { look: AvatarLook | null; onReady?: (ready: boolean) => void }) {
  const [figure, setFigure] = useState<Figure | null>(null)
  const lookKey = JSON.stringify(look)

  useEffect(() => {
    let alive = true
    figureFor(look)
      .then((made) => alive && setFigure(made))
      .catch(() => alive && setFigure(null))
    return () => {
      alive = false
    }
    // The look is compared by value: a refetched profile is a new object with the same look.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookKey])

  useEffect(() => onReady?.(figure !== null), [figure, onReady])

  if (!figure) return null
  return (
    <span className="bf-me-figure" role="img" aria-label="Tu, pe hartă">
      <img
        alt=""
        className="bf-me-figure-img"
        draggable={false}
        height={ME_FIGURE_SIZE}
        src={figure.src}
        style={{ transform: `translate(-${figure.anchor.x * 100}%, -${figure.anchor.y * 100}%)` }}
        width={ME_FIGURE_SIZE}
      />
    </span>
  )
}

/**
 * The navigation arrow lying on the ground in front of the figure, pointing where the phone faces.
 * Drawn in a flat marker that turns with the map; long enough to show beyond the figure's base.
 */
export function MeArrow() {
  return (
    <span aria-hidden className="bf-me-arrow">
      <span className="bf-me-arrow-beam" />
      <svg className="bf-me-arrow-head" viewBox="0 0 40 30" width="40" height="30">
        <path d="M20 1 38 28 20 21 2 28Z" fill="var(--primary)" stroke="#14150f" strokeLinejoin="round" strokeWidth="3" />
      </svg>
    </span>
  )
}
