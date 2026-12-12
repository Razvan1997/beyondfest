import { useEffect, useRef, useState } from 'react'
import { type BufferGeometry, type Material, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { type AvatarLook, avatarPieces } from '../avatar/avatarParts'
import { renderAvatarPortrait } from '../avatar/portrait'
import type { SheetReport } from './sheetReport'

/**
 * Development only: `?key=avatar-portrait` on the preview server. Portraits made by the real
 * `renderAvatarPortrait` (not by the sheet pages), shown as plain <img> at 96, 64 and 40 px: on a disc of
 * a medium colour, on a light page and on a dark page. While it makes them the page also checks what the
 * function promises: one WebGL context at a time and none left alive, no listeners left on the shared
 * geometry and materials, the same picture for the same look without WebGL, a clear refusal without WebGL,
 * transparent corners, and the time one picture takes.
 * This file must never be imported by production code.
 */

const SIZES = [96, 64, 40] as const
const DISC = '#7b8090'
const LIGHT = '#f1f1ec'
const DARK = '#15161b'

const LOOKS: { label: string; look: AvatarLook }[] = [
  { label: 'short, t-shirt', look: { skinColor: '#d9a273', hair: 'short', hairColor: '#5a3b24', outfit: 'tshirt', outfitColor: '#8b6cf0', accessory: 'none' } },
  { label: 'long, hoodie', look: { skinColor: '#f2c9a5', hair: 'long', hairColor: '#e3c06a', outfit: 'hoodie', outfitColor: '#cdf551', accessory: 'none' } },
  { label: 'curly + headphones', look: { skinColor: '#a86f47', hair: 'curly', hairColor: '#1d1b1a', outfit: 'tanktop', outfitColor: '#ff7a5c', accessory: 'headphones' } },
  { label: 'bun, jacket', look: { skinColor: '#6b4226', hair: 'bun', hairColor: '#b5462f', outfit: 'jacket', outfitColor: '#2a2d33', accessory: 'none' } },
  { label: 'mohawk + sunglasses', look: { skinColor: '#f2c9a5', hair: 'mohawk', hairColor: '#cdf551', outfit: 'tshirt', outfitColor: '#f4f4f0', accessory: 'sunglasses' } },
  { label: 'bald + cap', look: { skinColor: '#d9a273', hair: 'bald', hairColor: '#1d1b1a', outfit: 'hoodie', outfitColor: '#f2c14e', accessory: 'cap' } },
  { label: 'all dark', look: { skinColor: '#6b4226', hair: 'long', hairColor: '#1d1b1a', outfit: 'hoodie', outfitColor: '#2a2d33', accessory: 'none' } },
  { label: 'all light', look: { skinColor: '#f2c9a5', hair: 'long', hairColor: '#e3c06a', outfit: 'tshirt', outfitColor: '#f4f4f0', accessory: 'none' } },
  { label: 'curly + flower crown', look: { skinColor: '#a86f47', hair: 'curly', hairColor: '#f27ab0', outfit: 'tanktop', outfitColor: '#f2c14e', accessory: 'flower_crown' } },
  { label: 'short + glow necklace', look: { skinColor: '#d9a273', hair: 'short', hairColor: '#1d1b1a', outfit: 'jacket', outfitColor: '#f4f4f0', accessory: 'glow_necklace' } },
]
/** A look nobody has drawn yet, for the refusal test. */
const UNDRAWN: AvatarLook = { skinColor: '#a86f47', hair: 'bun', hairColor: '#f27ab0', outfit: 'tshirt', outfitColor: '#ff7a5c', accessory: 'cap' }

interface Picture {
  url: string
  width: number
  height: number
  corners: [number, number, number, number]
  topRowMax: number
  sideMax: number
  opaqueShare: number
}

interface Result {
  pictures: Picture[]
  notes: string[]
  error?: string
}

type AnyContext = ReturnType<HTMLCanvasElement['getContext']>

/** Records every WebGL context the page creates, and can make WebGL unavailable. */
function watchContexts() {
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

/** `dispose` listeners on the shared (cached) geometry and materials of the test looks. */
function sharedListeners(): { objects: number; listeners: number } {
  const seen = new Set<BufferGeometry | Material>()
  for (const { look } of LOOKS) {
    for (const piece of avatarPieces(look)) {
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

/** The mistake the portrait avoids: a short-lived renderer that draws the shared objects themselves. */
function drawSharedDirectly(look: AvatarLook): void {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const renderer = new WebGLRenderer({ canvas, alpha: true })
  const scene = new Scene()
  for (const piece of avatarPieces(look)) scene.add(new Mesh(piece.geometry, piece.material))
  const camera = new PerspectiveCamera(30, 1, 0.05, 30)
  camera.position.set(0, 0.2, 1)
  renderer.render(scene, camera)
  renderer.dispose()
  renderer.forceContextLoss()
}

function gpuName(): string {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2')
  if (!gl) return 'no WebGL'
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown renderer'
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

async function measure(url: string): Promise<Picture> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('no 2D canvas')
  context.drawImage(image, 0, 0)
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
  const alpha = (x: number, y: number): number => data[(y * width + x) * 4 + 3]
  let topRowMax = 0
  let sideMax = 0
  let opaque = 0
  for (let x = 0; x < width; x += 1) topRowMax = Math.max(topRowMax, alpha(x, 0))
  for (let y = 0; y < height; y += 1) sideMax = Math.max(sideMax, alpha(0, y), alpha(width - 1, y))
  for (let index = 3; index < data.length; index += 4) if (data[index] >= 250) opaque += 1
  return {
    url,
    width,
    height,
    corners: [alpha(0, 0), alpha(width - 1, 0), alpha(0, height - 1), alpha(width - 1, height - 1)],
    topRowMax,
    sideMax,
    opaqueShare: opaque / (width * height),
  }
}

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const milliseconds = (value: number): string => `${value.toFixed(0)} ms`

async function run(): Promise<Result> {
  const gpu = gpuName()
  const watch = watchContexts()
  try {
    const before = sharedListeners()

    // 1. Every picture asked for at once: the line must draw them one at a time.
    const started = performance.now()
    const finished: number[] = []
    const asked = LOOKS.flatMap(({ look }) => SIZES.map((size) => ({ look, size })))
    const urls = await Promise.all(
      asked.map(({ look, size }) =>
        renderAvatarPortrait(look, size).then((url) => {
          finished.push(performance.now())
          return url
        }),
      ),
    )
    const times = finished.map((time, index) => time - (index === 0 ? started : finished[index - 1]))
    const sorted = [...times.slice(1)].sort((first, second) => first - second)
    const drawn = watch.contexts.length
    const mostAlive = Math.max(...watch.aliveWhenCreated)
    const aliveAfter = watch.alive()
    const after = sharedListeners()

    // 2. The same looks again: the same pictures, and no new WebGL context.
    const againStarted = performance.now()
    const again = await Promise.all(asked.map(({ look, size }) => renderAvatarPortrait(look, size)))
    const againTime = performance.now() - againStarted
    const same = again.every((url, index) => url === urls[index])
    const drawnAgain = watch.contexts.length - drawn

    // 3. Without WebGL: a clear refusal, and the look is drawn once WebGL is back.
    watch.block(true)
    let refusal = 'NOT REFUSED: a picture came back'
    try {
      await renderAvatarPortrait(UNDRAWN, 48)
    } catch (error) {
      refusal = `rejected with "${describe(error)}"`
    }
    watch.block(false)
    let recovered: string
    try {
      recovered = (await renderAvatarPortrait(UNDRAWN, 48)).startsWith('data:image/png') ? 'drawn' : 'NOT a PNG'
    } catch (error) {
      recovered = `STILL rejected: ${describe(error)}`
    }
    const aliveAtEnd = watch.alive()

    // 4. The control: the same count after a renderer that draws the shared objects directly.
    drawSharedDirectly(LOOKS[0].look)
    const control = sharedListeners()

    const pictures = await Promise.all(urls.map(measure))
    const wrongSize = pictures.filter((picture, index) => picture.width !== asked[index].size || picture.height !== asked[index].size).length
    const cornerMax = Math.max(...pictures.flatMap((picture) => picture.corners))
    const topMax = Math.max(...pictures.map((picture) => picture.topRowMax))
    const sideMax = Math.max(...pictures.map((picture) => picture.sideMax))
    const bytes = SIZES.map((size) => {
      const lengths = urls.filter((_, index) => asked[index].size === size).map((url) => url.length)
      return `${size} px: ${(Math.max(...lengths) / 1000).toFixed(1)} kB of text at most`
    })

    return {
      pictures,
      notes: [
        `WebGL of this browser: ${gpu}`,
        `${urls.length} portraits asked for at once -> ${drawn} WebGL contexts created, at most ${mostAlive} other context alive when one was created, ${aliveAfter} alive after the last one`,
        `time per portrait, with the pause of the line: first ${milliseconds(times[0])}, then median ${milliseconds(sorted[Math.floor(sorted.length / 2)])}, slowest ${milliseconds(sorted[sorted.length - 1])}; all ${urls.length} in ${milliseconds(finished[finished.length - 1] - started)}`,
        `dispose listeners on the ${before.objects} shared geometries and materials: ${before.listeners} before, ${after.listeners} after ${urls.length} portraits`,
        `control (a short-lived renderer that draws the shared objects directly, once): ${control.listeners} listeners left behind`,
        `the same ${again.length} looks asked again: ${same ? 'identical pictures' : 'DIFFERENT pictures'}, ${drawnAgain} new WebGL contexts, ${milliseconds(againTime)} in all`,
        `without WebGL: ${refusal}; asked again with WebGL back: ${recovered}; contexts alive at the end: ${aliveAtEnd}`,
        `pictures of the wrong size: ${wrongSize} of ${pictures.length}; alpha: corners at most ${cornerMax}, top row at most ${topMax}, left and right columns at most ${sideMax} (0 = fully transparent)`,
        `size as a data URL: ${bytes.join('; ')}`,
      ],
    }
  } finally {
    watch.restore()
  }
}

/** One run per page load, also under StrictMode's double mount. */
let running: Promise<Result> | undefined

export default function PortraitSheetPage() {
  const [result, setResult] = useState<Result | null>(null)
  const page = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    running ??= run().catch((error: unknown): Result => ({ pictures: [], notes: [], error: describe(error) }))
    void running.then((value) => {
      if (!cancelled) setResult(value)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Once the pictures are on the page, tell the capture tool how large the sheet is.
  useEffect(() => {
    if (!result || !page.current) return
    const report: SheetReport = {
      ready: true,
      key: 'avatar-portrait',
      resolvedKey: 'avatar-portrait',
      known: true,
      page: 1,
      pages: 1,
      width: page.current.scrollWidth,
      height: page.current.scrollHeight,
      deltaRange: [0, 0],
      cells: LOOKS.map(({ label }, lookIndex) => {
        const first = result.pictures[lookIndex * SIZES.length]
        return {
          label: first
            ? `${label} | corners ${first.corners.join(' ')} top row ${first.topRowMax} sides ${first.sideMax} opaque ${(first.opaqueShare * 100).toFixed(0)}% (at ${first.width} px)`
            : label,
          triangles: 0,
          size: [0, 0, 0],
          minY: 0,
          opened: 0,
        }
      }),
      notes: result.notes,
      error: result.error,
    }
    window.__sheet = report
  }, [result])

  const row = (background: string, lookIndex: number, disc: boolean) => (
    <div style={{ background, display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', height: 96 }}>
      {SIZES.map((size, sizeIndex) => {
        const picture = result?.pictures[lookIndex * SIZES.length + sizeIndex]
        const image = picture ? <img src={picture.url} width={size} height={size} alt="" style={{ display: 'block' }} /> : null
        return disc ? (
          <div key={size} style={{ width: size, height: size, borderRadius: '50%', overflow: 'hidden', background: DISC }}>
            {image}
          </div>
        ) : (
          <div key={size} style={{ width: size, height: size }}>
            {image}
          </div>
        )
      })}
    </div>
  )

  return (
    <div ref={page} style={{ width: 1180, background: '#0c0d11', color: '#edeff3', font: '13px/1.35 system-ui, sans-serif' }}>
      <div style={{ height: 44, display: 'flex', alignItems: 'center', gap: 16, padding: '0 12px' }}>
        <strong style={{ fontSize: 16 }}>avatar-portrait</strong>
        <span>
          made by renderAvatarPortrait, shown as plain images at 96, 64 and 40 px · per look: on a disc of {DISC}, on a
          light page, on a dark page
        </span>
        {result?.error && <span style={{ color: '#f87171' }}>error: {result.error}</span>}
        {!result && <span>drawing…</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 232px)', gap: 4, padding: '0 2px' }}>
        {LOOKS.map(({ label }, lookIndex) => (
          <div key={label} style={{ background: '#4a4d55' }}>
            <div style={{ fontWeight: 600, padding: '3px 8px' }}>{label}</div>
            {row(DARK, lookIndex, true)}
            {row(LIGHT, lookIndex, false)}
            {row(DARK, lookIndex, false)}
          </div>
        ))}
      </div>
      <div style={{ padding: '10px 12px 14px' }}>
        {result?.notes.map((note) => (
          <div key={note} style={{ opacity: 0.85 }}>
            {note}
          </div>
        ))}
      </div>
    </div>
  )
}
