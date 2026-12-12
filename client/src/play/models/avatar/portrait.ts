import { PerspectiveCamera } from 'three'
import { AVATAR_CAMERA, type AvatarLook, avatarPieces, resolveAvatarLook } from './avatarParts'
import { drawStill, pictureMemory, pixelSize, queuePicture } from './offscreen'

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
 * How it works, and why (the machinery is in offscreen.ts, shared with the figure on the map):
 * - One WebGL renderer per picture, on a canvas that never enters the page, released right after
 *   (`dispose` and `forceContextLoss`): the phone keeps no extra WebGL context next to the map and the AR session.
 * - It draws clones of the cached geometry and its own copies of the materials, and disposes them at the end.
 *   A renderer leaves a `dispose` listener on everything it draws; on the shared cache those would pile up.
 * - Calls wait in a line and are drawn one at a time, with a pause between them for the interface.
 *   The line is the same one for `renderAvatarMapFigure`: the two never draw at the same time.
 * - The same look at the same size is drawn once: later calls get the same picture, without WebGL.
 * - It is drawn three times larger (twice, above 128 px) and scaled down, for clean edges at 40 px.
 *
 * The promise is rejected, with a clear message, when the device gives no WebGL context:
 * the caller shows its own drawn stand-in. A failed look is tried again on the next call.
 */

const MIN_SIZE = 16
const MAX_SIZE = 512
/** Pictures remembered, oldest forgotten first. A 96 px picture is about 6 kB of text. */
const remembered = pictureMemory(96)

export function renderAvatarPortrait(props: AvatarLook, sizePx: number): Promise<string> {
  const size = pixelSize(sizePx, MIN_SIZE, MAX_SIZE)
  const look = resolveAvatarLook(props)
  const key = [look.skinColor, look.hair, look.hairColor, look.outfit, look.outfitColor, look.accessory, size].join('|')

  return queuePicture(remembered, key, () => {
    const { fov, position, target } = AVATAR_CAMERA.portrait
    const camera = new PerspectiveCamera(fov, 1, 0.05, 30)
    camera.position.set(...position)
    camera.lookAt(...target)
    return drawStill({ caller: 'renderAvatarPortrait', subject: 'portrait', size, pieces: avatarPieces(look), camera })
  })
}
