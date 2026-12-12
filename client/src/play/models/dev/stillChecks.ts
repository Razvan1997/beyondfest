import { type BufferGeometry, type Material, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { AvatarPiece } from '../avatar/avatarParts'

/**
 * Development only: what the sheets of the still pictures (the portrait, the figure on the map) use to
 * check what those functions promise, by counting and measuring instead of reading the code.
 * This file must never be imported by production code.
 */

type AnyContext = ReturnType<HTMLCanvasElement['getContext']>

/** Records every WebGL context the page creates, and can make WebGL unavailable. */
export function watchContexts() {
  const original = HTMLCanvasElement.prototype.getContext
  const contexts: WebGLRenderingContext[] = []
  const aliveWhenCreated: number[] = []
  let blocked = false
  const alive = (): number => contexts.filter((context) => !context.isContextLost()).length
  const patched = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]): AnyContext {
    const webgl = type.includes('webgl')
    if (webgl && blocked) return null
    const before = alive()
    const context = (original as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => AnyContext).call(this, type, ...rest)
    if (webgl && context && !contexts.includes(context as WebGLRenderingContext)) {
      contexts.push(context as WebGLRenderingContext)
      aliveWhenCreated.push(before)
    }
    return context
  }
  HTMLCanvasElement.prototype.getContext = patched as typeof original
  return {
    contexts,
    aliveWhenCreated,
    alive,
    block(value: boolean) {
      blocked = value
    },
    restore() {
      HTMLCanvasElement.prototype.getContext = original
    },
  }
}

/** `dispose` listeners on shared (cached) geometry and materials: the pieces of several pictures, each object counted once. */
export function sharedListeners(pictures: AvatarPiece[][]): { objects: number; listeners: number } {
  const seen = new Set<BufferGeometry | Material>()
  for (const pieces of pictures) {
    for (const piece of pieces) {
      seen.add(piece.geometry)
      seen.add(piece.material)
    }
  }
  let listeners = 0
  for (const object of seen) {
    listeners += (object as unknown as { _listeners?: Record<string, unknown[]> })._listeners?.dispose?.length ?? 0
  }
  return { objects: seen.size, listeners }
}

/** The mistake the still pictures avoid: a short-lived renderer that draws the shared objects themselves. */
export function drawSharedDirectly(pieces: AvatarPiece[]): void {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const renderer = new WebGLRenderer({ canvas, alpha: true })
  const scene = new Scene()
  for (const piece of pieces) scene.add(new Mesh(piece.geometry, piece.material))
  const camera = new PerspectiveCamera(30, 1, 0.05, 30)
  camera.position.set(0, 0.2, 1)
  renderer.render(scene, camera)
  renderer.dispose()
  renderer.forceContextLoss()
}

export function gpuName(): string {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2')
  if (!gl) return 'no WebGL'
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown renderer'
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

/** The pixels of a picture given as a URL (a data URL, or a file of the preview server). */
export async function readPixels(url: string): Promise<ImageData> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('no 2D canvas')
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

export const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error))
export const milliseconds = (value: number): string => `${value.toFixed(0)} ms`
