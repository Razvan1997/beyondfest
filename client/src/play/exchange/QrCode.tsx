import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

/** Empty modules around the code, which scanners need to find it. */
const QUIET = 4

/**
 * A QR code drawn as one SVG path: dark on white, square modules, the highest error correction,
 * so a phone camera reads it off another phone's screen. It holds exactly the text given.
 *
 * Give `size` for a fixed width in pixels, or leave it out and size the drawing from CSS.
 * `quiet` is the white margin in modules: fewer than the usual four only when the code sits on a
 * white card that continues the margin, so the modules themselves can be larger.
 */
export function QrCode({ value, size, quiet = QUIET, className }: { value: string; size?: number; quiet?: number; className?: string }) {
  const { path, total } = useMemo(() => {
    const code = qrcode(0, 'H')
    code.addData(value)
    code.make()
    const count = code.getModuleCount()
    let d = ''
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count; column++) {
        if (code.isDark(row, column)) d += `M${column + quiet} ${row + quiet}h1v1h-1z`
      }
    }
    return { path: d, total: count + quiet * 2 }
  }, [value, quiet])

  return (
    <svg aria-label="Cod QR" className={className} height={size} role="img" shapeRendering="crispEdges" viewBox={`0 0 ${total} ${total}`} width={size}>
      <rect fill="#ffffff" height={total} width={total} />
      <path d={path} fill="#14150f" />
    </svg>
  )
}
