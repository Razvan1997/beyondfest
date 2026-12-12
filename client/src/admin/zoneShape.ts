import type { LatLng } from '@/shared/world'

/** Metres east (x) and north (y) of an origin: at the size of a festival the ground is flat enough. */
type Point = { x: number; y: number }

const METRES_PER_DEGREE = 111_320

function toLocal(origin: LatLng, point: LatLng): Point {
  return {
    x: (point.lng - origin.lng) * METRES_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180),
    y: (point.lat - origin.lat) * METRES_PER_DEGREE,
  }
}

function toLatLng(origin: LatLng, point: Point): LatLng {
  return {
    lat: origin.lat + point.y / METRES_PER_DEGREE,
    lng: origin.lng + point.x / (METRES_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180)),
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Which side of the line a→b the point lies on: positive on the left, negative on the right. */
function side(a: Point, b: Point, point: Point): number {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)
}

function cross(a: Point, b: Point, c: Point, d: Point): boolean {
  const c1 = side(a, b, c)
  const c2 = side(a, b, d)
  const c3 = side(c, d, a)
  const c4 = side(c, d, b)
  return ((c1 > 0 && c2 < 0) || (c1 < 0 && c2 > 0)) && ((c3 > 0 && c4 < 0) || (c3 < 0 && c4 > 0))
}

function crossing(a: Point, b: Point, c: Point, d: Point): Point {
  const along = side(c, d, a) / (side(c, d, a) - side(c, d, b))
  return { x: a.x + (b.x - a.x) * along, y: a.y + (b.y - a.y) * along }
}

/** True when two sides of the closed outline that are not neighbours cut through each other. */
function crossesItself(ring: Point[]): boolean {
  const count = ring.length
  for (let first = 0; first < count; first++) {
    for (let second = first + 1; second < count; second++) {
      if (second === first + 1 || (first === 0 && second === count - 1)) continue
      if (cross(ring[first], ring[(first + 1) % count], ring[second], ring[(second + 1) % count])) return true
    }
  }
  return false
}

/**
 * A loop drawn by hand rarely ends where it began: the finger overshoots and the line crosses its
 * own start. Where the line crosses itself with the most of it in between, that is the loop; the
 * loose ends are cut off.
 */
function closeLoop(path: Point[]): Point[] {
  let best: { from: number; to: number; at: Point } | null = null
  for (let from = 0; from < path.length - 3; from++) {
    for (let to = path.length - 2; to > from + 1; to--) {
      if (best && to - from <= best.to - best.from) break
      if (cross(path[from], path[from + 1], path[to], path[to + 1])) {
        best = { from, to, at: crossing(path[from], path[from + 1], path[to], path[to + 1]) }
        break
      }
    }
  }
  return best ? [best.at, ...path.slice(best.from + 1, best.to + 1)] : path
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const length = distance(a, b)
  if (length < 1e-9) return distance(point, a)
  const along = Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (length * length)))
  return distance(point, { x: a.x + (b.x - a.x) * along, y: a.y + (b.y - a.y) * along })
}

/** Douglas–Peucker: keeps the corners that matter, drops the wobble of the finger. */
function simplify(path: Point[], tolerance: number): Point[] {
  if (path.length < 3) return path
  const keep = new Array<boolean>(path.length).fill(false)
  keep[0] = keep[path.length - 1] = true
  const spans: [number, number][] = [[0, path.length - 1]]
  while (spans.length > 0) {
    const [start, end] = spans.pop()!
    let farthest = -1
    let reach = tolerance
    for (let index = start + 1; index < end; index++) {
      const off = distanceToSegment(path[index], path[start], path[end])
      if (off > reach) {
        reach = off
        farthest = index
      }
    }
    if (farthest >= 0) {
      keep[farthest] = true
      spans.push([start, farthest], [farthest, end])
    }
  }
  return path.filter((_, index) => keep[index])
}

function area(ring: Point[]): number {
  let twice = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    twice += ring[j].x * ring[i].y - ring[i].x * ring[j].y
  }
  return Math.abs(twice) / 2
}

/** The smallest outline without dents that goes around every point: never crosses itself. */
function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (source: Point[]) => {
    const chain: Point[] = []
    for (const point of source) {
      while (chain.length >= 2 && side(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop()
      chain.push(point)
    }
    chain.pop()
    return chain
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

function inside(point: Point, polygon: Point[]): boolean {
  let within = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) within = !within
  }
  return within
}

/** A corner drawn past the festival's edge, brought back to just inside it. */
function pullInside(point: Point, edge: Point[]): Point {
  let nearest = edge[0]
  let reach = Infinity
  for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
    const a = edge[j]
    const b = edge[i]
    const length = distance(a, b)
    const along = length < 1e-9 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (length * length)))
    const candidate = { x: a.x + (b.x - a.x) * along, y: a.y + (b.y - a.y) * along }
    const off = distance(point, candidate)
    if (off < reach) {
      reach = off
      nearest = candidate
    }
  }
  const middle = { x: edge.reduce((sum, corner) => sum + corner.x, 0) / edge.length, y: edge.reduce((sum, corner) => sum + corner.y, 0) / edge.length }
  const toMiddle = distance(nearest, middle)
  const step = toMiddle < 1e-9 ? 0 : Math.min(1, 0.6 / toMiddle)
  return { x: nearest.x + (middle.x - nearest.x) * step, y: nearest.y + (middle.y - nearest.y) * step }
}

/** A corner moved by hand, held back just inside the festival's edge when it is taken past it. */
export function keepInside(point: LatLng, perimeter: LatLng[]): LatLng {
  const origin = perimeter[0]
  const edge = perimeter.map((corner) => toLocal(origin, corner))
  const local = toLocal(origin, point)
  return inside(local, edge) ? point : toLatLng(origin, pullInside(local, edge))
}

/** True when the position lies inside the outline. */
export function outlineHolds(polygon: LatLng[], point: LatLng): boolean {
  return polygon.length >= 3 && inside(toLocal(polygon[0], point), polygon.map((corner) => toLocal(polygon[0], corner)))
}

/** How much ground an outline covers, in square metres. */
export function outlineArea(polygon: LatLng[]): number {
  return polygon.length < 3 ? 0 : area(polygon.map((point) => toLocal(polygon[0], point)))
}

export type DrawnShape = { ok: true; polygon: LatLng[]; areaSquareMeters: number } | { ok: false; problem: string }

/**
 * The corners clicked one by one, as the zone they close: kept inside the festival, corners on top of
 * each other counted once, and refused (with the reason) when two sides cross or it covers too little.
 * The server checks all of it again.
 */
export function shapeFromCorners(corners: LatLng[], perimeter: LatLng[], rules: { maxPoints: number; minAreaSquareMeters: number }): DrawnShape {
  if (corners.length < 3) return { ok: false, problem: 'Pune cel puțin 3 colțuri, apoi închide zona.' }
  if (corners.length > rules.maxPoints) return { ok: false, problem: `O zonă are cel mult ${rules.maxPoints} de colțuri.` }
  const origin = corners[0]
  const edge = perimeter.map((point) => toLocal(origin, point))
  let ring = corners.map((point) => toLocal(origin, point)).map((point) => (inside(point, edge) ? point : pullInside(point, edge)))
  ring = ring.filter((point, index) => index === 0 || distance(point, ring[index - 1]) > 0.5)
  if (ring.length > 3 && distance(ring[0], ring[ring.length - 1]) < 0.5) ring.pop()
  if (ring.length < 3) return { ok: false, problem: 'Pune cel puțin 3 colțuri diferite, apoi închide zona.' }
  if (ring.length >= 4 && crossesItself(ring)) {
    return { ok: false, problem: 'Două laturi ale zonei se încrucișează. Pune colțurile pe rând, de jur împrejur („Șterge ultimul colț” și reia).' }
  }
  const squareMeters = area(ring)
  if (squareMeters < rules.minAreaSquareMeters) {
    return { ok: false, problem: `Zona e prea mică (cam ${Math.round(squareMeters)} m²). Pune colțurile mai departe: cel puțin ${rules.minAreaSquareMeters} m².` }
  }
  return { ok: true, polygon: ring.map((point) => toLatLng(origin, point)), areaSquareMeters: squareMeters }
}

/**
 * The most corners a hand-drawn zone is tidied to. The server allows more; with fewer, each corner's
 * handle has room for a finger.
 */
const TARGET_CORNERS = 12

/**
 * A finger's stroke turned into the zone it will be: the loop closed where the line meets
 * itself, the wobble removed (at most a dozen corners), corners past the festival's edge
 * brought back inside, and never an outline that crosses itself. The server checks all of it
 * again; this only makes a drawing it will accept.
 */
export function shapeFromStroke(
  stroke: LatLng[],
  perimeter: LatLng[],
  rules: { maxPoints: number; minAreaSquareMeters: number },
): DrawnShape {
  const tooShort: DrawnShape = { ok: false, problem: 'Conturul e prea scurt. Trage cu degetul de jur împrejurul zonei.' }
  if (stroke.length < 3) return tooShort
  const origin = stroke[0]
  const loop = closeLoop(stroke.map((point) => toLocal(origin, point)))

  const target = Math.min(TARGET_CORNERS, rules.maxPoints)
  // How much wobble goes follows the size of the drawing: a small zone and a large one both end
  // with a handful of corners, far enough apart for a finger to take each one. Measured from the
  // ground covered, not from the length, so a long narrow zone keeps its width.
  let tolerance = Math.max(1.5, Math.sqrt(area(loop)) * 0.08)
  let ring = simplify(loop, tolerance)
  while (ring.length > target && tolerance < 60) {
    tolerance *= 1.35
    ring = simplify(loop, tolerance)
  }

  const edge = perimeter.map((point) => toLocal(origin, point))
  ring = ring.map((point) => (inside(point, edge) ? point : pullInside(point, edge)))
  // Corners that ended up on top of each other count once; so do the two ends of the stroke, where the loop closes.
  ring = ring.filter((point, index) => index === 0 || distance(point, ring[index - 1]) > 1)
  if (ring.length > 3 && distance(ring[0], ring[ring.length - 1]) < 3) ring.pop()
  if (ring.length >= 4 && crossesItself(ring)) ring = hull(ring)
  if (ring.length < 3) return tooShort

  const squareMeters = area(ring)
  if (squareMeters < rules.minAreaSquareMeters) {
    return {
      ok: false,
      problem: `Zona desenată e prea mică (cam ${Math.round(squareMeters)} m²). Desenează mai larg: cel puțin ${rules.minAreaSquareMeters} m².`,
    }
  }
  return { ok: true, polygon: ring.map((point) => toLatLng(origin, point)), areaSquareMeters: squareMeters }
}
