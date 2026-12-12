import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import {
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  type Group,
  type Material,
  MeshBasicMaterial,
  Shape,
  TorusGeometry,
} from 'three'
import { BlobShadow } from './BlobShadow'
import { box, chamferBox, hull, MAX_FRAME_SECONDS, mergeParts, prismHull } from './geometry'
import type { LandmarkKind } from './landmarkKinds'
import { COLORS, MATERIALS } from './palette'

/**
 * The landmarks of the festival map: small models of places, not buildings at scale. The same model is
 * a 3D sign in the camera screen and, rendered to a picture, the pin of that place on the map
 * (tools/models/markers.mjs). They are told apart by their outline first, by their accent colour second:
 *
 *   stage           a deck under a sloping roof on truss towers, speaker stacks, a screen; accent lime
 *   sponsor_stand   a market tent with a pointed roof, a counter and a blank board; accent violet
 *   prize_stand     an open counter with a wrapped gift, a dark backdrop in a gold arch, a star on top; accent gold
 *   announcement    a megaphone on a short leg, with three arcs of sound in front of it; accent lime
 *
 * No logo, no text, no real brand: the board of the stand is empty on purpose.
 * Origin on the floor, in the centre; the front faces +Z. Sizes in sizes.ts.
 * `animate` (default true) runs a slow motion; false holds the rest pose, with nothing moving.
 * The kinds and their sizes are in landmarkKinds.ts.
 */
export interface LandmarkProps {
  kind: LandmarkKind
  /** The slow motion of the piece: lights that pulse, a pennant or a star that sways, sound that spreads. Default true. */
  animate?: boolean
  shadow?: boolean
}

interface Piece {
  geometry: BufferGeometry
  material: Material
}

/** A group that the animation moves: its pieces are built around its own origin. */
interface MovingPart {
  position: [number, number, number]
  rotation: [number, number, number, 'YXZ']
  pieces: Piece[]
}

interface Look {
  fixed: Piece[]
  moving: MovingPart[]
  /** Contact shadow: radius along X, and how much shorter it is along Z. */
  shadow: { radius: number; depth: number }
  /** Puts the moving parts where they are after `seconds` of motion; null is the rest pose. */
  pose: (parts: readonly (Group | null)[], seconds: number | null) => void
}

/** The light of a stage lamp: see-through, drawn from both sides, never written to the depth buffer. */
const BEAM = new MeshBasicMaterial({
  color: COLORS.warmWhite,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
  toneMapped: false,
  side: DoubleSide,
})

/** Collects geometry per material; one merged mesh per material in the end. */
function kit(): { add: (material: Material, ...parts: BufferGeometry[]) => void; pieces: () => Piece[] } {
  const byMaterial = new Map<Material, BufferGeometry[]>()
  return {
    add(material, ...parts) {
      const list = byMaterial.get(material)
      if (list) list.push(...parts)
      else byMaterial.set(material, parts)
    },
    pieces: () => [...byMaterial].map(([material, parts]) => ({ material, geometry: mergeParts(parts) })),
  }
}

// ---- Stage ----

/** How far below the horizon the stage lamps point, in radians. */
const LAMP_PITCH = 1.1
const LAMP_X = [-0.33, -0.11, 0.11, 0.33]
/** Height of the roof's underside at a depth: it rises towards the front. */
const roofUnder = (z: number): number => 0.915 - 0.5 * (0.32 - z)

function buildStage(): Look {
  const { add, pieces } = kit()
  const { graphite, graphiteLight, graphiteDark, lime, warmWhite } = MATERIALS

  // The deck, its lighter floor and two steps at the front.
  add(graphite, chamferBox(0.96, 0.12, 0.5, 0.012).translate(0, 0.06, 0))
  add(graphiteLight, box(0.9, 0.012, 0.44).translate(0, 0.126, 0))
  add(graphiteDark, box(0.22, 0.08, 0.07).translate(0, 0.04, 0.285), box(0.22, 0.04, 0.07).translate(0, 0.02, 0.355))

  for (const side of [-1, 1]) {
    const x = side * 0.43
    // Front tower: two rails and a zigzag between them, in light metal. On a dark map the towers and
    // the beam they carry are what draws the outline of the stage.
    const bottom = 0.132
    const top = roofUnder(0.2)
    const rail = 0.034
    for (const offset of [-rail, rail]) {
      add(warmWhite, box(0.022, top - bottom, 0.022).translate(x + offset, (top + bottom) / 2, 0.2))
    }
    const braces = 5
    const rise = (top - bottom) / braces
    for (let index = 0; index < braces; index += 1) {
      const lean = (index % 2 === 0 ? 1 : -1) * Math.atan2(rail * 2, rise)
      add(
        warmWhite,
        box(0.016, Math.hypot(rail * 2, rise), 0.016)
          .rotateZ(lean)
          .translate(x, bottom + (index + 0.5) * rise, 0.2),
      )
    }
    // Back post.
    const backTop = roofUnder(-0.22)
    add(graphite, box(0.03, backTop - bottom, 0.03).translate(x, (backTop + bottom) / 2, -0.22))

    // Speaker stack on the ground, beside the deck.
    const stack = side * 0.575
    for (let level = 0; level < 3; level += 1) {
      const y = 0.075 + level * 0.155
      add(graphiteDark, box(0.15, 0.15, 0.14).translate(stack, y, 0.12))
      add(graphiteLight, new CylinderGeometry(0.048, 0.048, 0.008, 8).rotateX(Math.PI / 2).translate(stack, y, 0.194))
    }
  }

  // The roof: a slab that rises towards the audience, with a beam under its front edge.
  add(
    graphiteLight,
    prismHull(
      [
        [0.32, 0.955],
        [0.32, 0.915],
        [-0.3, 0.605],
        [-0.3, 0.645],
      ],
      -0.52,
      0.52,
    ),
  )
  add(warmWhite, box(1.04, 0.05, 0.04).translate(0, 0.895, 0.3))
  add(graphite, box(0.9, 0.03, 0.03).translate(0, roofUnder(-0.22) - 0.01, -0.22))

  // The screen at the back, with five level bars on it: the one lime detail.
  add(graphiteDark, box(0.8, 0.46, 0.025).translate(0, 0.37, -0.215))
  ;[0.14, 0.26, 0.19, 0.32, 0.11].forEach((height, index) => {
    add(lime, box(0.085, height, 0.012).translate((index - 2) * 0.13, 0.2 + height / 2, -0.196))
  })

  // Four lamps under the front beam, pointing down at the audience. Each has a halo and a beam that pulse.
  const halo = new CylinderGeometry(0.032, 0.032, 0.003, 8).rotateX(Math.PI / 2)
  const beam = new CylinderGeometry(0.085, 0.024, 0.42, 8, 1, true).translate(0, 0.21, 0).rotateX(Math.PI / 2)
  const moving: MovingPart[] = LAMP_X.map((x, index) => {
    const yaw = (index - 1.5) * 0.16
    const aim = (geometry: BufferGeometry): BufferGeometry => geometry.rotateX(LAMP_PITCH).rotateY(yaw).translate(x, 0.85, 0.31)
    add(
      graphiteDark,
      aim(new CylinderGeometry(0.03, 0.02, 0.06, 8).rotateX(Math.PI / 2)),
      box(0.012, 0.04, 0.012).translate(x, 0.872, 0.31),
    )
    add(warmWhite, aim(new CylinderGeometry(0.023, 0.023, 0.004, 8).rotateX(Math.PI / 2).translate(0, 0, 0.032)))
    // Just in front of the lens, along the direction the lamp points.
    const reach = 0.036
    return {
      position: [
        x + Math.sin(yaw) * Math.cos(LAMP_PITCH) * reach,
        0.85 - Math.sin(LAMP_PITCH) * reach,
        0.31 + Math.cos(yaw) * Math.cos(LAMP_PITCH) * reach,
      ],
      rotation: [LAMP_PITCH, yaw, 0, 'YXZ'],
      pieces: [
        { geometry: halo, material: warmWhite },
        { geometry: beam, material: BEAM },
      ],
    }
  })

  return {
    fixed: pieces(),
    moving,
    shadow: { radius: 0.78, depth: 0.62 },
    pose(parts, seconds) {
      parts.forEach((part, index) => {
        if (!part) return
        // Neighbours take turns: one swells while the next one fades. At rest every lamp is at its fullest.
        const level = seconds === null ? 1 : 0.5 + 0.5 * Math.sin(seconds * 2.2 + (index % 2) * Math.PI)
        const width = 0.7 + 0.35 * level
        part.scale.set(width, width, 0.5 + 0.5 * level)
      })
    },
  }
}

// ---- Sponsor stand ----

function buildSponsorStand(): Look {
  const { add, pieces } = kit()
  const { graphite, graphiteLight, graphiteDark, violet, warmWhite } = MATERIALS
  const eaves = 0.66

  // Four posts.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) add(graphiteLight, box(0.03, eaves, 0.03).translate(sx * 0.35, eaves / 2, sz * 0.29))
  }

  // The counter, with a lighter top, a violet stripe and two things left on it.
  add(graphite, chamferBox(0.62, 0.3, 0.16, 0.01).translate(0, 0.15, 0.22))
  add(graphiteLight, box(0.68, 0.02, 0.2).translate(0, 0.31, 0.22))
  add(violet, box(0.56, 0.05, 0.006).translate(0, 0.2, 0.302))
  add(warmWhite, box(0.07, 0.05, 0.05).translate(-0.18, 0.345, 0.22))
  add(graphiteDark, new CylinderGeometry(0.022, 0.018, 0.055, 6).translate(0.17, 0.3475, 0.24))

  // The board at the back: empty, in a dark frame. No logo and no text go on it.
  add(graphiteDark, box(0.56, 0.36, 0.012).translate(0, 0.42, -0.296))
  add(warmWhite, box(0.5, 0.3, 0.012).translate(0, 0.42, -0.288))

  // The pointed roof and the strip that hangs under its edge.
  add(violet, new ConeGeometry(Math.SQRT2, 0.36, 4, 1).rotateY(Math.PI / 4).scale(0.45, 1, 0.39).translate(0, eaves + 0.18, 0))
  for (const sz of [-1, 1]) add(warmWhite, box(0.9, 0.05, 0.012).translate(0, eaves - 0.02, sz * 0.384))
  for (const sx of [-1, 1]) add(warmWhite, box(0.012, 0.05, 0.756).translate(sx * 0.444, eaves - 0.02, 0))

  // A short mast on the peak; the pennant on it is the part that moves.
  const peak = eaves + 0.36
  add(graphiteLight, box(0.012, 0.14, 0.012).translate(0, peak + 0.06, 0))
  const pennant = hull([
    [0, 0.04, -0.004],
    [0, 0.04, 0.004],
    [0, -0.04, -0.004],
    [0, -0.04, 0.004],
    [0.13, 0, -0.002],
    [0.13, 0, 0.002],
  ])

  return {
    fixed: pieces(),
    moving: [{ position: [0, peak + 0.085, 0], rotation: [0, 0, 0, 'YXZ'], pieces: [{ geometry: pennant, material: violet }] }],
    shadow: { radius: 0.58, depth: 0.9 },
    pose(parts, seconds) {
      const pennantGroup = parts[0]
      if (!pennantGroup) return
      // It swings around the mast, as in a light wind; at rest it points to the right.
      pennantGroup.rotation.y = seconds === null ? 0 : Math.sin(seconds * 1.4) * 0.6 + Math.sin(seconds * 3.3) * 0.15
    },
  }
}

// ---- Prize stand ----

function buildPrizeStand(): Look {
  const { add, pieces } = kit()
  const { graphite, graphiteLight, graphiteDark, gold, goldDeep, warmWhite } = MATERIALS

  // An open counter: no roof, so it is never taken for the sponsor's tent.
  const top = 0.324
  add(graphite, chamferBox(0.72, 0.3, 0.3, 0.012).translate(0, 0.15, 0.05))
  add(graphiteLight, box(0.78, 0.024, 0.34).translate(0, top - 0.012, 0.055))
  add(gold, box(0.6, 0.06, 0.006).translate(0, 0.17, 0.202))

  // The wrapped gift, large enough to be the first thing seen on a map pin: a white box, a gold ribbon
  // around it both ways, a bow of two loops.
  const gift: [number, number, number] = [-0.1, top + 0.1, 0.06]
  add(warmWhite, box(0.24, 0.2, 0.24).translate(...gift))
  add(gold, box(0.246, 0.206, 0.06).translate(...gift), box(0.06, 0.206, 0.246).translate(...gift))
  for (const side of [-1, 1]) {
    add(
      gold,
      chamferBox(0.11, 0.05, 0.06, 0.01)
        .rotateZ(side * 0.55)
        .translate(gift[0] + side * 0.046, gift[1] + 0.128, gift[2]),
    )
  }
  // A second, smaller parcel.
  const parcel = (geometry: BufferGeometry): BufferGeometry => geometry.rotateY(0.4).translate(0.21, top + 0.055, 0.08)
  add(goldDeep, parcel(box(0.13, 0.11, 0.13)))
  add(warmWhite, parcel(box(0.134, 0.114, 0.034)))

  // Behind the counter: a dark backdrop with a round top, so the white gift stands out on any map, two
  // posts and a thick gold arch around it. The star on its top is the part that moves.
  const back = -0.13
  const span = 0.33
  const spring = 0.5
  const rim = 0.028
  for (const side of [-1, 1]) add(graphiteLight, box(0.044, spring, 0.044).translate(side * span, spring / 2, back))
  add(graphiteDark, box(span * 2, spring, 0.02).translate(0, spring / 2, back))
  add(
    graphiteDark,
    new CylinderGeometry(span, span, 0.02, 12, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, spring, back),
  )
  add(gold, new TorusGeometry(span, rim, 4, 12, Math.PI).translate(0, spring, back))
  const apex = spring + span + rim
  add(graphiteLight, box(0.02, 0.07, 0.02).translate(0, apex + 0.02, back))

  const outline = new Shape()
  for (let point = 0; point < 10; point += 1) {
    const radius = point % 2 === 0 ? 0.135 : 0.058
    const angle = Math.PI / 2 + (point * Math.PI) / 5
    if (point === 0) outline.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
    else outline.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  outline.closePath()
  const star = new ExtrudeGeometry(outline, { depth: 0.044, bevelEnabled: false }).translate(0, 0, -0.022)

  return {
    fixed: pieces(),
    moving: [{ position: [0, apex + 0.11, back], rotation: [0, 0, 0, 'YXZ'], pieces: [{ geometry: star, material: gold }] }],
    shadow: { radius: 0.5, depth: 0.62 },
    pose(parts, seconds) {
      const starGroup = parts[0]
      if (!starGroup) return
      // The star turns from side to side and swells a little; at rest it faces the front.
      starGroup.rotation.y = seconds === null ? 0 : Math.sin(seconds * 1.3) * 0.75
      starGroup.scale.setScalar(seconds === null ? 1 : 1 + 0.08 * Math.sin(seconds * 2.6))
    },
  }
}

// ---- Announcement ----

/** The megaphone is seen from its side: it points to the right (+X) and this much upwards, in radians. */
const HORN_TILT = 0.35
/** Where the megaphone tips: the top of its leg. [x, y] in the model. */
const HORN_PIVOT: [number, number] = [-0.16, 0.244]
/** The middle of the horn's mouth, from the pivot, in the megaphone's own frame (x along the horn). */
const HORN_MOUTH: [number, number] = [0.245, 0.085]
const SOUND_RADII = [0.075, 0.125, 0.175]

/** Where the sound starts and which way it goes, for a megaphone tipped by `tilt` radians. */
function soundOrigin(tilt: number): [number, number, number] {
  return [
    HORN_PIVOT[0] + HORN_MOUTH[0] * Math.cos(tilt) - HORN_MOUTH[1] * Math.sin(tilt),
    HORN_PIVOT[1] + HORN_MOUTH[0] * Math.sin(tilt) + HORN_MOUTH[1] * Math.cos(tilt),
    0,
  ]
}

function buildAnnouncement(): Look {
  const { add, pieces } = kit()
  const { graphite, graphiteLight, graphiteDark, lime, warmWhite } = MATERIALS

  // A round foot and a short leg.
  add(graphiteDark, new CylinderGeometry(0.085, 0.1, 0.024, 12).translate(HORN_PIVOT[0], 0.012, 0))
  add(graphiteLight, new CylinderGeometry(0.014, 0.014, HORN_PIVOT[1] - 0.024, 6).translate(HORN_PIVOT[0], (HORN_PIVOT[1] + 0.024) / 2, 0))

  // The megaphone, built around its pivot and pointing along +X: grip, body, horn, the dark of its mouth.
  const head = kit()
  const alongX = (geometry: BufferGeometry): BufferGeometry => geometry.rotateZ(-Math.PI / 2)
  head.add(graphiteDark, box(0.036, 0.09, 0.036).translate(0, 0.04, 0))
  head.add(graphite, alongX(new CylinderGeometry(0.042, 0.036, 0.1, 8)).translate(-0.02, HORN_MOUTH[1], 0))
  head.add(warmWhite, alongX(new CylinderGeometry(0.11, 0.04, 0.21, 12)).translate(0.135, HORN_MOUTH[1], 0))
  head.add(graphiteDark, alongX(new CylinderGeometry(0.094, 0.094, 0.006, 12)).translate(0.24, HORN_MOUTH[1], 0))

  // Three arcs of sound, the one lime detail: solid, so they also show on the map pin.
  const arcs = SOUND_RADII.map((radius) => new TorusGeometry(radius, 0.012, 4, 8, 1.3).rotateZ(-0.65).scale(1, 1, 2.4))

  return {
    fixed: pieces(),
    moving: [
      { position: [HORN_PIVOT[0], HORN_PIVOT[1], 0], rotation: [0, 0, HORN_TILT, 'YXZ'], pieces: head.pieces() },
      ...arcs.map(
        (geometry): MovingPart => ({
          position: soundOrigin(HORN_TILT),
          rotation: [0, 0, HORN_TILT, 'YXZ'],
          pieces: [{ geometry, material: lime }],
        }),
      ),
    ],
    shadow: { radius: 0.27, depth: 0.6 },
    pose(parts, seconds) {
      // The megaphone nods; the arcs follow its mouth and swell one after the other, from the inside out.
      // At rest it is still and the three arcs are at their own size.
      const tilt = HORN_TILT + (seconds === null ? 0 : 0.08 * Math.sin(seconds * 3))
      const [megaphone, ...sound] = parts
      if (megaphone) megaphone.rotation.z = tilt
      const [x, y] = soundOrigin(tilt)
      sound.forEach((arc, index) => {
        if (!arc) return
        const swell = seconds === null ? 0 : Math.sin(seconds * 3 - 0.5 - index * 0.9)
        // Along the horn's axis, away from the mouth.
        const out = 0.018 * swell
        arc.position.set(x + Math.cos(tilt) * out, y + Math.sin(tilt) * out, 0)
        arc.rotation.z = tilt
        arc.scale.setScalar(1 + 0.14 * swell)
      })
    },
  }
}

const BUILDERS: Record<LandmarkKind, () => Look> = {
  stage: buildStage,
  sponsor_stand: buildSponsorStand,
  prize_stand: buildPrizeStand,
  announcement: buildAnnouncement,
}
const looks = new Map<LandmarkKind, Look>()

/** Geometry is built once per kind, at first use, and shared by every instance. */
function getLook(kind: LandmarkKind): Look {
  let look = looks.get(kind)
  if (!look) {
    look = BUILDERS[kind]()
    looks.set(kind, look)
  }
  return look
}

/** A landmark standing on its spot. Its motion runs on time only; it listens to no taps and holds no game state. */
export function Landmark({ kind, animate = true, shadow = true }: LandmarkProps) {
  const look = getLook(kind)
  const parts = useRef<(Group | null)[]>([])
  const seconds = useRef(0)

  useLayoutEffect(() => {
    if (!animate) seconds.current = 0
    look.pose(parts.current, animate ? seconds.current : null)
  }, [animate, look])

  useFrame((_, delta) => {
    if (!animate) return
    seconds.current += Math.min(delta, MAX_FRAME_SECONDS)
    look.pose(parts.current, seconds.current)
  })

  return (
    <group dispose={null}>
      {shadow && (
        <group scale={[1, 1, look.shadow.depth]}>
          <BlobShadow radius={look.shadow.radius} />
        </group>
      )}
      {look.fixed.map((piece, index) => (
        <mesh key={index} geometry={piece.geometry} material={piece.material} />
      ))}
      {look.moving.map((part, index) => (
        <group
          key={index}
          position={part.position}
          rotation={part.rotation}
          ref={(group) => {
            parts.current[index] = group
          }}
        >
          {part.pieces.map((piece, pieceIndex) => (
            <mesh key={pieceIndex} geometry={piece.geometry} material={piece.material} />
          ))}
        </group>
      ))}
    </group>
  )
}
