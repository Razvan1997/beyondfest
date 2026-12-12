import { useFrame } from '@react-three/fiber'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  type Group,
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
  MAX_FRAME_SECONDS,
  mergeParts,
  prismHull,
} from './geometry'
import { COLORS, MATERIALS } from './palette'
import { CHEST_SIZE } from './sizes'

export type ChestVariant = 'starter' | 'rare'

export interface ChestProps {
  /** `rare` is a P1 recolour; until it exists it renders the starter look. */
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
function cornerWraps(halfWidth: number, zMin: number, zMax: number, yMin: number, yMax: number): BufferGeometry[] {
  const length = 0.062
  const thickness = 0.008
  const outside = 0.005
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
  const lidProfile: [number, number][] = [
    [0, 0],
    [0, 0.05],
    [0.045, 0.125],
    [0.12, LID_HEIGHT],
    [0.22, LID_HEIGHT],
    [0.295, 0.125],
    [DEPTH, 0.05],
    [DEPTH, 0],
  ]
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
function applyPose(target: Rig, openTime: number | null, idleTime: number): void {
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
      rise < 1 ? BEAM_PEAK_OPACITY * rise : BEAM_PEAK_OPACITY + (BEAM_REST_OPACITY - BEAM_PEAK_OPACITY) * settle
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
    target.beam.scale.y = Math.max(0.02, beamHeight)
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
 */
export function Chest({ open, onOpened, shadow = true, children }: ChestProps) {
  const geometry = getParts()
  const rig = useRef<Group>(null)
  const lid = useRef<Group>(null)
  const beam = useRef<Mesh>(null)
  const reward = useRef<Group>(null)

  // Its opacity is animated per chest, so this one material is not shared.
  const beamMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        color: COLORS.gold,
        map: geometry.beamTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    [geometry],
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
        <mesh geometry={geometry.body} material={MATERIALS.graphite} />
        <mesh geometry={geometry.bodyDark} material={MATERIALS.graphiteDark} />
        <mesh geometry={geometry.bodyGold} material={MATERIALS.gold} />
        <mesh geometry={geometry.glowFloor} material={MATERIALS.goldGlow} />
        <mesh geometry={geometry.hinge} material={MATERIALS.lime} />
        <group ref={lid} position={[0, BODY_HEIGHT, -HALF_DEPTH]}>
          <mesh geometry={geometry.lid} material={MATERIALS.graphiteLight} />
          <mesh geometry={geometry.lidDark} material={MATERIALS.graphiteDark} />
          <mesh geometry={geometry.lidGold} material={MATERIALS.gold} />
        </group>
        <mesh ref={beam} geometry={geometry.beam} material={beamMaterial} position-y={FLOOR_Y} renderOrder={2} />
        <group ref={reward}>{children}</group>
      </group>
    </group>
  )
}
