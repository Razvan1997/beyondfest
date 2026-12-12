import type { AvatarLook } from '@/play/avatar/avatar'
import { cn } from '@/lib/utils'

/**
 * The participant's avatar as a flat drawing: head and shoulders, big simple shapes so it still
 * reads at 32 px. It is the picture used in lists and badges, and what the editor shows when the
 * 3D model cannot be drawn. Drawn on a 100 × 100 grid, facing the viewer.
 *
 * By default it stands on a round mid-grey plate, because dark hair and dark clothes disappear on
 * the app's graphite surfaces. `plain` leaves the plate out (the editor's stage has its own).
 */
export function AvatarPortrait({
  look,
  size,
  className,
  plain = false,
}: {
  look: AvatarLook | null | undefined
  size: number
  className?: string
  plain?: boolean
}) {
  return (
    <svg
      aria-hidden
      className={cn('shrink-0', !plain && 'rounded-full', className)}
      height={size}
      style={plain ? undefined : { background: PLATE }}
      viewBox="0 0 100 100"
      width={size}
    >
      {look ? <Figure look={look} /> : <Silhouette />}
    </svg>
  )
}

const PLATE = 'linear-gradient(180deg, #6a7186 0%, #494e5e 100%)'
const INK = '#1d1b1a'
const LIME = '#cdf551'
const GRAPHITE = '#2a2d33'
const PAPER = '#f4f4f0'

const HEAD = '38,21 62,21 69,31 69,50 62,62 50,67 38,62 31,50 31,31'
const SHOULDERS = '13,100 17,85 30,77 42,73 58,73 70,77 83,85 87,100'

/** A colour from the server is `#rrggbb`; anything else falls back, so a bad value never breaks the drawing. */
function colour(value: string | null | undefined, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

/** The colour moved towards black (amount > 0) or white (amount < 0): the facets of the flat shapes. */
function tone(hex: string, amount: number): string {
  const target = amount >= 0 ? 0 : 255
  const share = Math.min(1, Math.abs(amount))
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16)
    return Math.round(value + (target - value) * share)
  }
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`
}

function isLight(hex: string): boolean {
  const channel = (start: number) => parseInt(hex.slice(start, start + 2), 16)
  return channel(1) * 0.3 + channel(3) * 0.59 + channel(5) * 0.11 > 170
}

/** Nobody yet: the shape of a participant who has not made an avatar. */
function Silhouette() {
  return (
    <g fill="#8a90a3">
      <polygon points={SHOULDERS} />
      <polygon points="43,58 57,58 58,77 42,77" />
      <polygon points={HEAD} />
    </g>
  )
}

function Figure({ look }: { look: AvatarLook }) {
  const skin = colour(look.skinColor, '#d9a273')
  const hair = colour(look.hairColor, INK)
  const outfit = colour(look.outfitColor, LIME)
  // A cap sits on the head: the parts of the hair that would stick through it are left out.
  const underHat = look.accessory === 'cap'

  return (
    <>
      <HairBack fill={hair} kind={look.hair} />
      {look.outfit === 'hoodie' && <polygon fill={tone(outfit, 0.26)} points="26,84 29,62 40,52 60,52 71,62 74,84" />}
      <Body kind={look.outfit} outfit={outfit} skin={skin} />

      <polygon fill={tone(skin, 0.16)} points="43,58 57,58 58,76 50,81 42,76" />
      <polygon fill={tone(skin, 0.1)} points="28,39 32,37 32,51 28,48" />
      <polygon fill={tone(skin, 0.2)} points="72,39 68,37 68,51 72,48" />
      <polygon fill={skin} points={HEAD} />
      <polygon fill={tone(skin, 0.12)} points="62,21 69,31 69,50 62,62 50,67 57,44" />
      <polygon fill={tone(skin, 0.2)} points="50,45 53.5,51 47.5,51" />

      {look.accessory !== 'sunglasses' && (
        <>
          <circle cx="42" cy="43" fill={INK} r="3.2" />
          <circle cx="58" cy="43" fill={INK} r="3.2" />
        </>
      )}
      <polygon fill="#ffffff" opacity="0.94" points="43.5,54 56.5,54 53.5,59 46.5,59" />

      <HairFront fill={hair} kind={look.hair} underHat={underHat} />
      <Accessory kind={look.accessory} outfit={outfit} />
    </>
  )
}

function Body({ kind, outfit, skin }: { kind: string; outfit: string; skin: string }) {
  const facet = <polygon fill="#000000" opacity="0.14" points="58,73 70,77 83,85 87,100 61,100" />

  if (kind === 'tanktop') {
    return (
      <>
        <polygon fill={skin} points={SHOULDERS} />
        <polygon fill={tone(skin, 0.12)} points="58,73 70,77 83,85 87,100 70,100" />
        <polygon fill={outfit} points="31,100 34,78 41,75 43,88 57,88 59,75 66,78 69,100" />
        <polygon fill="#000000" opacity="0.14" points="57,88 59,75 66,78 69,100 58,100" />
      </>
    )
  }

  if (kind === 'jacket') {
    const shirt = isLight(outfit) ? GRAPHITE : PAPER
    return (
      <>
        <polygon fill={outfit} points={SHOULDERS} />
        {facet}
        <polygon fill={shirt} points="42,73 58,73 54,100 46,100" />
        <polygon fill={tone(outfit, 0.3)} points="42,72 31,78 45,99" />
        <polygon fill={tone(outfit, 0.4)} points="58,72 69,78 55,99" />
      </>
    )
  }

  if (kind === 'hoodie') {
    return (
      <>
        <polygon fill={outfit} points={SHOULDERS} />
        {facet}
        <polygon fill={tone(outfit, 0.2)} points="38,73 62,73 56,84 44,84" />
        <rect fill={isLight(outfit) ? GRAPHITE : PAPER} height="13" rx="1.6" width="3.2" x="44" y="83" />
        <rect fill={isLight(outfit) ? GRAPHITE : PAPER} height="13" rx="1.6" width="3.2" x="52.8" y="83" />
      </>
    )
  }

  // T-shirt, and any outfit this drawing does not know.
  return (
    <>
      <polygon fill={outfit} points={SHOULDERS} />
      {facet}
      <polygon fill={tone(outfit, 0.24)} points="39,73 61,73 55,85 45,85" />
    </>
  )
}

/** The part of the hair that falls behind the head and the shoulders. */
function HairBack({ kind, fill }: { kind: string; fill: string }) {
  if (kind === 'long') return <polygon fill={tone(fill, 0.14)} points="25,34 33,18 50,13 67,18 75,34 78,62 76,88 24,88 22,62" />
  if (kind === 'curly') {
    return (
      <g fill={tone(fill, 0.14)}>
        <circle cx="29" cy="36" r="10.5" />
        <circle cx="71" cy="36" r="10.5" />
        <circle cx="27" cy="50" r="8.5" />
        <circle cx="73" cy="50" r="8.5" />
      </g>
    )
  }
  return null
}

function HairFront({ kind, fill, underHat }: { kind: string; fill: string; underHat: boolean }) {
  const shade = tone(fill, 0.18)

  if (kind === 'bald') return <polygon fill="#ffffff" opacity="0.16" points="38,21 50,21 41,30" />

  if (kind === 'long') {
    return (
      <>
        <polygon fill={fill} points="27,37 34,32 34,61 28,67" />
        <polygon fill={shade} points="73,37 66,32 66,61 72,67" />
        <polygon fill={fill} points="30,39 31,27 37,18 50,15 63,18 69,27 70,39 66,30 54,24 42,29 35,34" />
        <polygon fill={shade} points="50,15 63,18 69,27 70,39 66,30 54,24" />
      </>
    )
  }

  if (kind === 'curly') {
    return (
      <>
        <g fill={fill}>
          <circle cx="30" cy="29" r="8.5" />
          {!underHat && (
            <>
              <circle cx="37" cy="23" r="10" />
              <circle cx="50" cy="18" r="11" />
            </>
          )}
        </g>
        <g fill={shade}>
          <circle cx="70" cy="29" r="8.5" />
          {!underHat && <circle cx="63" cy="23" r="10" />}
        </g>
      </>
    )
  }

  if (kind === 'bun') {
    return (
      <>
        {!underHat && <circle cx="50" cy="9.5" fill={shade} r="8.5" />}
        <polygon fill={fill} points="30,36 31,27 37,18 50,15 63,18 69,27 70,36 64,29 50,26 36,29" />
        <polygon fill={shade} points="50,15 63,18 69,27 70,36 64,29 50,26" />
      </>
    )
  }

  if (kind === 'mohawk') {
    return (
      <>
        <polygon fill={fill} opacity="0.32" points="30,35 31,27 37,19 63,19 69,27 70,35 64,28 36,28" />
        {!underHat && (
          <>
            <polygon fill={fill} points="43,32 40,16 45,5 50,1 55,5 60,16 57,32 50,27" />
            <polygon fill={shade} points="50,1 55,5 60,16 57,32 50,27" />
          </>
        )}
      </>
    )
  }

  // Short, and any hair this drawing does not know.
  return (
    <>
      <polygon fill={fill} points="30,37 31,27 37,18 50,15 63,18 69,27 70,37 66,30 58,27 48,31 40,27 34,31" />
      <polygon fill={shade} points="50,15 63,18 69,27 70,37 66,30 58,27 48,31" />
    </>
  )
}

function Accessory({ kind, outfit }: { kind: string; outfit: string }) {
  if (kind === 'sunglasses') {
    return (
      <>
        <rect fill="#14150f" height="3.4" width="44" x="28" y="39.5" />
        <polygon fill="#14150f" points="32,38 48,38 47,48 41,51 34,48" />
        <polygon fill="#14150f" points="52,38 68,38 66,48 59,51 53,48" />
        <polygon fill={LIME} opacity="0.85" points="34.5,40 41,40 36,46.5" />
        <polygon fill={LIME} opacity="0.85" points="54.5,40 61,40 56,46.5" />
      </>
    )
  }

  if (kind === 'cap') {
    return (
      <>
        <polygon fill={LIME} points="28,32 30,21 38,13 50,10 62,13 70,21 72,32" />
        <polygon fill="#000000" opacity="0.16" points="50,10 62,13 70,21 72,32 57,32" />
        <polygon fill={GRAPHITE} points="28,31 72,31 88,36 86,40.5 58,37.5 28,36.5" />
        <circle cx="50" cy="10" fill={GRAPHITE} r="2.4" />
      </>
    )
  }

  if (kind === 'headphones') {
    return (
      <>
        <path d="M27 44 C27 2 73 2 73 44" fill="none" stroke={PAPER} strokeLinecap="round" strokeWidth="5.5" />
        <rect fill={PAPER} height="20" rx="4.5" width="11.5" x="21" y="36" />
        <rect fill={PAPER} height="20" rx="4.5" width="11.5" x="67.5" y="36" />
        <rect fill={LIME} height="11" rx="2" width="4.2" x="23.2" y="40.5" />
        <rect fill={LIME} height="11" rx="2" width="4.2" x="72.6" y="40.5" />
      </>
    )
  }

  if (kind === 'flower_crown') {
    const flowers = [
      { x: 31, y: 30, petal: '#f27ab0', heart: '#f2c14e' },
      { x: 40, y: 23.5, petal: PAPER, heart: '#ff7a5c' },
      { x: 50, y: 21, petal: '#f2c14e', heart: '#ff7a5c' },
      { x: 60, y: 23.5, petal: PAPER, heart: '#f27ab0' },
      { x: 69, y: 30, petal: '#f27ab0', heart: '#f2c14e' },
    ]
    return (
      <>
        <path d="M29 32 Q50 14 71 32" fill="none" stroke="#5c8a2e" strokeLinecap="round" strokeWidth="3.4" />
        {flowers.map((flower) => (
          <g key={flower.x}>
            <circle cx={flower.x} cy={flower.y} fill={flower.petal} r="5.4" />
            <circle cx={flower.x} cy={flower.y} fill={flower.heart} r="2.2" />
          </g>
        ))}
      </>
    )
  }

  if (kind === 'glow_necklace') {
    // Lime glow, except on a lime outfit, where it would not be seen.
    const glow = outfit.toLowerCase() === LIME ? '#f27ab0' : LIME
    return (
      <>
        <path d="M39 75 Q50 93 61 75" fill="none" opacity="0.32" stroke="#14150f" strokeLinecap="round" strokeWidth="7" />
        <path d="M39 75 Q50 93 61 75" fill="none" opacity="0.3" stroke={glow} strokeLinecap="round" strokeWidth="10" />
        <path d="M39 75 Q50 93 61 75" fill="none" stroke={glow} strokeLinecap="round" strokeWidth="3.6" />
      </>
    )
  }

  return null
}
