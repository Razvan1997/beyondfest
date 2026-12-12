import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  type Group,
  LatheGeometry,
  type Material,
  Vector2,
} from 'three'
import { BlobShadow } from './BlobShadow'
import { MAX_FRAME_SECONDS, mergeParts } from './geometry'
import { MATERIALS } from './palette'

/**
 * Kinds that exist today. `coin_bundle` keeps its key from the server catalog, but what it shows is a
 * stack of festival tokens; `token` is one token on its own (badges, counters).
 * `emerald`, `diamond` and `crown` are P1 and still show the fallback object.
 */
export type CollectibleKind = 'coin_bundle' | 'token'

export interface CollectibleProps {
  kind: CollectibleKind
  shadow?: boolean
  /** The bob and the turn. Default true; false holds the piece still, in its rest pose. */
  animate?: boolean
}

// Metres. A token: twelve-sided, 0.14 across, 0.02 thick, a raised rim around a sunk face, a star on the face.
const TOKEN_RADIUS = 0.07
const TOKEN_THICKNESS = 0.02
const TOKEN_SIDES = 12
const EDGE_CHAMFER = 0.003
const RIM_WIDTH = 0.014
/** The inner wall of the rim leans in by this much, so it catches the light. */
const RIM_SLOPE = 0.004
const RELIEF = 0.004
const FACE_RADIUS = TOKEN_RADIUS - RIM_WIDTH - RIM_SLOPE
const STAR_OUTER = 0.044
const STAR_INNER = 0.021
const STAR_HEIGHT = 0.003

const STACK_COUNT = 6
const HOVER = 0.12
const BOB_AMPLITUDE = 0.03
const BOB_PERIOD = 2
const SPIN_SPEED = 0.7 // radians per second

/** The rim and the edge of a token lying flat (axis Y, centred). `both`: 168 triangles, `top`: 96, open below. */
function tokenBody(rims: 'top' | 'both'): BufferGeometry {
  const half = TOKEN_THICKNESS / 2
  const rimInner = TOKEN_RADIUS - RIM_WIDTH
  // Up the edge, in across the rim, down its inner wall: this order gives a lathe its outward faces.
  const upper = [
    new Vector2(TOKEN_RADIUS, half - EDGE_CHAMFER),
    new Vector2(TOKEN_RADIUS - EDGE_CHAMFER, half),
    new Vector2(rimInner, half),
    new Vector2(FACE_RADIUS, half - RELIEF),
  ]
  const lower =
    rims === 'both'
      ? upper.map((point) => new Vector2(point.x, -point.y)).reverse()
      : [new Vector2(TOKEN_RADIUS, -half)]
  return new LatheGeometry([...lower, ...upper], TOKEN_SIDES)
}

/** The sunk face of a token lying flat: a disc looking up (`top`) or down (`bottom`). 12 triangles. */
function tokenFace(side: 'top' | 'bottom'): BufferGeometry {
  const y = TOKEN_THICKNESS / 2 - RELIEF
  const disc = new CircleGeometry(FACE_RADIUS, TOKEN_SIDES)
  return side === 'top' ? disc.rotateX(-Math.PI / 2).translate(0, y, 0) : disc.rotateX(Math.PI / 2).translate(0, -y, 0)
}

/** The flat underside of a token that has its rim on top only. 12 triangles. */
function tokenUnderside(): BufferGeometry {
  return new CircleGeometry(TOKEN_RADIUS, TOKEN_SIDES).rotateX(Math.PI / 2).translate(0, -TOKEN_THICKNESS / 2, 0)
}

/**
 * The sign on a token: a five-pointed star standing on the sunk face, its sides leaning in. It lies on
 * the plane y = 0, rises upwards, and one of its points looks to +X. 30 triangles.
 */
function star(): BufferGeometry {
  const taper = 0.8
  const corner = (index: number, scale: number, y: number): [number, number, number] => {
    const angle = (index * Math.PI) / 5
    const radius = (index % 2 === 0 ? STAR_OUTER : STAR_INNER) * scale
    return [Math.cos(angle) * radius, y, -Math.sin(angle) * radius]
  }
  const positions: number[] = []
  for (let index = 0; index < 10; index += 1) {
    const base0 = corner(index, 1, 0)
    const base1 = corner(index + 1, 1, 0)
    const top0 = corner(index, taper, STAR_HEIGHT)
    const top1 = corner(index + 1, taper, STAR_HEIGHT)
    positions.push(...base0, ...base1, ...top1, ...base0, ...top1, ...top0, 0, STAR_HEIGHT, 0, ...top0, ...top1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** The star on the top face of a token lying flat, or on its bottom face (turned over around the star's own axis). */
function tokenStar(side: 'top' | 'bottom'): BufferGeometry {
  const y = TOKEN_THICKNESS / 2 - RELIEF
  return side === 'top' ? star().translate(0, y, 0) : star().rotateX(Math.PI).translate(0, -y, 0)
}

type Piece = readonly [geometry: BufferGeometry, material: Material]

interface Look {
  pieces: readonly Piece[]
  shadowRadius: number
  /** The turn of the piece at rest (and at the start of its spin), in radians around Y. */
  restTurn: number
}

/**
 * Six tokens in a stack and one on its edge, leaning against them. Gold, in two tones so the tokens of
 * the stack read one by one; the faces are graphite; the lime detail is the star of the leaning token.
 */
function bundleLook(): Look {
  // The whole bundle is shifted left, so stack + leaning token are centred on the origin.
  const stackX = -0.03
  const gold: BufferGeometry[] = []
  const goldDeep: BufferGeometry[] = []
  const face: BufferGeometry[] = []
  const lime: BufferGeometry[] = []

  // A fixed pattern of small offsets: the stack looks hand-made and the same in every capture.
  const offsets: [number, number, number][] = [
    [0, 0, 0],
    [0.007, -0.004, 0.4],
    [-0.005, 0.006, 0.15],
    [0.004, 0.005, 0.7],
    [-0.007, -0.003, 0.3],
    [0.003, -0.006, 0.55],
  ]
  offsets.forEach(([dx, dz, turn], index) => {
    const place = (piece: BufferGeometry): BufferGeometry =>
      piece.rotateY(turn).translate(stackX + dx, TOKEN_THICKNESS / 2 + index * TOKEN_THICKNESS, dz)
    if (index === STACK_COUNT - 1) {
      // The top token shows its face: rim, sunk face, a gold star.
      gold.push(place(tokenBody('top')), place(tokenUnderside()), place(tokenStar('top')))
      face.push(place(tokenFace('top')))
    } else {
      // Only the edge of the others shows: plain discs, in alternating tones.
      const disc = new CylinderGeometry(TOKEN_RADIUS, TOKEN_RADIUS, TOKEN_THICKNESS, TOKEN_SIDES)
      ;(index % 2 === 1 ? gold : goldDeep).push(place(disc))
    }
  })

  // One token on its edge, leaning against the stack.
  const stackHeight = STACK_COUNT * TOKEN_THICKNESS
  const lean = 0.31 // radians from vertical
  const footX =
    stackX + TOKEN_RADIUS + stackHeight * Math.tan(lean) + TOKEN_THICKNESS / 2 / Math.cos(lean) + 0.004
  // Faces to ±X (standing on its edge, the stars upright), then tipped towards the stack around its foot.
  const stand = (piece: BufferGeometry): BufferGeometry =>
    piece
      .rotateZ(Math.PI / 2)
      .translate(0, TOKEN_RADIUS, 0)
      .rotateZ(lean)
      .translate(footX, 0, 0.004)
  gold.push(stand(tokenBody('both')))
  face.push(stand(tokenFace('top')), stand(tokenFace('bottom')))
  lime.push(stand(tokenStar('top')), stand(tokenStar('bottom')))

  return {
    pieces: [
      [mergeParts(gold), MATERIALS.gold],
      [mergeParts(goldDeep), MATERIALS.goldDeep],
      [mergeParts(face), MATERIALS.graphite],
      [mergeParts(lime), MATERIALS.lime],
    ],
    shadowRadius: 0.17,
    // The leaning token comes to the front right and shows its face; the stack stays behind it, on the left.
    restTurn: -0.7,
  }
}

/** How far back the single token leans: its face looks a little up, towards a standing player. */
const TOKEN_TILT = 0.21

/** One token on its own, standing on its edge, its face to the front (+Z). The lime detail is its star. */
function tokenLook(): Look {
  const lowest = TOKEN_RADIUS * Math.cos(TOKEN_TILT) + (TOKEN_THICKNESS / 2) * Math.sin(TOKEN_TILT)
  // On its edge with the stars upright, the top face turned to the front, tipped back, lifted onto y = 0.
  const stand = (piece: BufferGeometry): BufferGeometry =>
    piece
      .rotateZ(Math.PI / 2)
      .rotateY(Math.PI / 2)
      .rotateX(-TOKEN_TILT)
      .translate(0, lowest, 0)
  return {
    pieces: [
      [stand(tokenBody('both')), MATERIALS.gold],
      [mergeParts([stand(tokenFace('top')), stand(tokenFace('bottom'))]), MATERIALS.graphite],
      [mergeParts([stand(tokenStar('top')), stand(tokenStar('bottom'))]), MATERIALS.lime],
    ],
    shadowRadius: 0.1,
    restTurn: 0,
  }
}

const BUILDERS: Record<CollectibleKind, () => Look> = { coin_bundle: bundleLook, token: tokenLook }
const looks = new Map<CollectibleKind, Look>()

function getLook(kind: CollectibleKind): Look {
  let look = looks.get(kind)
  if (!look) {
    look = BUILDERS[kind]()
    looks.set(kind, look)
  }
  return look
}

/**
 * A collectible floating above its spot: it bobs and turns slowly. Driven by time only, no taps.
 * With `animate` false it stays in its rest pose: at the hover height, turned to show its face.
 */
export function Collectible({ kind, shadow = true, animate = true }: CollectibleProps) {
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
