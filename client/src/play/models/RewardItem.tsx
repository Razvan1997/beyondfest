import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import {
  Box3,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  type Group,
  LatheGeometry,
  type Material,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import { BlobShadow } from './BlobShadow'
import { box, chamferBox, MAX_FRAME_SECONDS, mergeParts } from './geometry'
import { MATERIALS } from './palette'
import type { RewardItemKind } from './rewardItemKinds'

/**
 * The things that come out of a chest and are not wealth: the prizes of the festival (docs/analiza/10).
 * They float, bob and turn like the coin bundle, and are in the same size class (about 0.2 to 0.3 m),
 * so any of them fits above an open chest as its reward.
 *
 * None of them is gold: gold is kept for wealth, and a prize has no value in G. Each one is told apart
 * by its outline first: a notched ticket, a T, a dome with a peak, a ring with a loose end, a cup with a
 * bent straw. The body that carries the outline is light or violet, so it reads on a dark screen; the dark
 * parts are rims and trims, so it also reads on a light one. One lime detail each.
 */
export type { RewardItemKind } from './rewardItemKinds'

export interface RewardItemProps {
  kind: RewardItemKind
  shadow?: boolean
  /** The bob and the turn. Default true; false holds the piece still, in its rest pose. */
  animate?: boolean
}

// The same float as the coin bundle (Collectible.tsx).
const HOVER = 0.12
const BOB_AMPLITUDE = 0.03
const BOB_PERIOD = 2
const SPIN_SPEED = 0.7 // radians per second

type Point = readonly [x: number, y: number]
type Layer = readonly [parts: BufferGeometry[], material: Material]
type Piece = readonly [geometry: BufferGeometry, material: Material]

interface Look {
  /** One merged geometry per material: one draw call each. */
  pieces: readonly Piece[]
  shadowRadius: number
  /** The turn of the piece at rest (and at the start of its spin), in radians around Y. */
  restTurn: number
}

/** An outline in the XY plane (it may be concave), extruded along Z from `zBack` to `zFront`. */
function plate(outline: readonly Point[], zBack: number, zFront: number): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)))
  return new ExtrudeGeometry(shape, { depth: zFront - zBack, bevelEnabled: false, steps: 1 }).translate(0, 0, zBack)
}

/** Points on a circle, from one angle to another (radians, both ends included). */
function arc(cx: number, cy: number, radius: number, from: number, to: number, segments: number): Point[] {
  const points: Point[] = []
  for (let index = 0; index <= segments; index += 1) {
    const angle = from + ((to - from) * index) / segments
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)])
  }
  return points
}

/**
 * Merges every layer, gives the whole object its pose, then seats it: lowest point on y = 0 and the
 * middle of its box on the axis it turns around.
 */
function finish(layers: readonly Layer[], pose: (geometry: BufferGeometry) => BufferGeometry): Piece[] {
  const pieces = layers.map(([parts, material]): Piece => [pose(mergeParts(parts)), material])
  const bounds = new Box3()
  for (const [geometry] of pieces) {
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
  }
  const centre = bounds.getCenter(new Vector3())
  for (const [geometry] of pieces) geometry.translate(-centre.x, -bounds.min.y, -centre.z)
  return pieces
}

// ---------------------------------------------------------------------------------------------------------
// voucher: a ticket. Light paper on a dark card that shows as a rim, a half-round bite out of each short
// edge, a lime stub behind the tear line, a star. Both faces are the same, so it is a ticket from any side.
// ---------------------------------------------------------------------------------------------------------

function buildVoucher(): Look {
  const halfWidth = 0.13
  const halfHeight = 0.075
  const corner = 0.012
  const bite = 0.027
  const rim = 0.012
  const card = 0.006 // half the thickness of the card
  const paper = card + 0.004
  const tear = 0.052 // x of the tear line
  const tearGap = 0.012

  const backing = plate(
    [
      [-halfWidth + corner, -halfHeight],
      [halfWidth - corner, -halfHeight],
      [halfWidth, -halfHeight + corner],
      ...arc(halfWidth, 0, bite, Math.PI * 1.5, Math.PI * 0.5, 5),
      [halfWidth, halfHeight - corner],
      [halfWidth - corner, halfHeight],
      [-halfWidth + corner, halfHeight],
      [-halfWidth, halfHeight - corner],
      ...arc(-halfWidth, 0, bite, Math.PI * 0.5, -Math.PI * 0.5, 5),
      [-halfWidth, -halfHeight + corner],
    ],
    -card,
    card,
  )

  // The paper follows the bites at the same distance as it follows the straight edges.
  const left = -halfWidth + rim
  const right = halfWidth - rim
  const top = halfHeight - rim
  const biteReach = Math.atan2(Math.sqrt((bite + rim) ** 2 - rim ** 2), rim)
  const main = plate(
    [
      [left, -top],
      [tear - tearGap / 2, -top],
      [tear - tearGap / 2, top],
      [left, top],
      ...arc(-halfWidth, 0, bite + rim, biteReach, -biteReach, 4),
    ],
    -paper,
    paper,
  )
  const stub = plate(
    [
      [tear + tearGap / 2, -top],
      [right, -top],
      ...arc(halfWidth, 0, bite + rim, Math.PI + biteReach, Math.PI - biteReach, 4),
      [right, top],
      [tear + tearGap / 2, top],
    ],
    -paper,
    paper,
  )

  const starX = -0.026
  const star: Point[] = []
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? 0.046 : 0.02
    const angle = Math.PI / 2 + (index * Math.PI) / 5
    star.push([starX + radius * Math.cos(angle), radius * Math.sin(angle)])
  }

  return {
    pieces: finish(
      [
        [[backing, plate(star, -paper - 0.003, paper + 0.003)], MATERIALS.graphite],
        [[main], MATERIALS.warmWhite],
        [[stub], MATERIALS.lime],
      ],
      // A little askew, and leaning back so its face looks up at the player.
      (geometry) => geometry.rotateZ(0.12).rotateX(-0.2),
    ),
    shadowRadius: 0.17,
    restTurn: 0.3,
  }
}

// ---------------------------------------------------------------------------------------------------------
// tshirt: a festival tee, flat and a little padded. Violet, grey collar and cuffs, three lime bars on the
// chest (sound levels). The bars go through, so the back has its print too.
// ---------------------------------------------------------------------------------------------------------

function buildTshirt(): Look {
  // Half of the outline, from the hem up to the collar; the other half is its mirror.
  const cuffLow: Point = [0.103, 0.082]
  const cuffHigh: Point = [0.125, 0.128]
  const half: Point[] = [[0.07, 0], [0.072, 0.1], cuffLow, cuffHigh, [0.037, 0.176], [0.027, 0.16], [0.011, 0.151]]
  const mirror = (points: readonly Point[]): Point[] => [...points].reverse().map(([x, y]): Point => [-x, y])
  const outline: Point[] = [...half, [0, 0.149], ...mirror(half)]

  const depth = 0.012
  const bevel = 0.007
  const surface = depth / 2 + bevel
  const body = new ExtrudeGeometry(new Shape(outline.map(([x, y]) => new Vector2(x, y))), {
    depth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: 0.005,
    bevelSegments: 1,
  }).translate(0, 0, -depth / 2)

  const trim = surface + 0.003
  // The collar: a band along the neckline, a little into the opening so it covers the padded edge.
  const collarHalf: Point[] = [[0.014, 0.1415], [0.032, 0.153], [0.048, 0.171], [0.053, 0.178], [0.03, 0.187], [0.0225, 0.165], [0.0094, 0.157]]
  const collar = plate([[0, 0.139], ...collarHalf, [0, 0.155], ...mirror(collarHalf)], -trim, trim)

  // The cuffs: a band across the end of each sleeve, a little past it on three sides.
  const edgeX = cuffHigh[0] - cuffLow[0]
  const edgeY = cuffHigh[1] - cuffLow[1]
  const edgeLength = Math.hypot(edgeX, edgeY)
  const along: Point = [edgeX / edgeLength, edgeY / edgeLength]
  const out: Point = [along[1], -along[0]]
  const corner = (from: Point, alongBy: number, outBy: number): Point => [
    from[0] + along[0] * alongBy + out[0] * outBy,
    from[1] + along[1] * alongBy + out[1] * outBy,
  ]
  const cuff: Point[] = [corner(cuffLow, -0.007, 0.007), corner(cuffHigh, 0.007, 0.007), corner(cuffHigh, 0.007, -0.013), corner(cuffLow, -0.007, -0.013)]

  const bars = (
    [
      [-0.02, 0.03],
      [0, 0.05],
      [0.02, 0.038],
    ] as const
  ).map(([x, height]) => box(0.013, height, 2 * trim).translate(x, 0.07 + height / 2, 0))

  return {
    pieces: finish(
      [
        [[body], MATERIALS.violet],
        [[collar, plate(cuff, -trim, trim), plate(mirror(cuff), -trim, trim)], MATERIALS.graphiteLight],
        [bars, MATERIALS.lime],
      ],
      (geometry) => geometry.rotateX(-0.2),
    ),
    shadowRadius: 0.17,
    restTurn: 0.3,
  }
}

// ---------------------------------------------------------------------------------------------------------
// cap: the cap of the avatar (avatar/avatarParts.ts), as an object of its own: graphite crown, lime peak
// and button. The light band around its base closes it from below and draws its outline where the crown
// has nothing light behind it (in front of the dark inside of a chest lid, on a dark screen).
// ---------------------------------------------------------------------------------------------------------

function buildCap(): Look {
  const radiusX = 0.082
  const height = 0.09
  const radiusZ = 0.09
  const crown = new SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(radiusX, height, radiusZ)
  const band = new CylinderGeometry(1, 1, 0.014, 12).scale(radiusX + 0.004, 1, radiusZ + 0.004).translate(0, 0.005, 0)
  // The peak: a flat oval, half of it inside the crown, dipping to the front.
  const peak = new CylinderGeometry(1, 1, 0.011, 12).scale(0.07, 1, 0.06).rotateX(0.16).translate(0, 0.012, 0.094)
  const button = new CylinderGeometry(0.012, 0.016, 0.009, 6).translate(0, height + 0.002, 0)

  return {
    pieces: finish(
      [
        [[crown], MATERIALS.graphiteLight],
        [[band], MATERIALS.warmWhite],
        [[peak, button], MATERIALS.lime],
      ],
      // Tipped forward: from a standing player's angle the top and the peak both show.
      (geometry) => geometry.rotateX(0.14),
    ),
    shadowRadius: 0.16,
    // The peak points to the front right: the outline of a cap, not of a bowl.
    restTurn: 0.9,
  }
}

// ---------------------------------------------------------------------------------------------------------
// wristband: the cloth band of a festival. A light band with dark edges and a woven row of violet
// diamonds, a lime clasp, and the two loose ends of the band past the clasp.
// ---------------------------------------------------------------------------------------------------------

function buildWristband(): Look {
  const outer = 0.08
  const inner = 0.072
  // Wider than a real band is for its loop: at the size of a thumbnail a thin loop reads as a ring.
  const height = 0.064
  const edge = 0.011
  const proud = 0.003
  const sides = 16
  /** The loop is not round: it has the shape of the wrist it was on. */
  const oval = 0.86
  // Half a facet of turn, so a flat face (not an edge) looks straight ahead, where the clasp sits.
  const lathe = (profile: readonly Point[]): BufferGeometry =>
    new LatheGeometry(
      profile.map(([radius, y]) => new Vector2(radius, y)),
      sides,
      -Math.PI / sides,
    ).scale(1, 1, oval)

  const core = lathe([
    [outer, 0],
    [outer, height],
    [inner, height],
    [inner, 0],
    [outer, 0],
  ])
  const outside = lathe([
    [outer, edge],
    [outer + proud, edge],
    [outer + proud, height - edge],
    [outer, height - edge],
  ])
  const inside = lathe([
    [inner, height - edge],
    [inner - proud, height - edge],
    [inner - proud, edge],
    [inner, edge],
  ])

  // Distance from the axis to the middle of a flat face of the outside.
  const face = (outer + proud) * Math.cos(Math.PI / sides)
  const diamonds: BufferGeometry[] = []
  for (let index = 2; index < sides; index += 2) {
    diamonds.push(
      box(0.022, 0.022, 0.004)
        .rotateZ(Math.PI / 4)
        .translate(0, height / 2, face + 0.0005)
        .rotateY((index * Math.PI * 2) / sides)
        .scale(1, 1, oval),
    )
  }

  const front = face * oval
  const clasp = chamferBox(0.04, height + 0.016, 0.024, 0.006).translate(0, height / 2, front + 0.004)

  // The two loose ends of the band: they leave the clasp, swing to the same side and droop, one lower than
  // the other. Each is given as [droop, swing], in radians.
  const ends = [
    [0.4, -0.75],
    [0.8, -0.2],
  ] as const
  const loose = (geometry: BufferGeometry, [droop, swing]: readonly [number, number]): BufferGeometry =>
    geometry
      .translate(0, 0, 0.026)
      .rotateX(droop)
      .rotateY(swing)
      .translate(0, height / 2, front + 0.01)
  const looseCores = ends.map((end) => loose(box(0.004, 0.042, 0.052), end))
  const looseCloth = ends.map((end) => loose(box(0.009, 0.026, 0.044), end))

  return {
    pieces: finish(
      [
        [[core, ...looseCores], MATERIALS.graphite],
        [[outside, inside, ...looseCloth], MATERIALS.warmWhite],
        [diamonds, MATERIALS.violet],
        [[clasp], MATERIALS.lime],
      ],
      // Tilted a little towards the front: the loop opens up, and the woven face still shows.
      (geometry) => geometry.rotateX(0.12).scale(1.1, 1.1, 1.1),
    ),
    shadowRadius: 0.16,
    restTurn: 0.35,
  }
}

// ---------------------------------------------------------------------------------------------------------
// drink: a soft drink to go. Violet cup with a light sleeve, a lid with a dark rim, a lime straw with a bend.
// ---------------------------------------------------------------------------------------------------------

function buildDrink(): Look {
  const cupHeight = 0.115
  const bottom = 0.031
  const top = 0.045
  const sides = 10
  const radiusAt = (y: number): number => bottom + ((top - bottom) * y) / cupHeight

  const cup = new CylinderGeometry(top, bottom, cupHeight, sides).translate(0, cupHeight / 2, 0)
  const sleeveLow = 0.034
  const sleeveHigh = 0.078
  const sleeve = new CylinderGeometry(radiusAt(sleeveHigh) + 0.003, radiusAt(sleeveLow) + 0.003, sleeveHigh - sleeveLow, sides).translate(
    0,
    (sleeveLow + sleeveHigh) / 2,
    0,
  )
  const lidRim = new CylinderGeometry(top + 0.006, top + 0.006, 0.012, sides).translate(0, cupHeight + 0.003, 0)
  const lidTop = new CylinderGeometry(0.028, top, 0.017, sides).translate(0, cupHeight + 0.0175, 0)

  // The straw: up through the lid, leaning, then a bend.
  const strawLength = 0.08
  const lean = 0.2
  const bend = 1.2
  const footX = 0.006
  const footY = cupHeight
  const straw = new CylinderGeometry(0.0065, 0.0065, strawLength, 6)
    .translate(0, strawLength / 2, 0)
    .rotateZ(-lean)
    .translate(footX, footY, 0)
  const tipLength = 0.038
  const tip = new CylinderGeometry(0.0065, 0.0065, tipLength, 6)
    .translate(0, tipLength / 2, 0)
    .rotateZ(-bend)
    .translate(footX + (strawLength - 0.004) * Math.sin(lean), footY + (strawLength - 0.004) * Math.cos(lean), 0)

  return {
    pieces: finish(
      [
        [[cup], MATERIALS.violet],
        [[sleeve, lidTop], MATERIALS.warmWhite],
        [[lidRim], MATERIALS.graphite],
        [[straw, tip], MATERIALS.lime],
      ],
      // Leaning a little, and a fifth larger than it was drawn: next to the others it looked small.
      (geometry) => geometry.rotateZ(-0.12).scale(1.2, 1.2, 1.2),
    ),
    shadowRadius: 0.13,
    restTurn: 0.25,
  }
}

const BUILDERS: Record<RewardItemKind, () => Look> = {
  voucher: buildVoucher,
  tshirt: buildTshirt,
  cap: buildCap,
  wristband: buildWristband,
  drink: buildDrink,
}

const looks = new Map<RewardItemKind, Look>()

/** Built once per kind, at first use, and shared by every instance. */
function getLook(kind: RewardItemKind): Look {
  let look = looks.get(kind)
  if (!look) {
    look = BUILDERS[kind]()
    looks.set(kind, look)
  }
  return look
}

/**
 * A prize floating above its spot: it bobs and turns slowly. Driven by time only, no taps.
 * With `animate` false it stays in its rest pose: at the hover height, turned to show its face.
 */
export function RewardItem({ kind, shadow = true, animate = true }: RewardItemProps) {
  const look = getLook(kind)
  const float = useRef<Group>(null)
  const time = useRef(0)

  const pose = (): void => {
    if (!float.current) return
    float.current.position.y = HOVER + Math.sin((time.current / BOB_PERIOD) * Math.PI * 2) * BOB_AMPLITUDE
    float.current.rotation.y = look.restTurn + time.current * SPIN_SPEED
  }

  // The first frame already shows the right pose; still means the rest pose, also when switched off half way.
  useLayoutEffect(() => {
    if (!animate) time.current = 0
    pose()
  })

  useFrame((_, delta) => {
    if (!animate) return
    time.current += Math.min(delta, MAX_FRAME_SECONDS)
    pose()
  })

  return (
    <group dispose={null}>
      {shadow && <BlobShadow radius={look.shadowRadius} />}
      <group ref={float}>
        {look.pieces.map(([geometry, material], index) => (
          <mesh key={index} geometry={geometry} material={material} />
        ))}
      </group>
    </group>
  )
}
