import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * The picture of a prize, by its picture key: the render of its 3D model when there is one
 * (`/models/markers/<key>.png`), and a line drawing of the same thing until then. A key without
 * a drawing, or no key at all, shows a gift box.
 */
export function PrizeArt({ pictureKey, size, className }: { pictureKey: string | null | undefined; size: number; className?: string }) {
  const [missing, setMissing] = useState<string | null>(null)

  if (pictureKey && missing !== pictureKey) {
    return (
      <img
        alt=""
        className={cn('bf-art', className)}
        draggable={false}
        height={size}
        onError={() => setMissing(pictureKey)}
        src={`/models/markers/${encodeURIComponent(pictureKey)}.png`}
        width={size}
      />
    )
  }

  return (
    <svg
      aria-hidden
      className={cn('shrink-0 text-foreground/85', className)}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
      width={size}
    >
      {(pictureKey && drawings[pictureKey]) || gift}
    </svg>
  )
}

const gift = (
  <>
    <path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Z" />
    <path d="M3 7.5h18V11H3Z" />
    <path d="M12 7.5V21" />
    <path d="M12 7.5C10.6 4 6.5 3.9 7 6.6c.2 1 2 .9 5 .9Zm0 0C13.4 4 17.5 3.9 17 6.6c-.2 1-2 .9-5 .9Z" />
  </>
)

/** Original line drawings, one per picture key of the prize ladder. */
const drawings: Record<string, ReactNode> = {
  voucher: (
    <>
      <path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6Z" />
      <path d="M14.5 5.5v13" strokeDasharray="1.6 2.2" />
      <path d="m7.2 13.8 3.6-3.6" />
      <path d="M7.4 10.4h.01M10.6 13.6h.01" strokeWidth="2.2" />
    </>
  ),
  tshirt: (
    <>
      <path d="M8 3 3 6l2 4 2-1v11h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0Z" />
      <path d="M10 14h4" />
    </>
  ),
  cap: (
    <>
      <path d="M4 15a8 8 0 0 1 14.6-4.5" />
      <path d="M4 15h9c3.5 0 6.5.8 8 3-1.2.7-3 1-5 1H9.5" />
      <path d="M4 15c0 2.2 2.4 4 5.5 4" />
      <path d="M11 7.1V5.5" />
    </>
  ),
  wristband: (
    <>
      <ellipse cx="12" cy="12" rx="8.5" ry="5.5" />
      <path d="M5.5 10.5c.8-1.9 3.4-3.2 6.5-3.2s5.7 1.3 6.5 3.2" />
      <rect height="3.2" rx="0.8" width="4.4" x="9.8" y="15.7" />
    </>
  ),
  drink: (
    <>
      <path d="M7 8h10l-1.2 11.7a1.5 1.5 0 0 1-1.5 1.3H9.7a1.5 1.5 0 0 1-1.5-1.3L7 8Z" />
      <path d="M5.5 8h13" />
      <path d="M12 8V4l3.5-1.5" />
      <path d="M8 13h8" />
    </>
  ),
}
