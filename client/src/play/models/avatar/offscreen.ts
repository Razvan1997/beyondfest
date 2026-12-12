import {
  type BufferGeometry,
  type Camera,
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  Scene,
  WebGLRenderer,
} from 'three'
import { LIGHT_RIG } from '../lightRig'
import type { AvatarPiece } from './avatarParts'

/**
 * What the still pictures of the avatar have in common (the portrait, portrait.ts, and the figure on the
 * map, mapFigure.ts): one line for every picture of every kind, a memory of the pictures already made,
 * and one way of drawing with a WebGL renderer that lives only for that picture.
 *
 * - One line: `queuePicture` draws one picture at a time, with a pause between two for the interface,
 *   whichever function asked. Two WebGL contexts of these pictures are never alive together,
 *   also when portraits and map figures are asked for at once.
 * - One renderer per picture (`drawStill`), on a canvas that never enters the page, released right after
 *   (`dispose`, then `forceContextLoss`): the phone keeps no extra WebGL context next to the map.
 * - It draws clones of the cached geometry and its own copies of the materials, and disposes them at the end.
 *   A renderer leaves a `dispose` listener on everything it draws; on the shared cache those would pile up.
 * - It draws three times larger (twice, above 128 px) and scales down, for clean edges at small sizes.
 *
 * None of this may run during an AR session: the session owns the GPU and the one WebGL context that matters.
 */

/** The end of the line: the next picture, of any kind, starts after this settles. */
let line: Promise<unknown> = Promise.resolve()

/** Lets the page handle input and paint between two pictures. */
const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Pictures already made (or being made), oldest first; the oldest is forgotten above `limit`. */
export interface PictureMemory {
  readonly limit: number
  readonly pictures: Map<string, Promise<string>>
}

export function pictureMemory(limit: number): PictureMemory {
  return { limit, pictures: new Map() }
}

/** The side of a picture in whole pixels, kept between two limits. */
export function pixelSize(sizePx: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(sizePx) || min))
}

/**
 * The picture remembered under `key`, or `draw` put at the end of the line and its result remembered.
 * A failure is not remembered: WebGL may be back on the next call.
 */
export function queuePicture(memory: PictureMemory, key: string, draw: () => string): Promise<string> {
  const { pictures } = memory
  const known = pictures.get(key)
  if (known) {
    // Used again: it moves to the young end.
    pictures.delete(key)
    pictures.set(key, known)
    return known
  }

  const picture = line.then(pause).then(draw)
  line = picture.catch(() => undefined)
  pictures.set(key, picture)
  picture.catch(() => {
    if (pictures.get(key) === picture) pictures.delete(key)
  })
  if (pictures.size > memory.limit) {
    const oldest = pictures.keys().next()
    if (!oldest.done) pictures.delete(oldest.value)
  }
  return picture
}

export interface StillPicture {
  /** The public function that draws it, for the messages of its errors: 'renderAvatarPortrait'. */
  caller: string
  /** What the picture is, in the same messages: 'portrait'. */
  subject: string
  /** Side of the square picture, in real pixels. */
  size: number
  /** What is in the picture. The shared, cached objects: they are cloned here, never drawn themselves. */
  pieces: readonly AvatarPiece[]
  /** A camera for a square picture, already placed and aimed. */
  camera: Camera
}

/**
 * Draws one picture, now, and returns it as the data URL of a transparent PNG. Call it only through
 * `queuePicture`. Throws, with a clear message, when the device gives no WebGL context.
 */
export function drawStill({ caller, subject, size, pieces, camera }: StillPicture): string {
  const scale = size <= 128 ? 3 : 2
  const canvas = document.createElement('canvas')
  canvas.width = size * scale
  canvas.height = size * scale

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  } catch (cause) {
    throw new Error(`${caller}: WebGL is not available, no ${subject} was drawn`, { cause })
  }

  const geometries: BufferGeometry[] = []
  const materials = new Map<Material, Material>()
  try {
    renderer.setPixelRatio(1)
    renderer.setSize(canvas.width, canvas.height, false)
    renderer.setClearColor(0x000000, 0)

    const scene = new Scene()
    const { hemisphere, directional } = LIGHT_RIG
    scene.add(new HemisphereLight(hemisphere.sky, hemisphere.ground, hemisphere.intensity))
    const sun = new DirectionalLight(directional.color, directional.intensity)
    sun.position.set(...directional.position)
    scene.add(sun)

    for (const piece of pieces) {
      // Never the cached objects themselves: see the note about listeners at the top.
      const geometry = piece.geometry.clone()
      geometries.push(geometry)
      let material = materials.get(piece.material)
      if (!material) {
        material = piece.material.clone()
        materials.set(piece.material, material)
      }
      scene.add(new Mesh(geometry, material))
    }

    renderer.render(scene, camera)
    if (renderer.getContext().isContextLost()) {
      throw new Error(`${caller}: the WebGL context was lost while drawing, no ${subject} was drawn`)
    }

    const output = document.createElement('canvas')
    output.width = size
    output.height = size
    const context = output.getContext('2d')
    if (!context) throw new Error(`${caller}: no 2D canvas to scale the picture on`)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(canvas, 0, 0, size, size)
    return output.toDataURL('image/png')
  } finally {
    // While the renderer is alive, so that it frees their buffers and takes its listeners off them.
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials.values()) material.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    // The drawing buffer goes now, not when the canvas is collected.
    canvas.width = 0
    canvas.height = 0
  }
}
