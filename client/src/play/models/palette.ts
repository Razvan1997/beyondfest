import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three'

/**
 * The one palette of the AR models (docs/analiza/04 and docs/design/prompt-modele-3d.md).
 * Rules: graphite bodies, lime on at most one detail per object, gold only for wealth.
 */
export const COLORS = {
  graphiteLight: '#3a3e4a',
  graphite: '#2a2d36',
  graphiteDark: '#1b1d23',
  gold: '#ffd43b',
  /** A deeper gold, only to separate gold parts that touch (coins in a stack). */
  goldDeep: '#e2a81c',
  lime: '#cdf551',
  violet: '#b197fc',
  warmWhite: '#edeff3',
} as const

/**
 * Flat-shaded, and deliberately not tone mapped: the canvas of the AR screen may use any tone mapping
 * (the R3F default is ACES, which washes the lime and the gold out) and the palette still comes out as written.
 * `glow` is the share of the colour the material shows with no light at all. It keeps the dark side of a
 * graphite object from turning into a black hole on the camera image, at night or under weak scene lights.
 */
function flat(color: string, glow: number, extra: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    roughness: 0.6,
    metalness: 0,
    flatShading: true,
    toneMapped: false,
    emissive: color,
    emissiveIntensity: glow,
    ...extra,
  })
}

/** An accent that must keep its exact colour: mostly its own light, with a little shading left for form. */
function accent(color: string, lit: number, glow: number): MeshStandardMaterial {
  const material = flat(color, glow)
  material.color.multiplyScalar(lit)
  return material
}

/**
 * The glowing inside of an open chest, in any colour: almost all of it is the material's own light.
 * Create it once per colour and share it, like the materials below.
 */
export function glowMaterial(color: string): MeshStandardMaterial {
  return accent(color, 0.1, 1)
}

/**
 * Shared materials, created once. Models that use them set `dispose={null}` on their root group,
 * so unmounting one model never disposes a material another model still uses.
 *
 * Gold is not a real metal: without an environment map a metallic material renders almost black,
 * so it has no metalness and carries most of its colour as emission instead.
 */
export const MATERIALS = {
  graphiteLight: flat(COLORS.graphiteLight, 0.45),
  graphite: flat(COLORS.graphite, 0.45),
  graphiteDark: flat(COLORS.graphiteDark, 0.45),
  gold: accent(COLORS.gold, 0.45, 0.6),
  goldDeep: accent(COLORS.goldDeep, 0.45, 0.6),
  /** The glowing inside of an open chest. */
  goldGlow: glowMaterial(COLORS.gold),
  /** The single lime detail of an object: it reads in the dark. */
  lime: accent(COLORS.lime, 0.3, 0.8),
  violet: accent(COLORS.violet, 0.45, 0.55),
  warmWhite: accent(COLORS.warmWhite, 0.45, 0.5),
} as const
