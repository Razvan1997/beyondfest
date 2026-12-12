import { type BufferGeometry, LatheGeometry, OrthographicCamera, Vector2 } from 'three'
import { plain } from '../geometry'
import { MATERIALS } from '../palette'
import { type AvatarLook, type AvatarPiece, avatarPieces, resolveAvatarLook } from './avatarParts'
import { drawStill, pictureMemory, pixelSize, queuePicture } from './offscreen'

/**
 * The player on the map: the avatar as a small figure (a game piece) standing on a round base.
 *
 *   const url = await renderAvatarMapFigure({ skinColor, hair, hairColor, outfit, outfitColor, accessory }, 56 * devicePixelRatio)
 *   <img src={url} width={56} height={56} />     // placed so that AVATAR_MAP_FIGURE_ANCHOR is on the position
 *
 * The picture is a square, transparent PNG (a data URL) of `sizePx` REAL pixels: the size in CSS pixels
 * times `devicePixelRatio`. 24 to 512. The bust in its rest pose, facing the viewer, head up, seen from the
 * front and from ELEVATION degrees above the horizon, on a low dark base with one lime ring (lime is "you").
 * No arrow, no soft shadow, no accuracy circle: the map draws those under the picture.
 *
 * The framing is the same for every look: it comes from the base and from a fixed bound for the top of
 * the head with any hair or accessory, never from the pixels of one look. So the base, and the point
 * where the figure stands, are at the same place in every picture: AVATAR_MAP_FIGURE_ANCHOR.
 * (A look with short hair therefore leaves more room above its head than one with a mohawk.)
 *
 * Do NOT call it during an AR session. It creates a WebGL context of its own for a moment; the map screen
 * asks for the picture before or after AR and keeps the data URL.
 *
 * The same discipline as `renderAvatarPortrait`, through the same code (offscreen.ts): one short-lived
 * renderer on clones, `dispose` then `forceContextLoss`; one line shared with the portraits, so the two
 * never have a context alive at the same time; the same look at the same size is drawn once.
 * The promise is rejected, with a clear message, when the device gives no WebGL context: the caller then
 * shows `/models/markers/me.png` (this function's picture of the default look, 256 px, same anchor).
 */

// ---- The base (metres, in the space of the avatar: the bust ends at the waist, y = -0.31) ----

/** Just above the waist line, so the bust sinks 3 mm into the base and no gap shows. */
const BASE_TOP = -0.307
const BASE_HEIGHT = 0.055
/** Where the figure stands. */
const GROUND_Y = BASE_TOP - BASE_HEIGHT
/**
 * Well beyond the arms (0.235): the ring must show all around the figure, not only in front of it,
 * and the base is the widest thing in the picture.
 */
const BASE_RADIUS = 0.33
/** A multiple of four: the outline has a corner exactly at the left, right, front and back. */
const BASE_SIDES = 32
const BASE_CHAMFER = 0.012
const RING_OUTER = 0.308
const RING_INNER = 0.218
const RING_LIFT = 0.004
/** The floor inside the ring, a little proud of the plinth and lower than the ring. */
const FLOOR_LIFT = 0.002

/**
 * The top of the frame, whatever the look: seen from 35 to 45 degrees above the horizon, nothing of any
 * hair or accessory rises above the top of this sphere. Measured on the geometry of every hair x accessory
 * x outfit: the highest are the last fins of the mohawk (20 mm under it at 42 degrees) and the top knot
 * (11 mm under it at 35). It is a bound for the top only: the peak of a cap leaves the sphere forwards,
 * which is downwards in the picture. The sheet repeats the check in pixels on every hair x accessory.
 */
const HEAD_TOP = { y: 0.2, z: -0.02, radius: 0.195 } as const

// ---- The view ----

/**
 * Degrees above the horizon the figure is seen from. 42 is what the participant's map shows of something
 * standing on it (the map is tilted 48 degrees: 90 - 48), so the base lies on the map like the arrow under it.
 */
const ELEVATION = 42
/** Empty space kept above that bound and below the base, as a share of the picture: a clear row at 24 px. */
const MARGIN = 0.05

const MIN_SIZE = 24
const MAX_SIZE = 512
/** Pictures remembered, oldest forgotten first. One player needs two or three (map, corner map); a 168 px picture is about 20 kB of text. */
const remembered = pictureMemory(48)

interface Frame {
  /** Side of the square the camera sees, in metres. */
  side: number
  /** Height of the middle of the picture, measured along the picture's "up" axis, in metres. */
  middle: number
  cos: number
  sin: number
}

function frame(elevationDegrees: number): Frame {
  const elevation = (elevationDegrees * Math.PI) / 180
  const cos = Math.cos(elevation)
  const sin = Math.sin(elevation)
  // A point (y, z) lands at y * cos - z * sin on the picture's "up" axis.
  const top = HEAD_TOP.y * cos - HEAD_TOP.z * sin + HEAD_TOP.radius
  const bottom = GROUND_Y * cos - BASE_RADIUS * sin
  return { side: (top - bottom) / (1 - 2 * MARGIN), middle: (top + bottom) / 2, cos, sin }
}

const round = (value: number): number => Math.round(value * 10000) / 10000

/**
 * Where the figure stands on the picture seen from `elevationDegrees`: the centre of the base, on the
 * ground, as fractions of the width (from the left) and of the height (from the top).
 * Other elevations than the one of `renderAvatarMapFigure` exist only for the contact sheet.
 */
export function mapFigureAnchor(elevationDegrees: number): { x: number; y: number } {
  const { side, middle, cos } = frame(elevationDegrees)
  return { x: 0.5, y: round((middle + side / 2 - GROUND_Y * cos) / side) }
}

/**
 * The outline of the base on the ground, on the same picture: an ellipse around the anchor, with these
 * half-axes as fractions of the width and of the height. For sizing what lies under the figure.
 */
export function mapFigureFootprint(elevationDegrees: number): { rx: number; ry: number } {
  const { side, sin } = frame(elevationDegrees)
  return { rx: round(BASE_RADIUS / side), ry: round((BASE_RADIUS * sin) / side) }
}

/**
 * The point of a picture made by `renderAvatarMapFigure` that goes on the player's position: the centre
 * of the base, on the ground. { x: 0.5, y: 0.7153 }: half the width, 71.53% of the height from the top.
 * The same for every look and every size. Measured on rendered pictures by the `avatar-map-figure` sheet
 * (within 0.1 px of 512) and on the written me.png by tools/models/me-marker.mjs.
 */
export const AVATAR_MAP_FIGURE_ANCHOR = mapFigureAnchor(ELEVATION)

/**
 * The base on the ground around that point: an ellipse with these half-axes, as fractions of the width and
 * of the height. { rx: 0.3507, ry: 0.2347 }. An arrow lying under the figure shows only beyond it.
 */
export const AVATAR_MAP_FIGURE_FOOTPRINT = mapFigureFootprint(ELEVATION)

/** The elevation `renderAvatarMapFigure` uses, for the contact sheet. */
export const AVATAR_MAP_FIGURE_ELEVATION = ELEVATION

// ---- The pieces ----

let base: AvatarPiece[] | undefined

function basePieces(): AvatarPiece[] {
  if (!base) {
    const turn = (profile: [number, number][]): BufferGeometry =>
      // Profiles go up on the outside (and come back down on the inside): faces then look outwards.
      plain(new LatheGeometry(profile.map(([radius, y]) => new Vector2(radius, y)), BASE_SIDES))
    base = [
      {
        // The plinth: a low drum with a chamfered top edge. Its underside is never seen.
        geometry: turn([
          [BASE_RADIUS, GROUND_Y],
          [BASE_RADIUS, BASE_TOP - BASE_CHAMFER],
          [BASE_RADIUS - BASE_CHAMFER, BASE_TOP],
          [0, BASE_TOP],
        ]),
        material: MATERIALS.graphiteDark,
      },
      {
        // The lime ring, inlaid in the top and standing a little proud of it: the dark lip around it
        // keeps it readable on a light map, where lime alone has almost no contrast.
        geometry: turn([
          [RING_OUTER, BASE_TOP],
          [RING_OUTER, BASE_TOP + RING_LIFT],
          [RING_INNER, BASE_TOP + RING_LIFT],
          [RING_INNER, BASE_TOP],
        ]),
        material: MATERIALS.lime,
      },
      {
        // The floor the bust stands on: lighter than the plinth, so the base is still a base on a dark map.
        geometry: turn([
          [RING_INNER, BASE_TOP + FLOOR_LIFT],
          [0, BASE_TOP + FLOOR_LIFT],
        ]),
        material: MATERIALS.graphiteLight,
      },
    ]
  }
  return base
}

/**
 * Everything in the picture: the avatar and the base under it, in the avatar's own space.
 * Geometries and materials are shared and cached; do not dispose them.
 */
export function mapFigurePieces(look: AvatarLook): AvatarPiece[] {
  return [...avatarPieces(look), ...basePieces()]
}

// ---- The picture ----

function figure(props: AvatarLook, sizePx: number, elevationDegrees: number): Promise<string> {
  const size = pixelSize(sizePx, MIN_SIZE, MAX_SIZE)
  const look = resolveAvatarLook(props)
  const key = [
    look.skinColor,
    look.hair,
    look.hairColor,
    look.outfit,
    look.outfitColor,
    look.accessory,
    size,
    elevationDegrees,
  ].join('|')

  return queuePicture(remembered, key, () => {
    const { side, middle, cos, sin } = frame(elevationDegrees)
    const half = side / 2
    const camera = new OrthographicCamera(-half, half, half, -half, 0.05, 30)
    // Looks at the point of the avatar's middle plane that belongs in the middle of the picture,
    // from the front and from above.
    const distance = 5
    camera.position.set(0, middle * cos + sin * distance, -middle * sin + cos * distance)
    camera.lookAt(0, middle * cos, -middle * sin)
    return drawStill({ caller: 'renderAvatarMapFigure', subject: 'map figure', size, pieces: mapFigurePieces(look), camera })
  })
}

export function renderAvatarMapFigure(look: AvatarLook, sizePx: number): Promise<string> {
  return figure(look, sizePx, ELEVATION)
}

/** Development only: the figure from another elevation, for the contact sheet that compares them. */
export function renderAvatarMapFigureFrom(look: AvatarLook, sizePx: number, elevationDegrees: number): Promise<string> {
  return figure(look, sizePx, elevationDegrees)
}
