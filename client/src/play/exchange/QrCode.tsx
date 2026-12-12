import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

/** Empty modules around the code, which scanners need to find it. */
const QUIET = 4

/**
 * A QR code drawn as one SVG path: dark on white, square modules, the highest error correction,
 * so a phone camera reads it off another phone's screen. It holds exactly the text given.
 */
export function QrCode({ value, size, className }: { value: string; size: number; className?: string }) {
  const { path, total } = useMemo(() => {
    const code = qrcode(0, 'H')
    code.addData(value)
    code.make()
    const count = code.getModuleCount()
    let d = ''
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count; column++) {
        if (code.isDark(row, column)) d += `M${column + QUIET} ${row + QUIET}h1v1h-1z`
      }
    }
    return { path: d, total: count + QUIET * 2 }
  }, [value])

  return (
    <svg aria-label="Cod QR" className={className} height={size} role="img" shapeRendering="crispEdges" viewBox={`0 0 ${total} ${total}`} width={size}>
      <rect fill="#ffffff" height={total} width={total} />
      <path d={path} fill="#14150f" />
    </svg>
  )
}
