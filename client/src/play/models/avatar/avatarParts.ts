import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  type Material,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three'
import { box, chamferBox, hull, mergeParts, prismHull } from '../geometry'
import { COLORS, colorMaterial, hexColor, MATERIALS } from '../palette'

/**
 * The festival-goer's avatar, as plain three.js: geometry and materials, no React, no renderer.
 * `AvatarModel` (the R3F component) and the portrait renderer both draw what `avatarPieces` returns,
 * so the live preview and the saved picture can never drift apart.
 *
 * One body, one face, one pose, no skeleton. A bust from the waist up, facing +Z, centred on the origin,
 * in metres (see AVATAR_BOUNDS). Low-poly, flat colours, the materials and the lights of the AR models.
 * Two rules between options: under a cap, the hair gives up whatever would stick out of it;
 * under headphones, curly hair gives up the two curls over the ears.
 */

export const HAIR_KEYS = ['short', 'long', 'curly', 'bun', 'mohawk', 'bald'] as const
export const OUTFIT_KEYS = ['tshirt', 'hoodie', 'tanktop', 'jacket'] as const
export const ACCESSORY_KEYS = ['none', 'sunglasses', 'cap', 'headphones', 'flower_crown', 'glow_necklace'] as const
export type AvatarHair = (typeof HAIR_KEYS)[number]
export type AvatarOutfit = (typeof OUTFIT_KEYS)[number]
export type AvatarAccessory = (typeof ACCESSORY_KEYS)[number]

/** What a player picks. Keys and colours come from the server as text; anything unknown falls back. */
export interface AvatarLook {
  skinColor: string
  hair: string
  hairColor: string
  outfit: string
  outfitColor: string
  accessory: string
}

/** Used for a key or a colour that is not recognised. */
export const AVATAR_DEFAULTS = {
  skinColor: '#d9a273',
  hair: 'short',
  hairColor: '#1d1b1a',
  outfit: 'tshirt',
  outfitColor: '#2a2d33',
  accessory: 'none',
} as const satisfies AvatarLook

/**
 * The space the bust takes at rest, in metres, whatever the options: x is left-right, y is up, z is towards
 * the viewer. The body alone (bald, t-shirt) is 0.46 wide, 0.64 high (y -0.31 .. 0.325) and 0.25 deep;
 * hair and accessories add the rest (a top knot or a mohawk reaches y 0.40, the brim of a cap z 0.20).
 * The idle sway turns the bust by up to 8 degrees, which adds up to 0.02 at the sides.
 */
export const AVATAR_BOUNDS = { min: [-0.24, -0.32, -0.2], max: [0.24, 0.41, 0.2] } as const

/**
 * Cameras that frame the avatar, for a square picture and a perspective camera looking at `target`.
 * `preview` shows the whole bust with room for any hair; `portrait` is head and shoulders, for small sizes.
 */
export const AVATAR_CAMERA = {
  preview: { fov: 30, position: [0, 0.06, 1.5], target: [0, 0.03, 0] },
  portrait: { fov: 30, position: [0, 0.2, 1.0], target: [0, 0.15, 0] },
} as const

export interface AvatarPiece {
  geometry: BufferGeometry
  material: Material
}

// ---- Proportions (metres, origin in the middle of the bust) ----

const WAIST_Y = -0.31
/** Where the torso closes around the neck. */
const NECK_Y = 0
/** Between the shirt and the shoulders: a tank top ends here. */
const CHEST_Y = -0.075
const TORSO_DEPTH = 0.62
const TORSO_SIDES = 8

const HEAD_Y = 0.175
const HEAD_RY = 0.15
const HEAD_RZ = 0.118
/** The head is a little narrower than deep. */
const HEAD_SX = 0.94
const HEAD_SIDES = 16
const FACET = (Math.PI * 2) / HEAD_SIDES
/** The head, top to bottom, as [radius, height above its centre]. */
const HEAD_PROFILE: [number, number][] = [
  // Above the middle the head is an ellipsoid, so the ellipsoid of the hair always covers it.
  [0, HEAD_RY],
  ...[20, 40, 60, 80].map((polar): [number, number] => [
    HEAD_RZ * Math.sin((polar * Math.PI) / 180),
    HEAD_RY * Math.cos((polar * Math.PI) / 180),
  ]),
  [HEAD_RZ, 0],
  // Below it, a jaw.
  [0.112, -0.042],
  [0.094, -0.098],
  [0.06, -0.14],
  [0, -HEAD_RY],
]

// The hair sits on an ellipsoid just outside the head; a cap sits just outside the hair.
const HAIR_RX = HEAD_RZ * HEAD_SX + 0.009
const HAIR_RY = HEAD_RY + 0.011
const HAIR_RZ = HEAD_RZ + 0.01
const CAP_RX = HAIR_RX + 0.008
const CAP_RY = HAIR_RY + 0.011
const CAP_RZ = HAIR_RZ + 0.009

const ARM_X = 0.172
const SHOULDER_Y = -0.07
const ELBOW_Y = -0.185

// ---- Small helpers ----

const lathe = (profile: [number, number][], sides: number): BufferGeometry =>
  // Half a facet of turn, so a flat face (not an edge) looks straight ahead.
  // The profiles here are written top to bottom; three.js needs bottom to top for faces that look outwards.
  new LatheGeometry(
    [...profile].reverse().map(([radius, y]) => new Vector2(radius, y)),
    sides,
    Math.PI / sides,
  )

/** Distance from the axis of the head to its corners, at a height above the head's centre. */
function headRadius(y: number): number {
  for (let index = 1; index < HEAD_PROFILE.length; index += 1) {
    const [r0, y0] = HEAD_PROFILE[index - 1]
    const [r1, y1] = HEAD_PROFILE[index]
    if (y <= y0 && y >= y1) return r1 + ((r0 - r1) * (y - y1)) / (y0 - y1)
  }
  return 0
}

/**
 * Puts a flat feature on the face. The geometry faces +Z with its back on z = 0; `angle` (radians,
 * positive towards +X) and `y` (above the head's centre) say where; it lies flat on the facet there.
 */
function onFace(geometry: BufferGeometry, angle: number, y: number, lift = 0.0006): BufferGeometry {
  const facet = Math.round(angle / FACET) * FACET
  const distance = (headRadius(y) * Math.cos(FACET / 2)) / Math.cos(angle - facet) + lift
  return geometry
    .rotateY(facet)
    .translate(Math.sin(angle) * distance * HEAD_SX, HEAD_Y + y, Math.cos(angle) * distance)
}

/** Distance from the axis of the torso to its flat front, at a height. */
function torsoFront(y: number): number {
  const profile = TORSO_PROFILE
  for (let index = 1; index < profile.length; index += 1) {
    const [r0, y0] = profile[index - 1]
    const [r1, y1] = profile[index]
    if (y <= y0 && y >= y1 && y0 !== y1) {
      return (r1 + ((r0 - r1) * (y - y1)) / (y0 - y1)) * Math.cos(Math.PI / TORSO_SIDES) * TORSO_DEPTH
    }
  }
  return 0
}

/** A darker or lighter tone of a colour, for a collar or a pocket. */
function tone(color: string, factor: number): string {
  return `#${new Color(color).multiplyScalar(factor).getHexString()}`
}

function luminance(color: string): number {
  const value = new Color(color)
  // Rough, on the sRGB values: enough to tell a light outfit from a dark one.
  const hex = value.getHex()
  return (0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255)) / 255
}

function distance(a: string, b: string): number {
  const first = new Color(a).getHex()
  const second = new Color(b).getHex()
  return Math.hypot(
    ((first >> 16) & 255) - ((second >> 16) & 255),
    ((first >> 8) & 255) - ((second >> 8) & 255),
    (first & 255) - (second & 255),
  )
}

const cache = new Map<string, BufferGeometry | null>()

/** Geometry is built once per shape and shared by every avatar on the page. Null: the shape has no parts. */
function cached(key: string, build: () => BufferGeometry[]): BufferGeometry | null {
  let geometry = cache.get(key)
  if (geometry === undefined) {
    const parts = build()
    geometry = parts.length > 0 ? mergeParts(parts) : null
    cache.set(key, geometry)
  }
  return geometry
}

// ---- Body ----

/** The torso, top to bottom, as [radius, height]. Its upper part (above CHEST_Y) is the yoke. */
const TORSO_PROFILE: [number, number][] = [
  [0, NECK_Y],
  [0.052, -0.002],
  [0.11, -0.02],
  [0.15, -0.05],
  [0.156, CHEST_Y],
  [0.15, -0.12],
  [0.13, -0.21],
  [0.122, WAIST_Y],
  [0, WAIST_Y],
]
const YOKE_POINTS = 5

const yoke = (): BufferGeometry => lathe(TORSO_PROFILE.slice(0, YOKE_POINTS), TORSO_SIDES).scale(1, 1, TORSO_DEPTH)
const lowerTorso = (): BufferGeometry =>
  lathe(TORSO_PROFILE.slice(YOKE_POINTS - 1), TORSO_SIDES).scale(1, 1, TORSO_DEPTH)

/** One part of an arm for each side. The arms hang a little away from the body. */
function arms(part: 'shoulder' | 'upper' | 'lower', extra = 0): BufferGeometry[] {
  return [-1, 1].map((side) => {
    let piece: BufferGeometry
    if (part === 'shoulder') piece = new SphereGeometry(0.054 + extra, 8, 4)
    else if (part === 'upper') {
      const height = SHOULDER_Y - ELBOW_Y
      piece = new CylinderGeometry(0.05 + extra, 0.045 + extra, height, 8).translate(0, -height / 2, 0)
    } else {
      const height = ELBOW_Y - WAIST_Y
      piece = new CylinderGeometry(0.043 + extra, 0.039 + extra, height, 8).translate(0, ELBOW_Y - SHOULDER_Y - height / 2, 0)
    }
    // Built around the shoulder, tipped outwards, then put in place.
    return piece.rotateZ(side * 0.08).translate(side * ARM_X, SHOULDER_Y, 0)
  })
}

function headSkin(): BufferGeometry[] {
  const noseBack = headRadius(-0.012) * Math.cos(FACET / 2) - 0.004
  return [
    lathe(HEAD_PROFILE, HEAD_SIDES).scale(HEAD_SX, 1, 1).translate(0, HEAD_Y, 0),
    // Neck: from inside the torso to inside the head.
    new CylinderGeometry(0.045, 0.05, 0.1, 8).translate(0, 0.02, 0),
    ...[-1, 1].map((side) =>
      new CylinderGeometry(0.024, 0.024, 0.014, 6)
        .rotateZ(Math.PI / 2)
        .scale(1, 1.25, 1)
        .translate(side * (HEAD_RZ * HEAD_SX - 0.003), HEAD_Y - 0.012, -0.008),
    ),
    // Nose: a small wedge.
    hull([
      [-0.013, HEAD_Y - 0.038, noseBack],
      [0.013, HEAD_Y - 0.038, noseBack],
      [0, HEAD_Y + 0.008, noseBack],
      [0, HEAD_Y - 0.03, noseBack + 0.026],
    ]),
  ]
}

const EYE_ANGLE = FACET
const EYE_Y = 0.02

function eyes(): BufferGeometry[] {
  return [-1, 1].map((side) =>
    onFace(new CylinderGeometry(0.017, 0.017, 0.004, 8).rotateX(Math.PI / 2).scale(1, 1.4, 1).translate(0, 0, 0.002), side * EYE_ANGLE, EYE_Y),
  )
}

/** A small light in each eye, on the side the scene light comes from. */
function eyeLights(): BufferGeometry[] {
  return [-1, 1].map((side) =>
    onFace(
      new CylinderGeometry(0.0045, 0.0045, 0.002, 6).rotateX(Math.PI / 2).translate(-0.004, 0.009, 0.005),
      side * EYE_ANGLE,
      EYE_Y,
    ),
  )
}

/** A sketched smile: a bar with its two ends turned up. */
function mouth(): BufferGeometry[] {
  return [
    onFace(box(0.026, 0.008, 0.008).translate(0, 0, 0.002), 0, -0.074),
    ...[-1, 1].map((side) =>
      onFace(
        box(0.015, 0.008, 0.008)
          .rotateZ(side * 0.55)
          .translate(side * 0.0175, 0.004, 0.002),
        0,
        -0.074,
      ),
    ),
  ]
}

// ---- Hair ----

/** A shell over the top and the back of the head, tipped back so the forehead stays free. */
function hairCap(): BufferGeometry {
  return new SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, 1.5)
    .rotateX(-0.45)
    .scale(HAIR_RX, HAIR_RY, HAIR_RZ)
    .translate(0, HEAD_Y, 0)
}

/** A point on the hair ellipsoid: `polar` from the top of the head, `around` from the face towards +X. */
function onHair(polar: number, around: number, scale = 1): [number, number, number] {
  return [
    HAIR_RX * scale * Math.sin(polar) * Math.sin(around),
    HEAD_Y + HAIR_RY * scale * Math.cos(polar),
    HAIR_RZ * scale * Math.sin(polar) * Math.cos(around),
  ]
}

const degrees = (value: number): number => (value * Math.PI) / 180

/** What sits on the hair and changes its shape. */
type Worn = 'nothing' | 'cap' | 'headphones'

function hair(style: AvatarHair, worn: Worn): BufferGeometry[] {
  const underCap = worn === 'cap'
  if (style === 'bald') return []
  if (style === 'short') return [hairCap()]

  if (style === 'long') {
    return [
      hairCap(),
      // The length: a block behind the head and the neck, down to the shoulder blades.
      new CylinderGeometry(1, 0.9, 0.275, 10).scale(HAIR_RX + 0.006, 1, 0.076).translate(0, 0.0575, -0.07),
      // A strand on each side of the face, resting on the shoulder.
      ...[-1, 1].map((side) =>
        hull([
          [side * 0.096, HEAD_Y + 0.03, -0.05],
          [side * 0.096, HEAD_Y + 0.03, 0.05],
          [side * (HAIR_RX + 0.008), HEAD_Y + 0.03, -0.05],
          [side * (HAIR_RX + 0.008), HEAD_Y + 0.03, 0.05],
          [side * 0.088, -0.04, -0.04],
          [side * 0.088, -0.04, 0.03],
          [side * (HAIR_RX + 0.004), -0.04, -0.04],
          [side * (HAIR_RX + 0.004), -0.04, 0.03],
        ]),
      ),
    ]
  }

  if (style === 'curly') {
    // Curls: balls on the hair ellipsoid. Under a cap only the ones below its rim remain.
    const curls: [number, number][] = []
    if (!underCap) {
      curls.push([0, 0])
      for (let index = 0; index < 5; index += 1) curls.push([46, index * 72])
    }
    // Headphones take the place of the two curls over the ears, so their cups show.
    const ring = worn === 'headphones' ? [125, 180, -125] : [75, 125, 180, -125, -75]
    for (const around of ring) curls.push([underCap ? 88 : 82, around])
    for (const around of [150, -150]) curls.push([116, around])
    return [
      hairCap(),
      ...curls.map(([polar, around]) =>
        new IcosahedronGeometry(0.05, 1).translate(...onHair(degrees(polar), degrees(around))),
      ),
    ]
  }

  if (style === 'bun') {
    // A knot on top of the head, seen from the front too; under a cap it sits low at the back, below the rim.
    const position = underCap ? onHair(degrees(108), Math.PI, 1.2) : onHair(degrees(14), Math.PI, 1.14)
    return [hairCap(), new IcosahedronGeometry(0.052, 1).translate(...position)]
  }

  // Mohawk: a crest of fins from the forehead to the nape. A cap flattens it.
  if (underCap) return []
  const fins: [number, number][] = [
    [55, 0.045],
    [30, 0.062],
    [5, 0.075],
    [-20, 0.072],
    [-46, 0.06],
    [-72, 0.044],
  ]
  return fins.map(([lean, height]) => {
    const angle = degrees(lean)
    const up: [number, number] = [Math.cos(angle), Math.sin(angle)]
    const along: [number, number] = [-Math.sin(angle), Math.cos(angle)]
    const surface = 1 / Math.hypot(up[0] / HEAD_RY, up[1] / HEAD_RZ)
    const ring = (radius: number, halfWidth: number, halfLength: number): [number, number, number][] =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((st): [number, number, number] => [
          sx * halfWidth,
          HEAD_Y + up[0] * radius + along[0] * st * halfLength,
          up[1] * radius + along[1] * st * halfLength,
        ]),
      )
    return hull([...ring(surface - 0.015, 0.023, 0.034), ...ring(surface + height, 0.009, 0.014)])
  })
}

// ---- Outfits ----

interface OutfitParts {
  /** In the outfit colour. */
  fabric: BufferGeometry[]
  /** In a darker tone of it: collar, pocket. */
  trim: BufferGeometry[]
  /** Bare arms and shoulders. */
  skin: BufferGeometry[]
  /** Drawstrings, or the shirt under a jacket. */
  detail: BufferGeometry[]
}

const collar = (radius: number, tube: number, y: number): BufferGeometry =>
  new TorusGeometry(radius, tube, 4, 10).rotateX(Math.PI / 2).scale(1, 1, 0.88).translate(0, y, 0)

function outfit(style: AvatarOutfit): OutfitParts {
  if (style === 'tanktop') {
    // Straps over the shoulders: the outline of the yoke at that distance from the neck, a little larger.
    const strap: [number, number][] = [
      [0.096, CHEST_Y - 0.004],
      [0.092, -0.05],
      [0.062, -0.016],
      [0, 0.001],
      [-0.062, -0.016],
      [-0.092, -0.05],
      [-0.096, CHEST_Y - 0.004],
    ]
    return {
      fabric: [lowerTorso(), prismHull(strap, 0.05, 0.088), prismHull(strap, -0.088, -0.05)],
      trim: [],
      skin: [yoke(), ...arms('shoulder'), ...arms('upper'), ...arms('lower')],
      detail: [],
    }
  }

  if (style === 'hoodie') {
    return {
      fabric: [
        yoke(),
        lowerTorso(),
        ...arms('shoulder', 0.004),
        ...arms('upper', 0.004),
        ...arms('lower', 0.004),
        // The hood, lying around the neck: higher at the back.
        new TorusGeometry(0.08, 0.03, 5, 10).rotateX(Math.PI / 2).rotateX(0.35).translate(0, 0.012, -0.014),
      ],
      trim: [box(0.094, 0.07, 0.012).translate(0, -0.238, torsoFront(-0.238) + 0.002)],
      skin: [],
      detail: [-1, 1].map((side) => box(0.008, 0.062, 0.008).translate(side * 0.026, -0.088, torsoFront(-0.088) + 0.003)),
    }
  }

  if (style === 'jacket') {
    // Open at the front: a strip of the shirt underneath shows from the neck to the waist.
    const strip = (lift: number): [number, number, number][] =>
      [-1, 1].flatMap((side): [number, number, number][] => [
        [side * 0.024, WAIST_Y, torsoFront(WAIST_Y) + lift],
        [side * 0.034, CHEST_Y, torsoFront(CHEST_Y) + lift],
        [side * 0.04, -0.012, torsoFront(-0.012) + lift],
      ])
    return {
      fabric: [yoke(), lowerTorso(), ...arms('shoulder', 0.005), ...arms('upper', 0.005), ...arms('lower', 0.005)],
      trim: [collar(0.07, 0.017, 0.012)],
      skin: [],
      detail: [hull([...strip(0.004), ...strip(-0.03)])],
    }
  }

  // T-shirt: short sleeves, bare forearms.
  return {
    fabric: [yoke(), lowerTorso(), ...arms('shoulder', 0.004), ...arms('upper', 0.004)],
    trim: [collar(0.06, 0.01, 0.002)],
    skin: arms('lower'),
    detail: [],
  }
}

// ---- Accessories ----

function sunglasses(): { lenses: BufferGeometry[]; glints: BufferGeometry[] } {
  const y = HEAD_Y + EYE_Y + 0.002
  const front = headRadius(EYE_Y) * Math.cos(FACET / 2) + 0.007
  const turn = 0.3
  const centre = 0.047
  const half = 0.036
  // Where a lens ends, towards the ear.
  const edgeX = centre + half * Math.cos(turn)
  const edgeZ = front - half * Math.sin(turn)
  const ear = HEAD_RZ * HEAD_SX + 0.004
  return {
    lenses: [
      ...[-1, 1].map((sx) =>
        chamferBox(half * 2, 0.048, 0.01, 0.003)
          .rotateY(sx * turn)
          .translate(sx * centre, y, front),
      ),
      box(0.03, 0.01, 0.008).translate(0, y + 0.01, front + 0.002),
      // The temples, from the lenses back to the ears.
      ...[-1, 1].map((sx) =>
        hull(
          [0.006, 0.016].flatMap((dy): [number, number, number][] => [
            [sx * (edgeX - 0.006), y + dy, edgeZ + 0.004],
            [sx * edgeX, y + dy, edgeZ - 0.004],
            [sx * (ear - 0.005), y + dy, -0.006],
            [sx * ear, y + dy, -0.006],
          ]),
        ),
      ),
    ],
    glints: [-1, 1].map((sx) =>
      box(0.022, 0.006, 0.002)
        .rotateZ(0.6)
        .translate(-0.012, 0.007, 0.006)
        .rotateY(sx * turn)
        .translate(sx * centre, y, front),
    ),
  }
}

function cap(): { crown: BufferGeometry[]; brim: BufferGeometry[] } {
  const rim = HEAD_Y + 0.05
  return {
    // Tipped forward a little: the rim is lower over the forehead.
    crown: [new SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, 1.2).rotateX(0.1).scale(CAP_RX, CAP_RY, CAP_RZ).translate(0, HEAD_Y, 0)],
    brim: [
      // High enough to leave the eyes free.
      new CylinderGeometry(1, 1, 0.016, 12).scale(0.108, 1, 0.1).rotateX(0.14).translate(0, rim + 0.006, 0.098),
      new CylinderGeometry(0.015, 0.018, 0.01, 6).rotateX(0.1).translate(0, HEAD_Y + CAP_RY, 0.017),
    ],
  }
}

function headphones(): { band: BufferGeometry[]; cushions: BufferGeometry[] } {
  // Wide enough to pass over any hair cap; the cups sit on the ears.
  const reach = HAIR_RX + 0.014
  return {
    band: [
      new TorusGeometry(1, 0.07, 5, 12, Math.PI).scale(reach, HAIR_RY + 0.017, 0.2).translate(0, HEAD_Y, 0),
      ...[-1, 1].map((side) =>
        new CylinderGeometry(0.043, 0.047, 0.034, 8).rotateZ(Math.PI / 2).translate(side * (reach + 0.006), HEAD_Y - 0.008, 0),
      ),
    ],
    cushions: [-1, 1].map((side) =>
      new CylinderGeometry(0.038, 0.038, 0.014, 8).rotateZ(Math.PI / 2).translate(side * (reach - 0.016), HEAD_Y - 0.008, 0),
    ),
  }
}

function flowerCrown(): { ring: BufferGeometry[]; petals: BufferGeometry[][]; hearts: BufferGeometry[] } {
  // A ring around the head above the forehead, a little lower at the back, with flowers on its outside.
  const rx = HAIR_RX * 0.85 + 0.006
  const rz = HAIR_RZ * 0.85 + 0.006
  const place = (geometry: BufferGeometry): BufferGeometry => geometry.rotateX(-0.1).translate(0, HEAD_Y + 0.088, 0)
  const petals: BufferGeometry[][] = [[], [], []]
  const hearts: BufferGeometry[] = []
  ;[0, 50, 100, 150, -150, -100, -50].forEach((around, index) => {
    const angle = degrees(around)
    const at: [number, number, number] = [rx * Math.sin(angle), 0, rz * Math.cos(angle)]
    petals[index % 3].push(
      place(new CylinderGeometry(0.022, 0.022, 0.009, 6).rotateX(Math.PI / 2).translate(0, 0, 0.006).rotateY(angle).translate(...at)),
    )
    hearts.push(
      place(new CylinderGeometry(0.009, 0.009, 0.006, 6).rotateX(Math.PI / 2).translate(0, 0, 0.013).rotateY(angle).translate(...at)),
    )
  })
  return {
    ring: [place(new TorusGeometry(1, 0.06, 4, 14).rotateX(Math.PI / 2).scale(rx, rx, rz))],
    petals,
    hearts,
  }
}

/** A glow stick closed into a ring, resting on the shoulders, a little lower at the front. */
function glowNecklace(): BufferGeometry[] {
  return [
    new TorusGeometry(1, 0.1, 5, 16).rotateX(Math.PI / 2).scale(0.104, 0.104, 0.074).rotateX(0.16).translate(0, -0.012, 0.004),
  ]
}

// ---- Putting an avatar together ----

function pick<Key extends string>(keys: readonly Key[], value: string, fallback: Key): Key {
  return (keys as readonly string[]).includes(value) ? (value as Key) : fallback
}

/** The look with every unknown key and colour replaced by its default. */
export function resolveAvatarLook(look: AvatarLook): {
  skinColor: string
  hair: AvatarHair
  hairColor: string
  outfit: AvatarOutfit
  outfitColor: string
  accessory: AvatarAccessory
} {
  return {
    skinColor: hexColor(look.skinColor) ?? AVATAR_DEFAULTS.skinColor,
    hair: pick(HAIR_KEYS, look.hair, AVATAR_DEFAULTS.hair),
    hairColor: hexColor(look.hairColor) ?? AVATAR_DEFAULTS.hairColor,
    outfit: pick(OUTFIT_KEYS, look.outfit, AVATAR_DEFAULTS.outfit),
    outfitColor: hexColor(look.outfitColor) ?? AVATAR_DEFAULTS.outfitColor,
    accessory: pick(ACCESSORY_KEYS, look.accessory, AVATAR_DEFAULTS.accessory),
  }
}

const FLOWER_COLORS = ['#f27ab0', COLORS.warmWhite, '#ff7a5c']
const MOUTH_COLOR = '#3b2420'
const LEAF_COLOR = '#4ade80'

/**
 * Everything to draw for a look, in the avatar's own space: one mesh per piece, no hierarchy.
 * Geometries and materials are shared and cached; do not dispose them.
 */
export function avatarPieces(look: AvatarLook): AvatarPiece[] {
  const { skinColor, hair: hairStyle, hairColor, outfit: outfitStyle, outfitColor, accessory } = resolveAvatarLook(look)
  const skin = colorMaterial(skinColor, AVATAR_DEFAULTS.skinColor)
  const fabric = colorMaterial(outfitColor, AVATAR_DEFAULTS.outfitColor)
  const pieces: AvatarPiece[] = []
  const add = (key: string, build: () => BufferGeometry[], material: Material): void => {
    const geometry = cached(key, build)
    if (geometry) pieces.push({ geometry, material })
  }

  add('head', headSkin, skin)
  add('eyes', eyes, MATERIALS.graphiteDark)
  add('eye-lights', eyeLights, MATERIALS.warmWhite)
  add('mouth', mouth, colorMaterial(MOUTH_COLOR, MOUTH_COLOR))

  const parts = (): OutfitParts => outfit(outfitStyle)
  add(`outfit:${outfitStyle}:fabric`, () => parts().fabric, fabric)
  if (outfitStyle !== 'tanktop') {
    add(`outfit:${outfitStyle}:trim`, () => parts().trim, colorMaterial(tone(outfitColor, 0.72), AVATAR_DEFAULTS.outfitColor))
  }
  if (outfitStyle === 'tshirt' || outfitStyle === 'tanktop') add(`outfit:${outfitStyle}:skin`, () => parts().skin, skin)
  if (outfitStyle === 'hoodie') add('outfit:hoodie:detail', () => parts().detail, MATERIALS.warmWhite)
  if (outfitStyle === 'jacket') {
    // The shirt under the jacket: light, unless the jacket itself is light.
    add('outfit:jacket:detail', () => parts().detail, luminance(outfitColor) > 0.62 ? MATERIALS.graphite : MATERIALS.warmWhite)
  }

  // The two rules between options: a cap hides the hair that would stick out of it,
  // and headphones replace the curls over the ears.
  const worn: Worn = accessory === 'cap' ? 'cap' : accessory === 'headphones' && hairStyle === 'curly' ? 'headphones' : 'nothing'
  if (hairStyle !== 'bald' && !(hairStyle === 'mohawk' && worn === 'cap')) {
    add(`hair:${hairStyle}:${worn}`, () => hair(hairStyle, worn), colorMaterial(hairColor, AVATAR_DEFAULTS.hairColor))
  }

  if (accessory === 'sunglasses') {
    add('sunglasses:lenses', () => sunglasses().lenses, MATERIALS.graphiteDark)
    add('sunglasses:glints', () => sunglasses().glints, MATERIALS.warmWhite)
  } else if (accessory === 'cap') {
    add('cap:crown', () => cap().crown, MATERIALS.graphiteLight)
    add('cap:brim', () => cap().brim, MATERIALS.lime)
  } else if (accessory === 'headphones') {
    add('headphones:band', () => headphones().band, MATERIALS.violet)
    add('headphones:cushions', () => headphones().cushions, MATERIALS.graphiteDark)
  } else if (accessory === 'flower_crown') {
    add('flowers:ring', () => flowerCrown().ring, colorMaterial(LEAF_COLOR, LEAF_COLOR))
    FLOWER_COLORS.forEach((color, index) => {
      add(`flowers:petals:${index}`, () => flowerCrown().petals[index], colorMaterial(color, color))
    })
    add('flowers:hearts', () => flowerCrown().hearts, MATERIALS.gold)
  } else if (accessory === 'glow_necklace') {
    // Lime, like the glow sticks of the festival; violet on a lime outfit, so it still shows.
    add('necklace', glowNecklace, distance(outfitColor, COLORS.lime) < 70 ? MATERIALS.violet : MATERIALS.lime)
  }

  return pieces
}

/** Triangles of a look, read from its geometry. */
export function avatarTriangles(look: AvatarLook): number {
  return avatarPieces(look).reduce((total, piece) => total + piece.geometry.attributes.position.count / 3, 0)
}
