import { BoxGeometry, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D, Vector3 } from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Geometry helpers shared by the procedural models. Everything is built once, at first use,
 * in metres, and rendered with flat shading (so no smooth normals or UVs are needed).
 */

/** Position + normal only, non-indexed: the common form that `mergeParts` can merge. */
export function plain(geometry: BufferGeometry): BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry
  result.deleteAttribute('uv')
  return result
}

/** A plain box centred on the origin (12 triangles). */
export function box(width: number, height: number, depth: number): BufferGeometry {
  return plain(new BoxGeometry(width, height, depth))
}

/** A box with all twelve edges chamfered, centred on the origin (44 triangles). */
export function chamferBox(width: number, height: number, depth: number, chamfer: number): BufferGeometry {
  const w = width / 2
  const h = height / 2
  const d = depth / 2
  const points: Vector3[] = []
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        points.push(new Vector3(sx * w, sy * (h - chamfer), sz * (d - chamfer)))
        points.push(new Vector3(sx * (w - chamfer), sy * h, sz * (d - chamfer)))
        points.push(new Vector3(sx * (w - chamfer), sy * (h - chamfer), sz * d))
      }
    }
  }
  return new ConvexGeometry(points)
}

/**
 * A convex profile in the ZY plane, given as [z, y] points, swept along X from `xMin` to `xMax`.
 * With a chamfer, the two end caps are slightly smaller than the profile.
 */
export function prismHull(
  profile: readonly (readonly [number, number])[],
  xMin: number,
  xMax: number,
  chamfer = 0,
): BufferGeometry {
  const points: Vector3[] = []
  for (const [z, y] of profile) {
    points.push(new Vector3(xMin + chamfer, y, z), new Vector3(xMax - chamfer, y, z))
  }
  if (chamfer > 0) {
    let centreZ = 0
    let centreY = 0
    for (const [z, y] of profile) {
      centreZ += z / profile.length
      centreY += y / profile.length
    }
    for (const [z, y] of profile) {
      const distance = Math.hypot(z - centreZ, y - centreY)
      const keep = distance > chamfer ? 1 - chamfer / distance : 0
      const insetZ = centreZ + (z - centreZ) * keep
      const insetY = centreY + (y - centreY) * keep
      points.push(new Vector3(xMin, insetY, insetZ), new Vector3(xMax, insetY, insetZ))
    }
  }
  return new ConvexGeometry(points)
}

/** The convex hull of a few [x, y, z] points: a faceted block of any shape. */
export function hull(points: readonly (readonly [number, number, number])[]): BufferGeometry {
  return new ConvexGeometry(points.map(([x, y, z]) => new Vector3(x, y, z)))
}

/**
 * A convex outline in the XY plane, given as [x, y] points, extruded along Z from `zBack` to `zFront`.
 * With a bevel, the front face is slightly smaller than the outline.
 */
export function plateHull(
  outline: readonly (readonly [number, number])[],
  zBack: number,
  zFront: number,
  bevel = 0,
): BufferGeometry {
  let centreX = 0
  let centreY = 0
  for (const [x, y] of outline) {
    centreX += x / outline.length
    centreY += y / outline.length
  }
  const points: Vector3[] = []
  for (const [x, y] of outline) {
    const distance = Math.hypot(x - centreX, y - centreY)
    const keep = bevel > 0 && distance > bevel ? 1 - bevel / distance : bevel > 0 ? 0 : 1
    points.push(
      new Vector3(x, y, zBack),
      new Vector3(centreX + (x - centreX) * keep, centreY + (y - centreY) * keep, zFront),
    )
  }
  return new ConvexGeometry(points)
}

/** Merges parts into one geometry, so one material means one draw call. */
export function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts.map(plain), false)
  if (!merged) throw new Error('models: parts could not be merged')
  return merged
}

/** Triangles of everything under `root`, read from the geometry (instances counted). */
export function countTriangles(root: Object3D): number {
  let total = 0
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const geometry = mesh.geometry
    const perInstance = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3
    const instances = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh).count : 1
    total += perInstance * instances
  })
  return Math.round(total)
}

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))
export const easeOutCubic = (u: number): number => 1 - (1 - u) ** 3
/** Ends at 1 after a small overshoot. */
export const easeOutBack = (u: number, overshoot = 1.2): number =>
  1 + (overshoot + 1) * (u - 1) ** 3 + overshoot * (u - 1) ** 2

/** A frame longer than this (a paused tab, an AR session starting) is treated as this long. */
export const MAX_FRAME_SECONDS = 0.1
