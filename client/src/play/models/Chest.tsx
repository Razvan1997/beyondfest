import { useFrame } from '@react-three/fiber'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  type BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  type Group,
  type Material,
  type Mesh,
  MeshBasicMaterial,
} from 'three'
import { BlobShadow } from './BlobShadow'
import {
  box,
  chamferBox,
  clamp01,
  easeOutBack,
  easeOutCubic,
  hull,
  MAX_FRAME_SECONDS,
  mergeParts,
  plateHull,
  prismHull,
} from './geometry'
import { COLORS, glowMaterial, MATERIALS } from './palette'
import { CHEST_SIZE } from './sizes'

export type ChestVariant = 'starter' | 'rare'

export interface ChestProps {
  /**
   * `starter` (default): graphite, dark straps, small gold corners, a lime hinge.
   * `rare`: the upper tier. Dark body in a light frame, gold arches over the ends of the lid, heavy gold
   * corner blocks and feet, a shield-shaped lock with a lime stone, a stronger light. Same size, same animation.
   */
  variant?: ChestVariant
  /** Server truth: true once the claim is confirmed. Never set it from a local tap. */
  open: boolean
  /** Called once, when the opening animation has finished. Not called for a chest mounted open. */
  onOpened?: () => void
  shadow?: boolean
  /** The reward: it rises out of the chest after the lid has opened. */
  children?: ReactNode
}

// Metres. The origin is on the floor, in the centre of the chest; the front faces +Z.
const WIDTH = CHEST_SIZE.width
const DEPTH = CHEST_SIZE.depth
const BODY_HEIGHT = 0.22
const LID_HEIGHT = CHEST_SIZE.height - BODY_HEIGHT
const WALL = 0.028
const HALF_WIDTH = WIDTH / 2
const HALF_DEPTH = DEPTH / 2

// Opening timeline, in seconds after `open` turns true.
const FLINCH_SECONDS = 0.15
const LID_SECONDS = 0.6
const LID_OPEN_ANGLE = (110 * Math.PI) / 180
const BEAM_START = 0.3
const BEAM_PEAK = FLINCH_SECONDS + LID_SECONDS
const BEAM_SETTLED = 1.4
const BEAM_PEAK_OPACITY = 0.62
const BEAM_REST_OPACITY = 0.24
const REWARD_SECONDS = 0.5
/** From `open` turning true to `onOpened`: flinch, lid, then the reward rising. */
export const CHEST_OPEN_SECONDS = FLINCH_SECONDS + LID_SECONDS + REWARD_SECONDS

// Closed chest: a short twitch every few seconds, to catch the eye.
const IDLE_PERIOD = 3
const IDLE_TWITCH_SECONDS = 0.32

// The glowing floor sits half-way up, so the gold shows from a standing player's angle, not only from above.
const FLOOR_Y = 0.12
const REWARD_START_Y = FLOOR_Y + 0.01
const REWARD_END_Y = BODY_HEIGHT + 0.1

/**
 * The light inside the RARE chest. The beam and the glowing floor both take this one colour, so this
 * line is the only one to change. The spec asks for gold; the alternative shown to the owner is COLORS.violet.
 */
const RARE_LIGHT_COLOR: string = COLORS.gold

/** The light that comes out of an open chest. */
interface Light {
  /** Colour of the beam and of the glowing floor. */
  color: string
  peakOpacity: number
  restOpacity: number
  /** Height of the beam, as a multiple of the starter's 0.42 m. */
  height: number
}

const STARTER_LIGHT: Light = {
  color: COLORS.gold,
  peakOpacity: BEAM_PEAK_OPACITY,
  restOpacity: BEAM_REST_OPACITY,
  height: 1,
}

/**
 * Stronger than the starter's: taller and denser. The settled opacity stays low enough for the reward,
 * which floats inside the beam, to keep its own colours.
 */
const RARE_LIGHT: Light = { color: RARE_LIGHT_COLOR, peakOpacity: 0.9, restOpacity: 0.4, height: 1.3 }

/** The lid in its own space, as [z, y]: the origin is the hinge line (back, bottom), z runs 0..DEPTH to the front. */
const LID_PROFILE: [number, number][] = [
  [0, 0],
  [0, 0.05],
  [0.045, 0.125],
  [0.12, LID_HEIGHT],
  [0.22, LID_HEIGHT],
  [0.295, 0.125],
  [DEPTH, 0.05],
  [DEPTH, 0],
]

interface Parts {
  body: BufferGeometry
  bodyDark: BufferGeometry
  bodyGold: BufferGeometry
  glowFloor: BufferGeometry
  hinge: BufferGeometry
  lid: BufferGeometry
  lidDark: BufferGeometry
  lidGold: BufferGeometry
  beam: BufferGeometry
  beamTexture: CanvasTexture
}

/** Two thin plates wrapped around each vertical corner of a rectangle (x: ±halfWidth, z: zMin..zMax). */
function cornerWraps(
  halfWidth: number,
  zMin: number,
  zMax: number,
  yMin: number,
  yMax: number,
  { length = 0.062, thickness = 0.008, outside = 0.005 } = {},
): BufferGeometry[] {
  const height = yMax - yMin
  const y = (yMin + yMax) / 2
  const wraps: BufferGeometry[] = []
  for (const sx of [-1, 1]) {
    for (const [zEdge, sz] of [
      [zMin, -1],
      [zMax, 1],
    ] as const) {
      wraps.push(
        box(length, height, thickness).translate(
          sx * (halfWidth + outside - length / 2),
          y,
          zEdge + sz * (outside - thickness / 2),
        ),
        box(thickness, height, length).translate(
          sx * (halfWidth + outside - thickness / 2),
          y,
          zEdge + sz * (outside - length / 2),
        ),
      )
    }
  }
  return wraps
}

let parts: Parts | undefined

function getParts(): Parts {
  if (parts) return parts

  // Body: four walls and a bottom, so the open chest has a real inside.
  const sideDepth = DEPTH - 2 * WALL + 0.004
  const body = mergeParts([
    chamferBox(WIDTH, BODY_HEIGHT, WALL, 0.007).translate(0, BODY_HEIGHT / 2, HALF_DEPTH - WALL / 2),
    chamferBox(WIDTH, BODY_HEIGHT, WALL, 0.007).translate(0, BODY_HEIGHT / 2, -(HALF_DEPTH - WALL / 2)),
    chamferBox(WALL, BODY_HEIGHT, sideDepth, 0.007).translate(HALF_WIDTH - WALL / 2, BODY_HEIGHT / 2, 0),
    chamferBox(WALL, BODY_HEIGHT, sideDepth, 0.007).translate(-(HALF_WIDTH - WALL / 2), BODY_HEIGHT / 2, 0),
    box(WIDTH - 2 * WALL + 0.004, 0.02, sideDepth).translate(0, 0.011, 0),
  ])

  // Two vertical straps (they continue over the lid) and the keyhole.
  const strapX = 0.13
  const strapWidth = 0.055
  const keyholeZ = HALF_DEPTH + 0.0135
  const bodyDark = mergeParts([
    ...[-strapX, strapX].flatMap((x) => [
      box(strapWidth, BODY_HEIGHT - 0.006, 0.008).translate(x, BODY_HEIGHT / 2, HALF_DEPTH + 0.003),
      box(strapWidth, BODY_HEIGHT - 0.006, 0.008).translate(x, BODY_HEIGHT / 2, -(HALF_DEPTH + 0.003)),
    ]),
    box(0.014, 0.032, 0.004).translate(0, 0.148, keyholeZ),
    new CylinderGeometry(0.012, 0.012, 0.004, 6).rotateX(Math.PI / 2).translate(0, 0.17, keyholeZ),
  ])

  const bodyGold = mergeParts([
    ...cornerWraps(HALF_WIDTH, -HALF_DEPTH, HALF_DEPTH, 0, 0.06),
    chamferBox(0.085, 0.09, 0.014, 0.004).translate(0, 0.16, HALF_DEPTH + 0.005),
  ])

  const glowFloor = box(WIDTH - 2 * WALL - 0.004, 0.006, DEPTH - 2 * WALL - 0.004).translate(0, FLOOR_Y - 0.003, 0)

  // The lime detail: a bar across the back, with a knob at each end that shows from the front.
  const hingeZ = -HALF_DEPTH - 0.004
  const hinge = mergeParts([
    new CylinderGeometry(0.013, 0.013, WIDTH + 0.02, 8).rotateZ(Math.PI / 2).translate(0, BODY_HEIGHT, hingeZ),
    ...[-1, 1].map((side) =>
      new CylinderGeometry(0.022, 0.022, 0.03, 8)
        .rotateZ(Math.PI / 2)
        .translate(side * (HALF_WIDTH + 0.021), BODY_HEIGHT, hingeZ),
    ),
  ])

  // Lid, in its own space: the origin is the hinge line (back, bottom), z runs 0..DEPTH to the front.
  const lidProfile = LID_PROFILE
  const lid = prismHull(lidProfile, -HALF_WIDTH, HALF_WIDTH, 0.008)

  const strapProfile = lidProfile.map(
    ([z, y]) =>
      // Slightly larger than the lid; its underside stays just inside the lid, so the two never flicker.
      [
        HALF_DEPTH + ((z - HALF_DEPTH) * (HALF_DEPTH + 0.007)) / HALF_DEPTH,
        Math.max(0.0015, (y * (LID_HEIGHT + 0.007)) / LID_HEIGHT),
      ] as const,
  )
  const lidDark = mergeParts([
    prismHull(strapProfile, -strapX - strapWidth / 2, -strapX + strapWidth / 2),
    prismHull(strapProfile, strapX - strapWidth / 2, strapX + strapWidth / 2),
    // The inside face of the lid, seen once it is open.
    box(WIDTH - 2 * WALL - 0.012, 0.004, DEPTH - 2 * WALL - 0.012).translate(0, -0.0005, HALF_DEPTH),
  ])

  const lidGold = mergeParts([
    ...cornerWraps(HALF_WIDTH, 0, DEPTH, 0.004, 0.046),
    // The hasp: it hangs over the lock plate and lifts with the lid.
    chamferBox(0.05, 0.06, 0.012, 0.004).translate(0, 0.012, DEPTH + 0.018),
  ])

  // The light: a truncated cone, open at both ends, fading towards the top. It starts on the glowing floor
  // and is still narrower than the opening at the rim, so it never cuts through the walls.
  const beamHeight = 0.42
  const beam = new CylinderGeometry(1.9, 1, beamHeight, 8, 1, true, Math.PI / 8)
    .scale(0.17, 1, 0.105)
    .translate(0, beamHeight / 2, 0)

  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (context) {
    // Canvas top = top of the cone.
    const gradient = context.createLinearGradient(0, 0, 0, 64)
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0)')
    gradient.addColorStop(1, 'rgba(255, 255, 255, 1)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 4, 64)
  }

  parts = {
    body,
    bodyDark,
    bodyGold,
    glowFloor,
    hinge,
    lid,
    lidDark,
    lidGold,
    beam,
    beamTexture: new CanvasTexture(canvas),
  }
  return parts
}

// ---------------------------------------------------------------------------------------------------------
// The rare look. The walls, the lid shell, the glowing floor and the beam are the starter's; everything
// else is built here. Gold: the arches over the two ends of the lid, the short band in the middle, the
// corner blocks, the feet, the shield-shaped lock, the rivets. Light graphite: the frame of the body, the
// riveted bands of the lid, the hinge. Lime: only the stone on the lock.
// ---------------------------------------------------------------------------------------------------------

/** Width of the gold arch at each end of the lid, and how far it stands out of the lid. */
const ARCH_WIDTH = 0.052
const ARCH_GROW = 0.01
/** The riveted band next to each arch. */
const BAND_WIDTH = 0.034
const BAND_GROW = 0.005
/** How far the frame of the body stands out of the walls. */
const FRAME_OUT = 0.006
const RIM_BOTTOM = 0.164
/** 16 mm below the lid: when the lid opens, its back edge and its back corner blocks turn down into this gap. */
const RIM_TOP = 0.204

/** The lid profile with its front, back and top moved out by `grow` metres (in, when negative). */
function grownLidProfile(grow: number): [number, number][] {
  return LID_PROFILE.map(([z, y]) => [
    HALF_DEPTH + ((z - HALF_DEPTH) * (HALF_DEPTH + grow)) / HALF_DEPTH,
    // The underside stays just inside the lid, so the two never flicker.
    Math.max(0.0015, (y * (LID_HEIGHT + grow)) / LID_HEIGHT),
  ])
}

/** A rivet: a low six-sided cone whose base sits on the origin, pointing up (+Y). 6 triangles. */
function stud(): BufferGeometry {
  const height = 0.006
  return new ConeGeometry(0.0105, height, 6, 1, true).translate(0, height / 2 - 0.001, 0)
}

/** Four bars around the body, between two heights, standing out of the walls by FRAME_OUT. */
function frameBand(yMin: number, yMax: number): BufferGeometry[] {
  const height = yMax - yMin
  const y = (yMin + yMax) / 2
  const thickness = 0.01
  const offset = FRAME_OUT - thickness / 2
  return [
    box(WIDTH + 2 * FRAME_OUT, height, thickness).translate(0, y, HALF_DEPTH + offset),
    box(WIDTH + 2 * FRAME_OUT, height, thickness).translate(0, y, -(HALF_DEPTH + offset)),
    // Between the front and the back bar, so no two faces share a plane.
    box(thickness, height, DEPTH + 2 * (FRAME_OUT - thickness)).translate(HALF_WIDTH + offset, y, 0),
    box(thickness, height, DEPTH + 2 * (FRAME_OUT - thickness)).translate(-(HALF_WIDTH + offset), y, 0),
  ]
}

/** A heavy foot under one corner of the body: a block whose two outer faces lean in at the top. */
function foot(sx: number, sz: number): BufferGeometry {
  const inside = 0.07
  const points: [number, number, number][] = []
  const ring = (y: number, out: number): void => {
    for (const x of [HALF_WIDTH + out, HALF_WIDTH - inside]) {
      for (const z of [HALF_DEPTH + out, HALF_DEPTH - inside]) points.push([sx * x, y, sz * z])
    }
  }
  ring(0, 0.016)
  ring(0.038, 0.016)
  ring(0.064, 0.009)
  return hull(points)
}

interface RareParts {
  bodyDark: BufferGeometry
  bodyFrame: BufferGeometry
  bodyGold: BufferGeometry
  gem: BufferGeometry
  lidShell: BufferGeometry
  lidInside: BufferGeometry
  lidBands: BufferGeometry
  lidGold: BufferGeometry
}

let rareParts: RareParts | undefined

function getRareParts(): RareParts {
  if (rareParts) return rareParts
  const starter = getParts()

  // --- Body ---

  // The lock: a shield with a bevelled edge. On its face, top to bottom: the stone in a dark setting,
  // then the keyhole.
  const lockZ = HALF_DEPTH + 0.016
  const lock = plateHull(
    [
      [-0.058, 0.214],
      [0.058, 0.214],
      [0.07, 0.202],
      [0.07, 0.125],
      [0, 0.064],
      [-0.07, 0.125],
      [-0.07, 0.202],
    ],
    HALF_DEPTH - 0.002,
    lockZ,
    0.006,
  )
  const gemY = 0.168
  const diamond = (halfWidth: number, halfHeight: number): [number, number][] => [
    [0, gemY + halfHeight],
    [halfWidth, gemY],
    [0, gemY - halfHeight],
    [-halfWidth, gemY],
  ]
  const setting = plateHull(diamond(0.033, 0.039), lockZ - 0.002, lockZ + 0.004, 0.003)
  // The lime detail: a table-cut stone, pointed up and down.
  const gemZ = lockZ + 0.003
  const gem = hull([
    ...diamond(0.025, 0.031).map(([x, y]) => [x, y, gemZ] as [number, number, number]),
    ...diamond(0.011, 0.014).map(([x, y]) => [x, y, gemZ + 0.013] as [number, number, number]),
  ])

  const bodyDark = mergeParts([
    starter.body,
    setting,
    box(0.011, 0.028, 0.004).translate(0, 0.096, lockZ + 0.0015),
    new CylinderGeometry(0.0105, 0.0105, 0.004, 6).rotateX(Math.PI / 2).translate(0, 0.112, lockZ + 0.0015),
  ])

  // The frame: a band under the rim, a band along the floor, a post on every corner. The hinge is part of
  // it (plain graphite on this chest): a bar across the back with two knuckles, hidden from the front.
  const hingeZ = -HALF_DEPTH - 0.004
  const bodyFrame = mergeParts([
    ...frameBand(RIM_BOTTOM, RIM_TOP),
    ...frameBand(0.012, 0.042),
    ...cornerWraps(HALF_WIDTH, -HALF_DEPTH, HALF_DEPTH, 0.058, RIM_TOP, { length: 0.052, thickness: 0.012, outside: 0.008 }),
    new CylinderGeometry(0.012, 0.012, 0.32, 6).rotateZ(Math.PI / 2).translate(0, BODY_HEIGHT, hingeZ),
    ...[-0.09, 0.09].map((x) =>
      new CylinderGeometry(0.02, 0.02, 0.05, 6).rotateZ(Math.PI / 2).translate(x, BODY_HEIGHT, hingeZ),
    ),
  ])

  const rimY = (RIM_BOTTOM + RIM_TOP) / 2
  const bodyGold = mergeParts([
    ...[-1, 1].flatMap((sx) => [foot(sx, -1), foot(sx, 1)]),
    lock,
    // Rivets on the band under the rim: front, back, sides.
    ...[-0.165, -0.11, 0.11, 0.165].flatMap((x) => [
      stud().rotateX(Math.PI / 2).translate(x, rimY, HALF_DEPTH + FRAME_OUT),
      stud().rotateX(-Math.PI / 2).translate(x, rimY, -(HALF_DEPTH + FRAME_OUT)),
    ]),
    ...[-0.075, 0.075].flatMap((z) => [
      stud().rotateZ(-Math.PI / 2).translate(HALF_WIDTH + FRAME_OUT, rimY, z),
      stud().rotateZ(Math.PI / 2).translate(-(HALF_WIDTH + FRAME_OUT), rimY, z),
    ]),
  ])

  // --- Lid, in its own space (origin on the hinge line) ---

  // Each end of the lid: a gold arch, closed by a plate in the colour of the lid that leaves only the rim
  // of the arch showing. (A dark plate reads as a hole through the arch, like a basket handle.)
  const archOuter = HALF_WIDTH + 0.006
  const archInner = HALF_WIDTH - ARCH_WIDTH
  const bandInner = archInner - BAND_WIDTH
  const archProfile = grownLidProfile(ARCH_GROW)
  const endPlateProfile = grownLidProfile(-0.024)
  const bandProfile = grownLidProfile(BAND_GROW)

  // The inside face of the lid, seen once it is open: dark, so the reward in front of it keeps its outline,
  // with a narrow gold strip under each arch.
  const insideWidth = WIDTH - 2 * WALL - 0.012
  const insideDepth = DEPTH - 2 * WALL - 0.012
  const insideGold = 0.028
  const lidShell = mergeParts([
    starter.lid,
    prismHull(endPlateProfile, archOuter - 0.002, archOuter + 0.003),
    prismHull(endPlateProfile, -archOuter - 0.003, -archOuter + 0.002),
  ])
  const lidInside = box(insideWidth - 2 * insideGold, 0.004, insideDepth).translate(0, -0.0005, HALF_DEPTH)

  const lidBands = mergeParts([
    prismHull(bandProfile, bandInner, archInner),
    prismHull(bandProfile, -archInner, -bandInner),
  ])

  // One rivet in the middle of each of the five upper faces of a band.
  const bandX = (bandInner + archInner) / 2
  const rivets: BufferGeometry[] = []
  for (const x of [-bandX, bandX]) {
    for (let index = 1; index <= 5; index += 1) {
      const [z0, y0] = bandProfile[index]
      const [z1, y1] = bandProfile[index + 1]
      // The face runs from the back to the front; its outward normal is (y: z1 - z0, z: y0 - y1).
      rivets.push(
        stud()
          .rotateX(Math.atan2(y0 - y1, z1 - z0))
          .translate(x, (y0 + y1) / 2, (z0 + z1) / 2),
      )
    }
  }

  // The short band in the middle: from the front of the top face down to the front edge, above the lock.
  const middleProfile: [number, number][] = [[0.185, LID_HEIGHT + 0.007], ...grownLidProfile(0.007).slice(4)]

  // The corner blocks, at the foot of each arch, standing out of the lid by `blockOut` on both outer sides.
  // Open, the back ones hang just behind the back wall, above the frame (see RIM_TOP).
  const block = 0.07
  const blockOut = 0.012
  const blockX = HALF_WIDTH + blockOut - block / 2
  const lidGold = mergeParts([
    prismHull(archProfile, archInner, archOuter),
    prismHull(archProfile, -archOuter, -archInner),
    prismHull(middleProfile, -0.024, 0.024),
    ...[-blockX, blockX].flatMap((x) => [
      chamferBox(block, 0.056, block, 0.008).translate(x, 0.03, DEPTH + blockOut - block / 2),
      chamferBox(block, 0.056, block, 0.008).translate(x, 0.03, block / 2 - blockOut),
    ]),
    ...[-1, 1].map((side) =>
      box(insideGold, 0.004, insideDepth).translate(side * (insideWidth - insideGold) * 0.5, -0.0005, HALF_DEPTH),
    ),
    ...rivets,
  ])

  rareParts = { bodyDark, bodyFrame, bodyGold, gem, lidShell, lidInside, lidBands, lidGold }
  return rareParts
}

type Piece = readonly [geometry: BufferGeometry, material: Material]

/** Everything that differs between the variants: what is drawn, and the light that comes out. */
interface Look {
  /** The parts that never move. */
  fixed: readonly Piece[]
  /** The parts that turn with the lid, in the lid's own space. */
  lid: readonly Piece[]
  light: Light
}

const looks = new Map<ChestVariant, Look>()

function getLook(variant: ChestVariant): Look {
  let look = looks.get(variant)
  if (look) return look
  const starter = getParts()
  if (variant === 'rare') {
    const rare = getRareParts()
    look = {
      fixed: [
        [rare.bodyDark, MATERIALS.graphiteDark],
        [rare.bodyFrame, MATERIALS.graphiteLight],
        [rare.bodyGold, MATERIALS.gold],
        [rare.gem, MATERIALS.lime],
        [starter.glowFloor, glowMaterial(RARE_LIGHT.color)],
      ],
      lid: [
        [rare.lidShell, MATERIALS.graphite],
        [rare.lidInside, MATERIALS.graphiteDark],
        [rare.lidBands, MATERIALS.graphiteLight],
        [rare.lidGold, MATERIALS.gold],
      ],
      light: RARE_LIGHT,
    }
  } else {
    look = {
      fixed: [
        [starter.body, MATERIALS.graphite],
        [starter.bodyDark, MATERIALS.graphiteDark],
        [starter.bodyGold, MATERIALS.gold],
        [starter.glowFloor, MATERIALS.goldGlow],
        [starter.hinge, MATERIALS.lime],
      ],
      lid: [
        [starter.lid, MATERIALS.graphiteLight],
        [starter.lidDark, MATERIALS.graphiteDark],
        [starter.lidGold, MATERIALS.gold],
      ],
      light: STARTER_LIGHT,
    }
  }
  looks.set(variant, look)
  return look
}

interface Rig {
  rig: Group | null
  lid: Group | null
  beam: Mesh | null
  beamMaterial: MeshBasicMaterial
  reward: Group | null
}

/**
 * Sets every moving part from the two clocks. `openTime` is the time since the chest started to open
 * (Infinity for a chest that was mounted open), or null while it is closed.
 */
function applyPose(target: Rig, light: Light, openTime: number | null, idleTime: number): void {
  let lidAngle = 0
  let squash = 0
  let wiggle = 0
  let hop = 0
  let beamHeight = 0
  let beamOpacity = 0
  let reward = 0

  if (openTime === null) {
    const phase = idleTime % IDLE_PERIOD
    const start = IDLE_PERIOD - IDLE_TWITCH_SECONDS
    if (phase > start) {
      const u = (phase - start) / IDLE_TWITCH_SECONDS
      wiggle = Math.sin(u * Math.PI * 4) * 0.04 * (1 - u)
      hop = Math.sin(u * Math.PI) * 0.012
      lidAngle = Math.sin(u * Math.PI) * 0.06
    }
  } else {
    if (openTime < FLINCH_SECONDS) squash = Math.sin((openTime / FLINCH_SECONDS) * Math.PI)
    lidAngle = LID_OPEN_ANGLE * easeOutBack(clamp01((openTime - FLINCH_SECONDS) / LID_SECONDS))
    const rise = clamp01((openTime - BEAM_START) / (BEAM_PEAK - BEAM_START))
    beamHeight = easeOutCubic(rise)
    const settle = clamp01((openTime - BEAM_PEAK) / (BEAM_SETTLED - BEAM_PEAK))
    beamOpacity =
      rise < 1 ? light.peakOpacity * rise : light.peakOpacity + (light.restOpacity - light.peakOpacity) * settle
    reward = easeOutCubic(clamp01((openTime - BEAM_PEAK) / REWARD_SECONDS))
  }

  if (target.rig) {
    target.rig.scale.set(1 + 0.04 * squash, 1 - 0.08 * squash, 1 + 0.04 * squash)
    target.rig.rotation.z = wiggle
    target.rig.position.y = hop
  }
  // The lid turns on the hinge line: its front edge goes up and back.
  if (target.lid) target.lid.rotation.x = -lidAngle
  if (target.beam) {
    target.beam.visible = beamOpacity > 0.001
    target.beam.scale.y = Math.max(0.02, beamHeight * light.height)
  }
  target.beamMaterial.opacity = beamOpacity
  if (target.reward) {
    target.reward.visible = reward > 0
    target.reward.position.y = REWARD_START_Y + (REWARD_END_Y - REWARD_START_Y) * reward
    target.reward.scale.setScalar(0.4 + 0.6 * reward)
  }
}

/**
 * The chest. It holds no game state and listens to no taps: `open` comes from the server.
 * Mounted with `open` already true it simply appears open (a chest this player opened before).
 * Both variants share the size, the pivot and the opening timeline; only the look and the light differ.
 */
export function Chest({ variant = 'starter', open, onOpened, shadow = true, children }: ChestProps) {
  const geometry = getParts()
  const look = getLook(variant)
  const light = look.light
  const rig = useRef<Group>(null)
  const lid = useRef<Group>(null)
  const beam = useRef<Mesh>(null)
  const reward = useRef<Group>(null)

  // Its opacity is animated per chest, so this one material is not shared. Its colour is the variant's light.
  const beamMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        color: getLook(variant).light.color,
        map: geometry.beamTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    [geometry, variant],
  )
  useEffect(() => () => beamMaterial.dispose(), [beamMaterial])

  const onOpenedRef = useRef(onOpened)
  useEffect(() => {
    onOpenedRef.current = onOpened
  })

  const clock = useRef({ open, openTime: open ? Infinity : 0, idleTime: 0, notified: open })

  const pose = (): void => {
    const state = clock.current
    applyPose(
      { rig: rig.current, lid: lid.current, beam: beam.current, beamMaterial, reward: reward.current },
      light,
      state.open ? state.openTime : null,
      state.idleTime,
    )
  }

  // The first frame already shows the right state, even before the render loop ticks.
  useLayoutEffect(pose)

  useFrame((_, delta) => {
    const state = clock.current
    const step = Math.min(delta, MAX_FRAME_SECONDS)
    if (open !== state.open) {
      state.open = open
      state.openTime = 0
      state.idleTime = 0
      state.notified = false
    } else if (state.open) {
      state.openTime += step
    } else {
      state.idleTime += step
    }
    pose()
    if (state.open && !state.notified && state.openTime >= CHEST_OPEN_SECONDS) {
      state.notified = true
      onOpenedRef.current?.()
    }
  })

  return (
    <group dispose={null}>
      {shadow && <BlobShadow radius={0.38} />}
      <group ref={rig}>
        {look.fixed.map(([partGeometry, material], index) => (
          <mesh key={index} geometry={partGeometry} material={material} />
        ))}
        <group ref={lid} position={[0, BODY_HEIGHT, -HALF_DEPTH]}>
          {look.lid.map(([partGeometry, material], index) => (
            <mesh key={index} geometry={partGeometry} material={material} />
          ))}
        </group>
        <mesh ref={beam} geometry={geometry.beam} material={beamMaterial} position-y={FLOOR_Y} renderOrder={2} />
        <group ref={reward}>{children}</group>
      </group>
    </group>
  )
}
