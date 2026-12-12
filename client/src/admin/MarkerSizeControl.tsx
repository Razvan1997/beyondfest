import { Scaling } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { clampScale, MARKER_SCALE_MAX, MARKER_SCALE_MIN, saveMarkerScale } from '@/admin/markerScale'

const LABEL = 'Mărimea obiectelor pe hartă'

type MarkerSizeControlProps = {
  /** The element around the map: the size is set on it as `--bf-marker-scale`, which the pins read. */
  area: RefObject<HTMLElement | null>
  initial: number
  className?: string
}

/**
 * Organizer: how big the objects on the map are drawn, from half to 1.6 times. A round "Mărime"
 * button opens a slim slider beside it. Dragging changes one CSS variable on the map's area, so no
 * pin is drawn again by React while the finger moves; the value is kept on this device.
 */
export function MarkerSizeControl({ area, initial, className }: MarkerSizeControlProps) {
  const [open, setOpen] = useState(false)
  const [scale, setScale] = useState(initial)
  const box = useRef<HTMLDivElement>(null)

  const apply = (value: number) => {
    const next = clampScale(value)
    setScale(next)
    area.current?.style.setProperty('--bf-marker-scale', String(next))
    saveMarkerScale(next)
  }

  // A tap anywhere else, or Escape, folds the slider away.
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (box.current && event.target instanceof Node && !box.current.contains(event.target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const percent = `${Math.round(scale * 100)}%`
  return (
    <div className={`flex items-center gap-2 ${className ?? ''}`} ref={box}>
      {open && (
        <div className="flex h-12 w-[min(220px,calc(100vw-6rem))] items-center gap-2 rounded-full border border-border bg-background/95 pr-2 pl-3.5 shadow-lg">
          <input
            aria-label={LABEL}
            aria-valuetext={percent}
            className="bf-range min-w-0 flex-1"
            max={MARKER_SCALE_MAX}
            min={MARKER_SCALE_MIN}
            onChange={(event) => apply(Number(event.target.value))}
            step={0.05}
            type="range"
            value={scale}
          />
          <button
            aria-label="Mărimea obișnuită"
            className="h-9 w-12 shrink-0 rounded-full text-xs font-bold text-muted-foreground tabular-nums hover:text-foreground"
            onClick={() => apply(1)}
            title="Înapoi la 100%"
            type="button"
          >
            {percent}
          </button>
        </div>
      )}
      <button
        aria-expanded={open}
        aria-label={LABEL}
        className={
          open
            ? 'flex size-12 shrink-0 items-center justify-center rounded-full border border-primary bg-primary text-primary-foreground shadow-lg'
            : 'flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-background/95 text-foreground shadow-lg'
        }
        onClick={() => setOpen((value) => !value)}
        title="Mărime"
        type="button"
      >
        <Scaling aria-hidden className="size-5" />
      </button>
    </div>
  )
}
