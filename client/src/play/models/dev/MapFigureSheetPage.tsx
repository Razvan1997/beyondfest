import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { ACCESSORY_KEYS, AVATAR_DEFAULTS, type AvatarLook, HAIR_KEYS } from '../avatar/avatarParts'
import {
  AVATAR_MAP_FIGURE_ANCHOR,
  AVATAR_MAP_FIGURE_ELEVATION,
  AVATAR_MAP_FIGURE_FOOTPRINT,
  mapFigureAnchor,
  mapFigureFootprint,
  mapFigurePieces,
  renderAvatarMapFigure,
  renderAvatarMapFigureFrom,
} from '../avatar/mapFigure'
import { renderAvatarPortrait } from '../avatar/portrait'
import type { SheetReport } from './sheetReport'
import { describe, drawSharedDirectly, gpuName, milliseconds, readPixels, sharedListeners, watchContexts } from './stillChecks'

/**
 * Development only: `?key=avatar-map-figure` on the preview server. The player's figure for the map, made by
 * the real `renderAvatarMapFigure` and shown as plain <img> at real pixels on the colours of a map.
 *   page 1  every look at 64, 56 and 28 px on light and dark map colours, and the checks on the function:
 *           one WebGL context at a time (also mixed with portraits), none left alive, no listeners left on
 *           the shared geometry and materials, a clear refusal without WebGL, transparent borders, timing
 *   page 2  the 56 and 28 px pictures three times larger, without smoothing
 *   page 3  the camera heights compared (45, 42 and 35 degrees above the horizon)
 *   page 4  next to the existing map markers, and the anchor drawn over the picture and measured on it
 * `&export=me` only makes the stand-in file's picture (tools/models/me-marker.mjs writes it to disk).
 * This file must never be imported by production code.
 */

const SIZES = [64, 56, 28] as const
const ELEVATIONS = [45, 42, 35] as const
const ZOOM = 3
const PAGES = 4

const BACKGROUNDS: { label: string; color: string; ink: string }[] = [
  { label: 'land #f2efe9', color: '#f2efe9', ink: '#3a3e4a' },
  { label: 'park #cfeac3', color: '#cfeac3', ink: '#3a3e4a' },
  { label: 'water #a9d6f6', color: '#a9d6f6', ink: '#3a3e4a' },
  { label: 'dark veil #1c2633', color: '#1c2633', ink: '#edeff3' },
  { label: 'dark map #14161b', color: '#14161b', ink: '#edeff3' },
]
const LAND = BACKGROUNDS[0]
const PARK = BACKGROUNDS[1]
const DARK = BACKGROUNDS[3]

const LOOKS: { label: string; look: AvatarLook }[] = [
  { label: 'default of the kit', look: { ...AVATAR_DEFAULTS } },
  { label: 'all dark', look: { skinColor: '#6b4226', hair: 'long', hairColor: '#1d1b1a', outfit: 'hoodie', outfitColor: '#2a2d33', accessory: 'none' } },
  { label: 'all light', look: { skinColor: '#f2c9a5', hair: 'long', hairColor: '#e3c06a', outfit: 'tshirt', outfitColor: '#f4f4f0', accessory: 'none' } },
  { label: 'mohawk + sunglasses', look: { skinColor: '#f2c9a5', hair: 'mohawk', hairColor: '#cdf551', outfit: 'tshirt', outfitColor: '#f4f4f0', accessory: 'sunglasses' } },
  { label: 'bun, jacket', look: { skinColor: '#6b4226', hair: 'bun', hairColor: '#b5462f', outfit: 'jacket', outfitColor: '#2a2d33', accessory: 'none' } },
  { label: 'bald + cap', look: { skinColor: '#d9a273', hair: 'bald', hairColor: '#1d1b1a', outfit: 'hoodie', outfitColor: '#f2c14e', accessory: 'cap' } },
  { label: 'curly + headphones', look: { skinColor: '#a86f47', hair: 'curly', hairColor: '#1d1b1a', outfit: 'tanktop', outfitColor: '#ff7a5c', accessory: 'headphones' } },
  { label: 'curly + flower crown', look: { skinColor: '#a86f47', hair: 'curly', hairColor: '#f27ab0', outfit: 'tanktop', outfitColor: '#f2c14e', accessory: 'flower_crown' } },
  { label: 'long, lime hoodie', look: { skinColor: '#f2c9a5', hair: 'long', hairColor: '#5a3b24', outfit: 'hoodie', outfitColor: '#cdf551', accessory: 'none' } },
  { label: 'short + glow necklace', look: { skinColor: '#d9a273', hair: 'short', hairColor: '#5a3b24', outfit: 'jacket', outfitColor: '#8b6cf0', accessory: 'glow_necklace' } },
]
/** Indexes into LOOKS: the looks of the pages that show only a few. */
const ELEVATION_LOOKS = [0, 5, 3, 6, 2]
const ANCHOR_LOOKS = [3, 4, 5, 0]
const NEIGHBOUR_LOOKS = [0, 6, 1]
/** A look nobody has drawn yet, for the refusal test. */
const UNDRAWN: AvatarLook = { skinColor: '#a86f47', hair: 'bun', hairColor: '#f27ab0', outfit: 'tshirt', outfitColor: '#ff7a5c', accessory: 'cap' }
/** The markers already on the map, as the map shows them: the 256 px files, scaled by the browser. */
const NEIGHBOURS = ['npc_dj', 'chest_starter', 'chest_rare', 'coin_bundle', 'stage', 'prize_stand', 'announcement']
/** The ones that fit in a row when shown three times larger. */
const NEIGHBOURS_ZOOMED = ['npc_dj', 'chest_starter', 'prize_stand']
const ANCHOR_SIZE = 512
const ANCHOR_SHOWN = 256

interface AnchorCheck {
  label: string
  url: string
  /** Measured on the picture, as fractions: the centre of the base on the ground. */
  x: number
  /** From the front tip of the base and its measured half-width. */
  yFromTip: number
  /** From the lowest of the widest rows of the picture. */
  yFromWidest: number
  halfWidth: number
}

interface Result {
  /** Figures by `${look index}|${size}|${elevation}`. */
  figures: Record<string, string>
  anchors: AnchorCheck[]
  /** Marker files scaled to a size, by `${name}|${size}`; a file that is missing has no entry. */
  files: Record<string, string>
  me?: string
  notes: string[]
  error?: string
}

declare global {
  interface Window {
    /** What tools/models/me-marker.mjs writes to client/public/models/markers/me.png. */
    __mapFigureMe?: { png: string; anchor: { x: number; y: number }; footprint: { rx: number; ry: number }; elevation: number }
  }
}

const figureKey = (lookIndex: number, size: number, elevation: number): string => `${lookIndex}|${size}|${elevation}`

/** The real function at its own elevation; the sheet-only variant at any other. */
const figure = (look: AvatarLook, size: number, elevation: number = AVATAR_MAP_FIGURE_ELEVATION): Promise<string> =>
  elevation === AVATAR_MAP_FIGURE_ELEVATION ? renderAvatarMapFigure(look, size) : renderAvatarMapFigureFrom(look, size, elevation)

const trianglesOf = (look: AvatarLook): number =>
  mapFigurePieces(look).reduce((total, piece) => total + piece.geometry.attributes.position.count / 3, 0)

interface Alpha {
  width: number
  height: number
  corners: number
  /** The largest alpha on the outermost row or column of each side. */
  border: number
  /** Transparent rows and columns between the picture's edge and the first pixel with any alpha. */
  gap: { top: number; bottom: number; left: number; right: number }
}

async function measureAlpha(url: string): Promise<Alpha> {
  const { data, width, height } = await readPixels(url)
  const alpha = (x: number, y: number): number => data[(y * width + x) * 4 + 3]
  let border = 0
  for (let x = 0; x < width; x += 1) border = Math.max(border, alpha(x, 0), alpha(x, height - 1))
  for (let y = 0; y < height; y += 1) border = Math.max(border, alpha(0, y), alpha(width - 1, y))
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (alpha(x, y) === 0) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  return {
    width,
    height,
    corners: Math.max(alpha(0, 0), alpha(width - 1, 0), alpha(0, height - 1), alpha(width - 1, height - 1)),
    border,
    gap: { top: minY, bottom: height - 1 - maxY, left: minX, right: width - 1 - maxX },
  }
}

/**
 * Where the base stands, measured on a picture, without the numbers of the camera's frame: the base is a
 * disc on the ground and the widest thing in the picture, so its widest row passes through its centre,
 * and its front tip is below that centre by its half-width times the sine of the elevation.
 */
async function measureAnchor(label: string, url: string, elevation: number): Promise<AnchorCheck> {
  const { data, width, height } = await readPixels(url)
  const alpha = (x: number, y: number): number => data[(y * width + x) * 4 + 3] / 255
  const coverage: number[] = []
  for (let y = 0; y < height; y += 1) {
    let sum = 0
    for (let x = 0; x < width; x += 1) sum += alpha(x, y)
    coverage.push(sum)
  }
  const widest = Math.max(...coverage)
  let widestLow = 0
  for (let y = 0; y < height; y += 1) if (coverage[y] >= widest - 0.75) widestLow = y
  let weighted = 0
  for (let x = 0; x < width; x += 1) weighted += (x + 0.5) * alpha(x, widestLow)
  const centreX = weighted / coverage[widestLow]
  // The front tip: how far the solid base goes on below that row, down the middle column.
  const column = Math.min(width - 1, Math.max(0, Math.floor(centreX)))
  let tip = widestLow
  for (let y = widestLow; y < height; y += 1) tip += alpha(column, y)
  const halfWidth = widest / 2
  return {
    label,
    url,
    x: centreX / width,
    yFromTip: (tip - halfWidth * Math.sin((elevation * Math.PI) / 180)) / height,
    yFromWidest: (widestLow + 0.5) / height,
    halfWidth: halfWidth / width,
  }
}

const fixed = (value: number, digits = 4): string => value.toFixed(digits)

/** What the browser shows for a marker file in an <img> of `size` pixels, kept as pixels. Undefined: no such file. */
async function scaleFile(url: string, size: number): Promise<string | undefined> {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    return undefined
  }
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return undefined
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, size, size)
  return canvas.toDataURL('image/png')
}

/** Page 1: the pictures, and everything that is counted. */
async function runChecks(result: Result): Promise<void> {
  const gpu = gpuName()
  const watch = watchContexts()
  try {
    const shared = () => LOOKS.map(({ look }) => mapFigurePieces(look))
    const before = sharedListeners(shared())

    // 1. Every figure asked for at once: the line must draw them one at a time.
    const started = performance.now()
    const finished: number[] = []
    const asked = LOOKS.flatMap((_, lookIndex) => SIZES.map((size) => ({ lookIndex, size })))
    const urls = await Promise.all(
      asked.map(({ lookIndex, size }) =>
        figure(LOOKS[lookIndex].look, size).then((url) => {
          finished.push(performance.now())
          return url
        }),
      ),
    )
    asked.forEach(({ lookIndex, size }, index) => {
      result.figures[figureKey(lookIndex, size, AVATAR_MAP_FIGURE_ELEVATION)] = urls[index]
    })
    const times = finished.map((time, index) => time - (index === 0 ? started : finished[index - 1]))
    const sorted = [...times.slice(1)].sort((first, second) => first - second)
    const drawn = watch.contexts.length
    const mostAlive = Math.max(...watch.aliveWhenCreated)
    const aliveAfter = watch.alive()

    // 2. Figures and portraits asked for at once, in turn: still one context at a time.
    const mixedStarted = performance.now()
    const mixed = await Promise.all(
      LOOKS.flatMap(({ look }) => [figure(look, 48), renderAvatarPortrait(look, 40)]),
    )
    const mixedTime = performance.now() - mixedStarted
    const mixedDrawn = watch.contexts.length - drawn
    const mixedMostAlive = Math.max(...watch.aliveWhenCreated.slice(drawn))
    const mixedAliveAfter = watch.alive()
    const after = sharedListeners(shared())

    // 3. The same figures again: the same pictures, and no new WebGL context.
    const contextsBeforeAgain = watch.contexts.length
    const againStarted = performance.now()
    const again = await Promise.all(asked.map(({ lookIndex, size }) => figure(LOOKS[lookIndex].look, size)))
    const againTime = performance.now() - againStarted
    const same = again.every((url, index) => url === urls[index])
    const drawnAgain = watch.contexts.length - contextsBeforeAgain

    // 4. Without WebGL: a clear refusal from both functions, and the look is drawn once WebGL is back.
    watch.block(true)
    const refuse = async (draw: () => Promise<string>): Promise<string> => {
      try {
        await draw()
        return 'NOT REFUSED: a picture came back'
      } catch (error) {
        return `rejected with "${describe(error)}"`
      }
    }
    const refusals = await Promise.all([
      refuse(() => figure(UNDRAWN, 44)),
      refuse(() => renderAvatarPortrait(UNDRAWN, 44)),
      refuse(() => figure(UNDRAWN, 52)),
    ])
    watch.block(false)
    let recovered: string
    try {
      recovered = (await figure(UNDRAWN, 44)).startsWith('data:image/png') ? 'drawn' : 'NOT a PNG'
    } catch (error) {
      recovered = `STILL rejected: ${describe(error)}`
    }
    const aliveAtEnd = watch.alive()

    // 5. The control: the same count after a renderer that draws the shared objects directly.
    drawSharedDirectly(mapFigurePieces(LOOKS[0].look))
    const control = sharedListeners(shared())

    // 6. The alpha channel of the pictures on this page.
    const alphas = await Promise.all(urls.map(measureAlpha))
    const wrongSize = alphas.filter((alpha, index) => alpha.width !== asked[index].size || alpha.height !== asked[index].size).length
    const bySize = SIZES.map((size) => {
      const ofSize = alphas.filter((_, index) => asked[index].size === size)
      const gaps = (side: 'top' | 'bottom' | 'left' | 'right'): number => Math.min(...ofSize.map((alpha) => alpha.gap[side]))
      return `${size} px: border alpha at most ${Math.max(...ofSize.map((alpha) => alpha.border))}, empty rows top ${gaps('top')} bottom ${gaps('bottom')}, empty columns left ${gaps('left')} right ${gaps('right')}`
    })
    const bytes = SIZES.map((size) => {
      const lengths = urls.filter((_, index) => asked[index].size === size).map((url) => url.length)
      return `${size} px: ${(Math.max(...lengths) / 1000).toFixed(1)} kB`
    })

    // 7. The fixed frame holds every head: all hair x accessory, in two outfits, at 64 px.
    const sweepStarted = performance.now()
    const combos = HAIR_KEYS.flatMap((hair) =>
      ACCESSORY_KEYS.flatMap((accessory) =>
        (['hoodie', 'jacket'] as const).map((outfit): AvatarLook => ({ ...AVATAR_DEFAULTS, hair, accessory, outfit })),
      ),
    )
    const sweep = await Promise.all(combos.map((look) => figure(look, 64).then(measureAlpha)))
    const sweepTime = performance.now() - sweepStarted
    const nearestTop = sweep.reduce((best, alpha, index) => (alpha.gap.top < sweep[best].gap.top ? index : best), 0)
    const sweepBorder = Math.max(...sweep.map((alpha) => alpha.border))
    // The smallest size the function gives, for the two tallest looks.
    const smallest = await Promise.all(
      (['mohawk', 'bun'] as const).map((hair) => figure({ ...AVATAR_DEFAULTS, hair }, 24).then(measureAlpha)),
    )

    // 8. The sizes a phone asks for: 56 CSS px at a device pixel ratio of 3, and the largest.
    const large: string[] = []
    for (const size of [168, 512]) {
      const before = performance.now()
      const url = await figure(LOOKS[7].look, size)
      large.push(`${size} px: ${milliseconds(performance.now() - before)}, ${(url.length / 1000).toFixed(1)} kB`)
    }

    const triangles = LOOKS.map(({ look }) => trianglesOf(look))
    result.notes.push(
      `WebGL of this browser: ${gpu}`,
      `anchor AVATAR_MAP_FIGURE_ANCHOR = { x: ${AVATAR_MAP_FIGURE_ANCHOR.x}, y: ${AVATAR_MAP_FIGURE_ANCHOR.y} }; base on the ground AVATAR_MAP_FIGURE_FOOTPRINT = { rx: ${AVATAR_MAP_FIGURE_FOOTPRINT.rx}, ry: ${AVATAR_MAP_FIGURE_FOOTPRINT.ry} }; seen from ${AVATAR_MAP_FIGURE_ELEVATION} degrees above the horizon`,
      `${urls.length} figures asked for at once -> ${drawn} WebGL contexts created, at most ${mostAlive} other context alive when one was created, ${aliveAfter} alive after the last one`,
      `${mixed.length} figures and portraits asked for at once, in turn -> ${mixedDrawn} WebGL contexts created, at most ${mixedMostAlive} other context alive when one was created, ${mixedAliveAfter} alive after the last one, ${milliseconds(mixedTime)} in all`,
      `time per figure, with the pause of the line: first ${milliseconds(times[0])}, then median ${milliseconds(sorted[Math.floor(sorted.length / 2)])}, slowest ${milliseconds(sorted[sorted.length - 1])}; all ${urls.length} in ${milliseconds(finished[finished.length - 1] - started)}`,
      `dispose listeners on the ${before.objects} shared geometries and materials (the looks and the base): ${before.listeners} before, ${after.listeners} after ${urls.length + mixed.length} pictures`,
      `control (a short-lived renderer that draws the shared objects directly, once): ${control.listeners} listeners left behind`,
      `the same ${again.length} figures asked again: ${same ? 'identical pictures' : 'DIFFERENT pictures'}, ${drawnAgain} new WebGL contexts, ${milliseconds(againTime)} in all`,
      `without WebGL: figure ${refusals[0]}; portrait ${refusals[1]}; figure again ${refusals[2]}`,
      `asked again with WebGL back: ${recovered}; contexts alive at the end: ${aliveAtEnd}`,
      `pictures of the wrong size: ${wrongSize} of ${alphas.length}; corners at most ${Math.max(...alphas.map((alpha) => alpha.corners))}; ${bySize.join(' | ')}`,
      `every hair x accessory in a hoodie and a jacket (${combos.length} looks at 64 px, ${milliseconds(sweepTime)}): border alpha at most ${sweepBorder}; nearest to the top edge: ${combos[nearestTop].hair} + ${combos[nearestTop].accessory}, ${sweep[nearestTop].gap.top} empty rows; empty columns at the sides at least ${Math.min(...sweep.map((alpha) => Math.min(alpha.gap.left, alpha.gap.right)))}`,
      `at 24 px, the smallest size (mohawk, top knot): border alpha at most ${Math.max(...smallest.map((alpha) => alpha.border))}, empty rows top ${Math.min(...smallest.map((alpha) => alpha.gap.top))} bottom ${Math.min(...smallest.map((alpha) => alpha.gap.bottom))}`,
      `size as a data URL at most: ${bytes.join('; ')}`,
      `one figure at the sizes a phone asks for (the look with most triangles; time with the pause of the line): ${large.join('; ')}`,
      `triangles with the base: ${Math.min(...triangles)} to ${Math.max(...triangles)}`,
    )
  } finally {
    watch.restore()
  }
}

async function run(page: number, exportMe: boolean): Promise<Result> {
  const result: Result = { figures: {}, anchors: [], files: {}, notes: [] }
  const want = async (lookIndex: number, size: number, elevation: number = AVATAR_MAP_FIGURE_ELEVATION): Promise<void> => {
    result.figures[figureKey(lookIndex, size, elevation)] = await figure(LOOKS[lookIndex].look, size, elevation)
  }

  if (exportMe) {
    result.me = await renderAvatarMapFigure(AVATAR_DEFAULTS, 256)
    window.__mapFigureMe = {
      png: result.me,
      anchor: AVATAR_MAP_FIGURE_ANCHOR,
      footprint: AVATAR_MAP_FIGURE_FOOTPRINT,
      elevation: AVATAR_MAP_FIGURE_ELEVATION,
    }
    return result
  }

  if (page === 1) await runChecks(result)
  if (page === 2) {
    await Promise.all(LOOKS.flatMap((_, lookIndex) => [want(lookIndex, 56), want(lookIndex, 28)]))
  }
  if (page === 3) {
    await Promise.all(ELEVATION_LOOKS.flatMap((lookIndex) => ELEVATIONS.flatMap((elevation) => [want(lookIndex, 56, elevation), want(lookIndex, 28, elevation)])))
    for (const elevation of ELEVATIONS) {
      const anchor = mapFigureAnchor(elevation)
      const footprint = mapFigureFootprint(elevation)
      result.notes.push(
        `${elevation} degrees: anchor y ${anchor.y}, base on the ground ${footprint.rx} x ${footprint.ry} of the picture${elevation === AVATAR_MAP_FIGURE_ELEVATION ? '  <- the one renderAvatarMapFigure uses' : ''}`,
      )
    }
  }
  if (page === 4) {
    await Promise.all(NEIGHBOUR_LOOKS.flatMap((lookIndex) => SIZES.map((size) => want(lookIndex, size))))
    for (const name of ['me', ...NEIGHBOURS]) {
      for (const size of [56, 28]) {
        const scaled = await scaleFile(`/models/markers/${name}.png`, size)
        if (scaled) result.files[`${name}|${size}`] = scaled
      }
    }
    if (!result.files['me|56']) result.notes.push('me.png is not on disk yet: run node tools/models/me-marker.mjs')
    for (const lookIndex of ANCHOR_LOOKS) {
      const url = await figure(LOOKS[lookIndex].look, ANCHOR_SIZE)
      result.anchors.push(await measureAnchor(LOOKS[lookIndex].label, url, AVATAR_MAP_FIGURE_ELEVATION))
    }
    const anchor = AVATAR_MAP_FIGURE_ANCHOR
    const worst = (pick: (check: AnchorCheck) => number, exported: number): number =>
      Math.max(...result.anchors.map((check) => Math.abs(pick(check) - exported)))
    result.notes.push(
      `exported anchor { x: ${anchor.x}, y: ${anchor.y} }, footprint { rx: ${AVATAR_MAP_FIGURE_FOOTPRINT.rx}, ry: ${AVATAR_MAP_FIGURE_FOOTPRINT.ry} }; measured on ${result.anchors.length} pictures of ${ANCHOR_SIZE} px:`,
      ...result.anchors.map(
        (check) =>
          `${check.label}: x ${fixed(check.x)}, y ${fixed(check.yFromTip)} (front tip and half-width), y ${fixed(check.yFromWidest)} (lowest of the widest rows), half-width ${fixed(check.halfWidth)}`,
      ),
      `largest difference from the exported anchor: x ${fixed(worst((check) => check.x, anchor.x) * ANCHOR_SIZE, 2)} px, y ${fixed(worst((check) => check.yFromTip, anchor.y) * ANCHOR_SIZE, 2)} px (front tip) and ${fixed(worst((check) => check.yFromWidest, anchor.y) * ANCHOR_SIZE, 2)} px (widest row), of ${ANCHOR_SIZE} px; half-width differs from rx by ${fixed(worst((check) => check.halfWidth, AVATAR_MAP_FIGURE_FOOTPRINT.rx) * ANCHOR_SIZE, 2)} px`,
    )
  }
  return result
}

/** One run per page load, also under StrictMode's double mount. */
let running: Promise<Result> | undefined

const cellStyle = (background: string, ink: string): CSSProperties => ({ background, color: ink, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px' })

function Picture({ url, size, zoom = 1 }: { url: string | undefined; size: number; zoom?: number }) {
  return (
    <div style={{ width: size * zoom, height: size * zoom, flex: 'none' }}>
      {url && (
        <img
          src={url}
          width={size * zoom}
          height={size * zoom}
          alt=""
          style={{ display: 'block', imageRendering: zoom > 1 ? 'pixelated' : undefined }}
        />
      )}
    </div>
  )
}

export default function MapFigureSheetPage() {
  const [query] = useState(() => new URLSearchParams(window.location.search))
  const exportMe = query.get('export') === 'me'
  const page = Math.min(PAGES, Math.max(1, Number(query.get('page')) || 1))
  const [result, setResult] = useState<Result | null>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    running ??= run(page, exportMe).catch((error: unknown): Result => ({ figures: {}, anchors: [], files: {}, notes: [], error: describe(error) }))
    void running.then((value) => {
      if (!cancelled) setResult(value)
    })
    return () => {
      cancelled = true
    }
  }, [page, exportMe])

  // Once the pictures are on the page, tell the capture tool how large the sheet is.
  useEffect(() => {
    if (!result || !sheet.current) return
    const report: SheetReport = {
      ready: true,
      key: 'avatar-map-figure',
      resolvedKey: 'avatar-map-figure',
      known: true,
      page,
      pages: exportMe ? 1 : PAGES,
      width: sheet.current.scrollWidth,
      height: sheet.current.scrollHeight,
      deltaRange: [0, 0],
      cells: LOOKS.map(({ label, look }) => ({ label, triangles: trianglesOf(look), size: [0, 0, 0], minY: 0, opened: 0 })),
      notes: result.notes,
      error: result.error,
    }
    window.__sheet = report
  }, [result, page, exportMe])

  const get = (lookIndex: number, size: number, elevation: number = AVATAR_MAP_FIGURE_ELEVATION): string | undefined =>
    result?.figures[figureKey(lookIndex, size, elevation)]

  let body: ReactNode = null
  let title = ''
  let width = 1180

  if (exportMe) {
    title = 'the stand-in file: renderAvatarMapFigure(default look, 256)'
    width = 600
    body = (
      <div style={cellStyle(LAND.color, LAND.ink)}>
        <Picture url={result?.me} size={256} />
      </div>
    )
  } else if (page === 1) {
    title = `made by renderAvatarMapFigure, shown as plain images at ${SIZES.join(', ')} px · per look: ${BACKGROUNDS.map((background) => background.label).join(', ')}`
    body = (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 232px)', gap: 4, padding: '0 2px' }}>
        {LOOKS.map(({ label }, lookIndex) => (
          <div key={label} style={{ background: '#4a4d55' }}>
            <div style={{ fontWeight: 600, padding: '3px 8px' }}>{label}</div>
            {BACKGROUNDS.map((background) => (
              <div key={background.label} style={{ ...cellStyle(background.color, background.ink), height: 64 }}>
                {SIZES.map((size) => (
                  <Picture key={size} url={get(lookIndex, size)} size={size} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  } else if (page === 2) {
    title = `the 56 and 28 px pictures, ${ZOOM} times larger, without smoothing · per look: land, park, dark veil`
    width = 1440
    body = (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 284px)', gap: 4, padding: '0 2px' }}>
        {LOOKS.map(({ label }, lookIndex) => (
          <div key={label} style={{ background: '#4a4d55' }}>
            <div style={{ fontWeight: 600, padding: '3px 8px' }}>{label}</div>
            {[LAND, PARK, DARK].map((background) => (
              <div key={background.label} style={cellStyle(background.color, background.ink)}>
                <Picture url={get(lookIndex, 56)} size={56} zoom={ZOOM} />
                <Picture url={get(lookIndex, 28)} size={28} zoom={ZOOM} />
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  } else if (page === 3) {
    title = 'camera height compared: degrees above the horizon · per look: 56 and 28 px at real size on land and on dark, then both 3 times larger without smoothing'
    width = 1500
    body = (
      <div style={{ display: 'grid', gridTemplateColumns: `130px repeat(${ELEVATIONS.length}, 1fr)`, gap: 4, padding: '0 2px' }}>
        <div />
        {ELEVATIONS.map((elevation) => (
          <div key={elevation} style={{ fontWeight: 600, padding: '3px 8px', background: '#4a4d55' }}>
            {elevation} degrees{elevation === AVATAR_MAP_FIGURE_ELEVATION ? ' (chosen: the map is tilted 48 degrees, 90 - 48)' : ''}
          </div>
        ))}
        {ELEVATION_LOOKS.map((lookIndex) => [
          <div key={`label-${lookIndex}`} style={{ padding: '6px 8px' }}>
            {LOOKS[lookIndex].label}
          </div>,
          ...ELEVATIONS.map((elevation) => (
            <div key={`${lookIndex}-${elevation}`} style={{ display: 'flex' }}>
              <div style={{ ...cellStyle(LAND.color, LAND.ink), flexDirection: 'column', justifyContent: 'center' }}>
                <Picture url={get(lookIndex, 56, elevation)} size={56} />
                <Picture url={get(lookIndex, 28, elevation)} size={28} />
              </div>
              <div style={{ ...cellStyle(DARK.color, DARK.ink), flexDirection: 'column', justifyContent: 'center' }}>
                <Picture url={get(lookIndex, 56, elevation)} size={56} />
                <Picture url={get(lookIndex, 28, elevation)} size={28} />
              </div>
              <div style={{ ...cellStyle(LAND.color, LAND.ink), flex: 1 }}>
                <Picture url={get(lookIndex, 56, elevation)} size={56} zoom={ZOOM} />
                <Picture url={get(lookIndex, 28, elevation)} size={28} zoom={ZOOM} />
              </div>
            </div>
          )),
        ])}
      </div>
    )
  } else {
    title = 'next to the markers already on the map (56 px; 28 px below), and the anchor drawn over the picture'
    width = 1500
    const row = (background: (typeof BACKGROUNDS)[number], size: number, zoom: number) => (
      <div key={`${background.label}-${size}-${zoom}`} style={{ ...cellStyle(background.color, background.ink), gap: 14 }}>
        <div style={{ width: 120, flex: 'none', fontSize: 11 }}>
          {background.label}
          <br />
          {size} px{zoom > 1 ? `, ${zoom} times larger` : ''}
        </div>
        {NEIGHBOUR_LOOKS.map((lookIndex) => (
          <Picture key={lookIndex} url={get(lookIndex, size)} size={size} zoom={zoom} />
        ))}
        {['me', ...(zoom > 1 && size > 28 ? NEIGHBOURS_ZOOMED : NEIGHBOURS)].map((name) => (
          <Picture key={name} url={result?.files[`${name}|${size}`]} size={size} zoom={zoom} />
        ))}
      </div>
    )
    const anchor = AVATAR_MAP_FIGURE_ANCHOR
    const footprint = AVATAR_MAP_FIGURE_FOOTPRINT
    body = (
      <>
        <div style={{ padding: '2px 12px 6px', opacity: 0.85 }}>
          left to right: {NEIGHBOUR_LOOKS.map((lookIndex) => `me (${LOOKS[lookIndex].label})`).join(', ')}, me.png (the stand-in file,
          scaled by the browser), {NEIGHBOURS.join(', ')}
        </div>
        {[LAND, PARK, DARK].map((background) => row(background, 56, 1))}
        {[LAND, DARK].map((background) => row(background, 28, 1))}
        {[LAND, DARK].map((background) => row(background, 56, ZOOM))}
        {row(LAND, 28, ZOOM)}
        <div style={{ padding: '10px 12px 6px', fontWeight: 600 }}>
          the anchor (cross) and the base on the ground (ellipse) from the exported constants, over {ANCHOR_SIZE} px pictures shown at{' '}
          {ANCHOR_SHOWN} px
        </div>
        <div style={{ display: 'flex', gap: 4, padding: '0 2px' }}>
          {result?.anchors.map((check, index) => (
            <div key={check.label} style={{ background: index % 2 === 0 ? LAND.color : DARK.color, padding: 10 }}>
              <div style={{ position: 'relative', width: ANCHOR_SHOWN, height: ANCHOR_SHOWN }}>
                <img src={check.url} width={ANCHOR_SHOWN} height={ANCHOR_SHOWN} alt="" style={{ display: 'block' }} />
                <svg width={ANCHOR_SHOWN} height={ANCHOR_SHOWN} style={{ position: 'absolute', inset: 0 }}>
                  <ellipse
                    cx={anchor.x * ANCHOR_SHOWN}
                    cy={anchor.y * ANCHOR_SHOWN}
                    rx={footprint.rx * ANCHOR_SHOWN}
                    ry={footprint.ry * ANCHOR_SHOWN}
                    fill="none"
                    stroke="#ff2bd6"
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                  <line x1={anchor.x * ANCHOR_SHOWN - 14} x2={anchor.x * ANCHOR_SHOWN + 14} y1={anchor.y * ANCHOR_SHOWN} y2={anchor.y * ANCHOR_SHOWN} stroke="#ff2bd6" strokeWidth={1.5} />
                  <line x1={anchor.x * ANCHOR_SHOWN} x2={anchor.x * ANCHOR_SHOWN} y1={anchor.y * ANCHOR_SHOWN - 14} y2={anchor.y * ANCHOR_SHOWN + 14} stroke="#ff2bd6" strokeWidth={1.5} />
                  {/* The top of the frame the head must stay under, and the picture's own edge. */}
                  <rect x={0.5} y={0.5} width={ANCHOR_SHOWN - 1} height={ANCHOR_SHOWN - 1} fill="none" stroke="#ff2bd6" strokeWidth={1} opacity={0.35} />
                </svg>
              </div>
              <div style={{ color: index % 2 === 0 ? LAND.ink : DARK.ink, paddingTop: 4 }}>{check.label}</div>
            </div>
          ))}
        </div>
      </>
    )
  }

  return (
    <div ref={sheet} style={{ width, background: '#0c0d11', color: '#edeff3', font: '13px/1.35 system-ui, sans-serif' }}>
      <div style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 16, padding: '0 12px' }}>
        <strong style={{ fontSize: 16, whiteSpace: 'nowrap' }}>avatar-map-figure{exportMe ? '' : ` ${page}/${PAGES}`}</strong>
        <span>{title}</span>
        {result?.error && <span style={{ color: '#f87171' }}>error: {result.error}</span>}
        {!result && <span>drawing…</span>}
      </div>
      {body}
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
