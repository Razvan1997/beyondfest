import { type BufferGeometry, CylinderGeometry, LatheGeometry, Matrix4, type Mesh, Vector2, Vector3 } from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { chamferBox, hull, mergeParts } from './geometry'

/**
 * The accessories of the NPC that are fitted to the surfaces of the model file (Npc.tsx): the explorer's
 * brimmed hat, backpack and shoulder straps, the barista's folded cap and apron. They are built once from
 * the triangles of the file, in the space of the part they sit on (the head or the torso, both with z up
 * and the face towards -y), so they follow the skeleton in every state like the part itself.
 * Every shell is measured against the surface it covers and pushed a few millimetres out of it:
 * nothing floats and nothing goes into the body.
 */

type Triangle = readonly [Vector3, Vector3, Vector3]

/** One accessory on one part of the model: the violet pieces and the dark details, in that part's space. */
export interface FittedPart {
  violet: BufferGeometry
  dark?: BufferGeometry
}

/** A half-space: the points p with normal · p <= offset. */
interface HalfSpace {
  normal: Vector3
  offset: number
}

const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) } as const
const atMost = (axis: keyof typeof AXES, value: number): HalfSpace => ({ normal: AXES[axis], offset: value })
const atLeast = (axis: keyof typeof AXES, value: number): HalfSpace => ({
  normal: AXES[axis].clone().negate(),
  offset: -value,
})

/** The triangles of some meshes of the file, in the space of their parent, with one expression applied if given. */
export function trianglesOf(meshes: readonly Mesh[], morph?: { name: string; amount: number }): Triangle[] {
  const result: Triangle[] = []
  const delta = new Vector3()
  for (const mesh of meshes) {
    mesh.updateMatrix()
    const geometry = mesh.geometry
    const position = geometry.attributes.position
    const morphIndex = morph ? mesh.morphTargetDictionary?.[morph.name] : undefined
    const target = morphIndex === undefined ? undefined : geometry.morphAttributes.position?.[morphIndex]
    const points: Vector3[] = []
    for (let index = 0; index < position.count; index += 1) {
      const point = new Vector3().fromBufferAttribute(position, index)
      if (target && morph) {
        delta.fromBufferAttribute(target, index)
        if (geometry.morphTargetsRelative) point.addScaledVector(delta, morph.amount)
        else point.lerp(delta, morph.amount)
      }
      points.push(point.applyMatrix4(mesh.matrix))
    }
    const order = geometry.index
    const count = order ? order.count : position.count
    for (let index = 0; index + 2 < count; index += 3) {
      const at = (offset: number) => (order ? order.getX(index + offset) : index + offset)
      result.push([points[at(0)], points[at(1)], points[at(2)]])
    }
  }
  return result
}

/** Every corner of the surface that lies inside all the half-spaces (the triangles are clipped, not filtered). */
function clippedPoints(triangles: readonly Triangle[], halfSpaces: readonly HalfSpace[]): Vector3[] {
  const seen = new Set<string>()
  const result: Vector3[] = []
  for (const triangle of triangles) {
    let polygon: Vector3[] = [...triangle]
    for (const { normal, offset } of halfSpaces) {
      const next: Vector3[] = []
      for (let index = 0; index < polygon.length; index += 1) {
        const current = polygon[index]
        const following = polygon[(index + 1) % polygon.length]
        const here = normal.dot(current) - offset
        const there = normal.dot(following) - offset
        if (here <= 0) next.push(current)
        if ((here < 0 && there > 0) || (here > 0 && there < 0)) {
          next.push(current.clone().lerp(following, here / (here - there)))
        }
      }
      polygon = next
      if (polygon.length === 0) break
    }
    for (const point of polygon) {
      const key = `${point.x.toFixed(4)},${point.y.toFixed(4)},${point.z.toFixed(4)}`
      if (seen.has(key)) continue
      seen.add(key)
      result.push(point)
    }
  }
  return result
}

/** The convex hull of the points, every corner pushed `margin` out along its averaged normal. */
function grownHull(points: readonly Vector3[], margin: number): BufferGeometry {
  const hull = new ConvexGeometry([...points])
  hull.deleteAttribute('normal')
  const indexed = mergeVertices(hull, 1e-5)
  indexed.computeVertexNormals()
  const position = indexed.attributes.position
  const normal = indexed.attributes.normal
  for (let index = 0; index < position.count; index += 1) {
    position.setXYZ(
      index,
      position.getX(index) + normal.getX(index) * margin,
      position.getY(index) + normal.getY(index) * margin,
      position.getZ(index) + normal.getZ(index) * margin,
    )
  }
  const result = indexed.toNonIndexed()
  result.computeVertexNormals()
  hull.dispose()
  indexed.dispose()
  return result
}

/** The convex hull of [a, b] points, counter-clockwise (monotone chain). */
function hull2d(points: readonly (readonly [number, number])[]): [number, number][] {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const cross = (o: readonly number[], a: readonly number[], b: readonly number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop()
    lower.push([point[0], point[1]])
  }
  const upper: [number, number][] = []
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop()
    upper.push([point[0], point[1]])
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

/** A counter-clockwise convex polygon, every edge moved `margin` outwards. */
function grownPolygon(polygon: readonly (readonly [number, number])[], margin: number): [number, number][] {
  const count = polygon.length
  const outward = (from: readonly number[], to: readonly number[]): [number, number] => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
    return [(to[1] - from[1]) / length, -(to[0] - from[0]) / length]
  }
  return polygon.map((point, index) => {
    const before = outward(polygon[(index - 1 + count) % count], point)
    const after = outward(point, polygon[(index + 1) % count])
    const scale = margin / Math.max(0.2, 1 + before[0] * after[0] + before[1] * after[1])
    return [point[0] + (before[0] + after[0]) * scale, point[1] + (before[1] + after[1]) * scale]
  })
}

/**
 * A strap around a part, as seen in its cross-section: the surface between two planes across x, outlined in
 * the (y, z) plane and grown by `margin`. Only its outer rim shows; the rest is inside the part.
 */
function strap(triangles: readonly Triangle[], x: number, halfWidth: number, clip: readonly HalfSpace[], margin: number) {
  const points = clippedPoints(triangles, [atLeast('x', x - halfWidth), atMost('x', x + halfWidth), ...clip])
  const outline = grownPolygon(
    hull2d(points.map((point) => [point.y, point.z] as const)),
    margin,
  )
  return new ConvexGeometry(
    outline.flatMap(([y, z]) => [new Vector3(x - halfWidth, y, z), new Vector3(x + halfWidth, y, z)]),
  )
}

/** A belt round a part: the surface between two planes across z, outlined in the (x, y) plane and grown by `margin`. */
function belt(triangles: readonly Triangle[], z: number, halfHeight: number, margin: number): BufferGeometry {
  const points = clippedPoints(triangles, [atLeast('z', z - halfHeight), atMost('z', z + halfHeight)])
  const outline = grownPolygon(
    hull2d(points.map((point) => [point.x, point.y] as const)),
    margin,
  )
  return new ConvexGeometry(
    outline.flatMap(([x, y]) => [new Vector3(x, y, z - halfHeight), new Vector3(x, y, z + halfHeight)]),
  )
}

/** The highest point of the surface straight above (x, y), or -Infinity where there is none. */
function surfaceTop(triangles: readonly Triangle[], x: number, y: number): number {
  let top = -Infinity
  for (const [a, b, c] of triangles) {
    const determinant = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
    if (Math.abs(determinant) < 1e-12) continue
    const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / determinant
    const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / determinant
    const w = 1 - u - v
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
    top = Math.max(top, u * a.z + v * b.z + w * c.z)
  }
  return top
}

function centreOf(triangles: readonly Triangle[]): { x: number; y: number } {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const triangle of triangles) {
    for (const point of triangle) {
      minX = Math.min(minX, point.x)
      maxX = Math.max(maxX, point.x)
      minY = Math.min(minY, point.y)
      maxY = Math.max(maxY, point.y)
    }
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
}

/** A solid of revolution around z, from a profile of [radius, height] points that climbs the outside. */
function lathe(profile: readonly (readonly [number, number])[], segments: number): BufferGeometry {
  return new LatheGeometry(
    profile.map(([radius, height]) => new Vector2(radius, height)),
    segments,
  ).rotateX(Math.PI / 2)
}

/** A cylinder standing on z, from z = bottom to z = top. */
function cylinderZ(radius: number, bottom: number, top: number, segments: number): BufferGeometry {
  return new CylinderGeometry(radius, radius, top - bottom, segments)
    .rotateX(Math.PI / 2)
    .translate(0, 0, (bottom + top) / 2)
}

// ---------------------------------------------------------------------------------------------------------
// The head (units of the file's head: 2 wide, z up, the face towards -y).

/** The explorer's hat: a domed crown fitted over the top of the head, a dark band and a wide brim. */
const HAT = {
  /** Pushed back, so the brim rises at the front and the eyes stay in view from above. */
  tilt: (14 * Math.PI) / 180,
  /** Clearance between the raised eyebrows and the underside of the brim. */
  browGap: 0.035,
  brimThickness: 0.07,
  /** How far the brim reaches beyond the crown: wide, so it reads as an explorer's hat and not a bowler. */
  brimReach: 0.5,
  /** Crown: a superellipse (power) whose height is `heightRatio` of its radius, a margin off the head. */
  power: 2.6,
  heightRatio: 0.56,
  margin: 0.03,
  bandHeight: 0.13,
  segments: 14,
  brimSegments: 20,
}

export function explorerHat(head: readonly Triangle[], raisedFace: readonly Triangle[]): FittedPart {
  const centre = centreOf(head)
  const slope = Math.tan(HAT.tilt)
  // The brim plane, z = z0 - slope * (y - centre.y), passes above the eyebrows at their highest.
  let z0 = -Infinity
  for (const triangle of raisedFace) {
    for (const point of triangle) z0 = Math.max(z0, point.z + (point.y - centre.y) * slope)
  }
  z0 += HAT.browGap + HAT.brimThickness

  // Into the frame of the hat: its brim on z = 0, its axis on z.
  const place = new Matrix4().makeTranslation(centre.x, centre.y, z0).multiply(new Matrix4().makeRotationX(-HAT.tilt))
  const inverse = place.clone().invert()
  const local = head.map((triangle) => triangle.map((point) => point.clone().applyMatrix4(inverse)) as unknown as Triangle)
  const above = clippedPoints(local, [atLeast('z', 0)])

  // The smallest superellipse crown that holds every point of the head above the brim.
  let fit = 0
  for (const point of above) {
    // A clipped point on the brim plane can come out a hair below it: a negative base would give NaN.
    const up = Math.max(0, point.z) / HAT.heightRatio
    fit = Math.max(fit, Math.hypot(point.x, point.y) ** HAT.power + up ** HAT.power)
  }
  const fitted = fit ** (1 / HAT.power)
  // The facets of the lathe sit inside its circle by cos(PI / segments).
  const radius = (fitted / Math.cos(Math.PI / HAT.segments)) * 1.04 + HAT.margin
  const height = fitted * HAT.heightRatio * 1.04 + HAT.margin

  // Enough steps that the chords of the profile do not cut into the curve the head was fitted in.
  const profile: [number, number][] = [[radius, -0.02]]
  const steps = 12
  for (let step = 0; step <= steps; step += 1) {
    const angle = (step / steps) * (Math.PI / 2)
    profile.push([
      radius * Math.cos(angle) ** (2 / HAT.power),
      height * Math.sin(angle) ** (2 / HAT.power),
    ])
  }
  profile[profile.length - 1][0] = 0

  const brimRadius = radius + HAT.brimReach
  const violet = mergeParts([
    lathe(profile, HAT.segments),
    cylinderZ(brimRadius, -HAT.brimThickness, 0, HAT.brimSegments),
  ]).applyMatrix4(place)
  const dark = cylinderZ(radius * 1.02 + 0.012, -0.01, HAT.bandHeight, HAT.segments).applyMatrix4(place)
  return { violet, dark }
}

/** The barista's folded cap, worn front to back: a long low wedge sitting on the top of the head. */
const CAP = {
  halfWidth: 0.5,
  /** Long enough to read from the side, short enough to stay on the top of the head (it ends at y = 0.73 behind). */
  halfLength: 0.7,
  /** Its middle sits this far behind the middle of the head, clear of the eyebrows. */
  back: 0.02,
  /** A rim point lower than this under the top of the head has left the dome (what lies below is the head's lower rim). */
  maxDrop: 0.32,
  /** Height of the ridge above the highest point of the rim. */
  height: 0.38,
  /** Half the width of the ridge, and how far along the cap it runs (a share of the half length): the ends slope. */
  ridge: 0.07,
  ridgeLength: 0.52,
  /** The fold line runs along this share of the half length: on the sides, under the ridge, not round the ends. */
  foldLength: 0.5,
  /** The rim of the cap goes this far into the head, so no gap shows under it. */
  sink: 0.03,
}

export function baristaCap(head: readonly Triangle[]): FittedPart {
  const centre = centreOf(head)
  const middleY = centre.y + CAP.back
  // The rim follows the head: each point of the outline sits on the surface below it. Off the dome the
  // highest surface below can be the lower rim of the head: such a point would pull the cap down through it.
  const headTop = surfaceTop(head, centre.x, middleY)
  const onDome = (z: number) => Number.isFinite(z) && z > headTop - CAP.maxDrop
  const rim: Vector3[] = []
  const corners = 16
  let highest = -Infinity
  for (let corner = 0; corner < corners; corner += 1) {
    const angle = (corner / corners) * Math.PI * 2
    const x = centre.x + Math.cos(angle) * CAP.halfWidth
    const y = middleY + Math.sin(angle) * CAP.halfLength
    const z = surfaceTop(head, x, y)
    if (!onDome(z)) continue
    rim.push(new Vector3(x, y, z - CAP.sink))
    highest = Math.max(highest, z)
  }
  const top = highest + CAP.height
  const ridgeEnd = CAP.halfLength * CAP.ridgeLength
  // The ridge is level in the middle and drops a little towards both ends.
  const crestZ = (along: number): number =>
    top - (Math.abs(along) > ridgeEnd * 0.5 ? 0.08 * ((Math.abs(along) / ridgeEnd - 0.5) / 0.5) : 0)
  const ridge = [-1, -0.5, 0.5, 1].flatMap((share) =>
    [-1, 1].map((side) => new Vector3(centre.x + side * CAP.ridge, middleY + share * ridgeEnd, crestZ(share * ridgeEnd))),
  )
  const violet = new ConvexGeometry([...rim, ...ridge])

  // The fold of the cap: a dark line along each long side, a little proud of it, a third of the way up.
  // The side curves down with the head, so the line is a row of short straight pieces (a hull would fill the curve).
  const folds: BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const section = (along: number): Vector3[] => {
      const x = centre.x + side * CAP.halfWidth * Math.sqrt(1 - (along / CAP.halfLength) ** 2)
      const surface = surfaceTop(head, x, middleY + along)
      if (!onDome(surface)) return []
      const foot = new Vector3(x, middleY + along, surface - CAP.sink)
      const crest = new Vector3(centre.x + side * CAP.ridge, middleY + along, crestZ(along))
      const lower = foot.clone().lerp(crest, 0.34)
      const upper = foot.clone().lerp(crest, 0.44)
      // Two points just outside the side, one well inside the cap.
      return [lower.setX(lower.x + side * 0.03), upper.setX(upper.x + side * 0.026), foot.clone().lerp(crest, 0.39).setX(centre.x)]
    }
    const steps = 8
    for (let step = 0; step < steps; step += 1) {
      const from = (step / steps - 0.5) * 2 * CAP.halfLength * CAP.foldLength
      const to = ((step + 1) / steps - 0.5) * 2 * CAP.halfLength * CAP.foldLength
      const points = [...section(from), ...section(to)]
      if (points.length === 6) folds.push(new ConvexGeometry(points))
    }
  }
  return { violet, dark: mergeParts(folds) }
}

// ---------------------------------------------------------------------------------------------------------
// The torso (units of the file's torso: about 1.9 wide, 1.7 deep, 2 high, z up, the front towards -y).

/** The explorer's backpack, strapped to the back of the torso, with a bedroll under it and two shoulder straps. */
const PACK = {
  halfWidth: 0.68,
  bottom: -0.42,
  top: 0.5,
  depth: 0.86,
  chamfer: 0.09,
  gap: 0.02,
  roll: 0.27,
  strapX: 0.42,
  strapHalfWidth: 0.12,
  strapBottom: -0.45,
  margin: 0.035,
}

export function explorerBackpack(torso: readonly Triangle[]): FittedPart {
  // The back of the torso behind the pack: the pack rests on it.
  const behind = clippedPoints(torso, [
    atLeast('x', -PACK.halfWidth),
    atMost('x', PACK.halfWidth),
    atLeast('z', PACK.bottom),
    atMost('z', PACK.top),
  ])
  const front = Math.max(...behind.map((point) => point.y)) + PACK.gap
  const middle = (PACK.bottom + PACK.top) / 2
  const height = PACK.top - PACK.bottom
  const body = chamferBox(PACK.halfWidth * 2, PACK.depth, height, PACK.chamfer).translate(0, front + PACK.depth / 2, middle)
  // The lid: a little larger than the body, over its top.
  const lid = chamferBox(PACK.halfWidth * 2 + 0.06, PACK.depth + 0.05, 0.3, 0.07).translate(
    0,
    front + PACK.depth / 2 + 0.03,
    PACK.top - 0.1,
  )
  const pocket = chamferBox(PACK.halfWidth * 1.4, 0.16, height * 0.42, 0.05).translate(
    0,
    front + PACK.depth + 0.05,
    PACK.bottom + height * 0.3,
  )

  // The bedroll hangs under the pack, behind the widest part of the hips.
  const rollLength = PACK.halfWidth * 2 + 0.32
  const hips = clippedPoints(torso, [
    atLeast('x', -rollLength / 2),
    atMost('x', rollLength / 2),
    atMost('z', PACK.bottom),
    atLeast('z', PACK.bottom - PACK.roll * 2.2),
  ])
  const rollY = Math.max(front + PACK.depth / 2, Math.max(...hips.map((point) => point.y)) + PACK.roll + 0.04)
  const rollZ = PACK.bottom - PACK.roll + 0.04
  const roll = new CylinderGeometry(PACK.roll, PACK.roll, rollLength, 10).rotateZ(Math.PI / 2).translate(0, rollY, rollZ)
  const ties = [-1, 1].map((side) =>
    new CylinderGeometry(PACK.roll + 0.025, PACK.roll + 0.025, 0.09, 10)
      .rotateZ(Math.PI / 2)
      .translate(side * PACK.halfWidth * 0.62, rollY, rollZ),
  )

  const straps = [-1, 1].map((side) =>
    strap(torso, side * PACK.strapX, PACK.strapHalfWidth, [atLeast('z', PACK.strapBottom)], PACK.margin),
  )
  return { violet: mergeParts([body, lid, pocket, roll, ...straps]), dark: mergeParts(ties) }
}

/** The barista's apron: a skirt over the front of the hips, a narrower bib and two straps over the shoulders. */
const APRON = {
  /** The apron wraps the sides of the torso back to this depth. */
  back: -0.3,
  skirtTop: -0.2,
  /** How far the hem hangs below the torso, and how far in front of the legs its back stays. */
  hemDrop: 0.32,
  hemBack: -0.55,
  bibHalfWidth: 0.52,
  bibBottom: -0.35,
  bibTop: 0.5,
  strapX: 0.36,
  strapHalfWidth: 0.07,
  /** The ties go round the waist at this height, just under the top of the skirt. */
  tieZ: -0.3,
  margin: 0.035,
}

export function baristaApron(torso: readonly Triangle[]): FittedPart {
  const skirtPoints = clippedPoints(torso, [atMost('y', APRON.back), atMost('z', APRON.skirtTop)])
  let bottom = Infinity
  let frontmost = Infinity
  let halfWidth = 0
  for (const point of skirtPoints) {
    bottom = Math.min(bottom, point.z)
    frontmost = Math.min(frontmost, point.y)
    halfWidth = Math.max(halfWidth, Math.abs(point.x))
  }
  const hemZ = bottom - APRON.hemDrop
  const hem = [-1, 1].flatMap((side) => [
    new Vector3(side * halfWidth * 0.94, frontmost, hemZ),
    new Vector3(side * halfWidth * 0.94, APRON.hemBack, hemZ),
  ])
  const skirt = grownHull([...skirtPoints, ...hem], APRON.margin)

  const bib = grownHull(
    clippedPoints(torso, [
      atLeast('x', -APRON.bibHalfWidth),
      atMost('x', APRON.bibHalfWidth),
      atMost('y', APRON.back),
      atLeast('z', APRON.bibBottom),
      atMost('z', APRON.bibTop),
    ]),
    APRON.margin,
  )
  const straps = [-1, 1].map((side) =>
    strap(torso, side * APRON.strapX, APRON.strapHalfWidth, [atLeast('z', APRON.bibTop - 0.12)], APRON.margin * 0.8),
  )

  // A pocket on the front of the skirt, where the front is upright.
  const pocketZ = bottom + 0.3
  const pocketFront = Math.min(
    ...clippedPoints(torso, [atLeast('z', pocketZ - 0.16), atMost('z', pocketZ + 0.16), atMost('y', 0)]).map(
      (point) => point.y,
    ),
  )
  const pocket = chamferBox(0.66, 0.08, 0.3, 0.025).translate(0.18, pocketFront - APRON.margin - 0.02, pocketZ)

  // The ties round the waist, under the skirt in front (a thinner margin), with a bow at the back.
  const ties = belt(torso, APRON.tieZ, 0.06, APRON.margin * 0.6)
  const back =
    Math.max(
      ...clippedPoints(torso, [
        atLeast('x', -0.2),
        atMost('x', 0.2),
        atLeast('z', APRON.tieZ - 0.06),
        atMost('z', APRON.tieZ + 0.06),
      ]).map((point) => point.y),
    ) + APRON.margin
  const z = APRON.tieZ
  const bow = [
    chamferBox(0.16, 0.1, 0.14, 0.025).translate(0, back + 0.04, z),
    ...[-1, 1].flatMap((side) => [
      // A loop to each side and a loose end hanging down.
      hull([
        [side * 0.05, back + 0.01, z],
        [side * 0.05, back + 0.08, z],
        [side * 0.28, back + 0.02, z + 0.12],
        [side * 0.28, back + 0.07, z + 0.12],
        [side * 0.28, back + 0.02, z - 0.08],
        [side * 0.28, back + 0.07, z - 0.08],
      ]),
      hull([
        [side * 0.03, back + 0.01, z - 0.02],
        [side * 0.1, back + 0.01, z - 0.02],
        [side * 0.03, back + 0.06, z - 0.02],
        [side * 0.1, back + 0.06, z - 0.02],
        [side * 0.1, back + 0.03, z - 0.18],
        [side * 0.18, back + 0.03, z - 0.18],
        [side * 0.1, back + 0.07, z - 0.18],
        [side * 0.18, back + 0.07, z - 0.18],
      ]),
    ]),
  ]
  return { violet: mergeParts([skirt, bib, ...straps, ties, ...bow]), dark: pocket }
}
