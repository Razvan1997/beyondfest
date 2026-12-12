import {
  type BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import { LIGHT_RIG } from '../lightRig'
import { AVATAR_CAMERA, type AvatarLook, avatarPieces, resolveAvatarLook } from './avatarParts'

/**
 * The avatar as a still picture, for lists, badges and map pins: places that must not keep a WebGL canvas alive.
 *
 *   const url = await renderAvatarPortrait({ skinColor, hair, hairColor, outfit, outfitColor, accessory }, 96)
 *   <img src={url} width={40} height={40} />
 *
 * The picture is a square, transparent PNG (a data URL) of `sizePx` real pixels: head and shoulders
 * (AVATAR_CAMERA.portrait), the rest pose, the same geometry, materials and lights as <AvatarModel />.
 * Ask for the size on screen times the device pixel ratio (40 CSS px on a phone: about 120). 16 to 512.
 *
 * Show it on a disc of a medium colour, #7b8090, not straight on the page: a look that is all dark
 * disappears on a dark page and a white outfit disappears on a light one. The disc is the caller's;
 * the picture itself has no background. Clipped to a circle, only the corners of the shoulders are lost.
 *
 * How it works, and why:
 * - One WebGL renderer per picture, on a canvas that never enters the page, released right after
 *   (`dispose` and `forceContextLoss`): the phone keeps no extra WebGL context next to the map and the AR session.
 * - It draws clones of the cached geometry and its own copies of the materials, and disposes them at the end.
 *   A renderer leaves a `dispose` listener on everything it draws; on the shared cache those would pile up.
 * - Calls wait in a line and are drawn one at a time, with a pause between them for the interface.
 * - The same look at the same size is drawn once: later calls get the same picture, without WebGL.
 * - It is drawn three times larger (twice, above 128 px) and scaled down, for clean edges at 40 px.
 *
 * The promise is rejected, with a clear message, when the device gives no WebGL context:
 * the caller shows its own drawn stand-in. A failed look is tried again on the next call.
 */

const MIN_SIZE = 16
const MAX_SIZE = 512
/** Pictures remembered, oldest forgotten first. A 96 px picture is about 6 kB of text. */
const REMEMBERED = 96

const remembered = new Map<string, Promise<string>>()
/** The end of the line: the next picture starts after this settles. */
let line: Promise<unknown> = Promise.resolve()

/** Lets the page handle input and paint between two pictures. */
const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

export function renderAvatarPortrait(props: AvatarLook, sizePx: number): Promise<string> {
  const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(sizePx) || MIN_SIZE))
  const look = resolveAvatarLook(props)
  const key = [look.skinColor, look.hair, look.hairColor, look.outfit, look.outfitColor, look.accessory, size].join('|')

  const known = remembered.get(key)
  if (known) {
    // Used again: it moves to the young end.
    remembered.delete(key)
    remembered.set(key, known)
    return known
  }

  const picture = line.then(pause).then(() => draw(look, size))
  line = picture.catch(() => undefined)
  remembered.set(key, picture)
  // A failure is not remembered: WebGL may be back on the next call.
  picture.catch(() => {
    if (remembered.get(key) === picture) remembered.delete(key)
  })
  if (remembered.size > REMEMBERED) {
    const oldest = remembered.keys().next()
    if (!oldest.done) remembered.delete(oldest.value)
  }
  return picture
}

function draw(look: AvatarLook, size: number): string {
  const scale = size <= 128 ? 3 : 2
  const canvas = document.createElement('canvas')
  canvas.width = size * scale
  canvas.height = size * scale

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  } catch (cause) {
    throw new Error('renderAvatarPortrait: WebGL is not available, no portrait was drawn', { cause })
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

    for (const piece of avatarPieces(look)) {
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

    const { fov, position, target } = AVATAR_CAMERA.portrait
    const camera = new PerspectiveCamera(fov, 1, 0.05, 30)
    camera.position.set(...position)
    camera.lookAt(...target)
    renderer.render(scene, camera)
    if (renderer.getContext().isContextLost()) {
      throw new Error('renderAvatarPortrait: the WebGL context was lost while drawing, no portrait was drawn')
    }

    const output = document.createElement('canvas')
    output.width = size
    output.height = size
    const context = output.getContext('2d')
    if (!context) throw new Error('renderAvatarPortrait: no 2D canvas to scale the picture on')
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
