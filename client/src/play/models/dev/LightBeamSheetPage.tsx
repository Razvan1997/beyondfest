import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type Group, type Mesh, PerspectiveCamera, Vector3 } from 'three'
import { AssetModel } from '../AssetModel'
import { countTriangles } from '../geometry'
import { LightBeam, type LightBeamBlending } from '../LightBeam'
import { ModelLights } from '../ModelLights'
import { COLORS } from '../palette'
import { getAssetInfo } from '../registry'
import type { SheetReport } from './sheetReport'

/**
 * Development only: the light beam (LightBeam.tsx) over the chest, the token stack and a character,
 *   ?key=light-beam[&page=2]
 * Every cell is drawn on a transparent canvas, the way the AR canvas is, and then laid over its background
 * the way the WebXR compositor lays the canvas over the camera: the canvas holds premultiplied colours and
 * the result is `canvas + (1 - canvas alpha) × background` (WebXR: "the XR Compositor will assume the opaque
 * framebuffer contains colors with premultiplied alpha", composited source-over). Backgrounds: a camera-like
 * picture made here (gradient, noise, a bright window, booths, people), plain dark, plain light, and the
 * alpha the canvas wrote, as grey. Cameras are a phone held at 1.5 m (55° vertical field, portrait cells).
 * The page steps the frame loop itself (60 steps per simulated second) and reports through `window.__sheet`,
 * so `tools/models/capture.mjs light-beam` writes the pictures. Never imported by production code.
 */

type ObjectKey = 'chest_starter' | 'coin_bundle' | 'npc_dj'
type Background = 'camera' | 'dark' | 'light' | 'alpha'
type ViewName = 'near' | 'mid' | 'far' | 'inside' | 'top-only' | 'near-high'

interface CellSpec {
  label: string
  object: ObjectKey
  view: ViewName
  background: Background
  blending: LightBeamBlending
  age: number
  reducedMotion?: boolean
  radius?: number
  /** No beam: the reference picture of the object alone. */
  noBeam?: boolean
  /** Chest: seconds after mounting when `open` turns true; 0 mounts it open. */
  openAt?: number
}

const BEAM_COLOR: Record<ObjectKey, string> = {
  chest_starter: COLORS.lime,
  coin_bundle: COLORS.gold,
  npc_dj: COLORS.violet,
}
/** The radius each kind is shown with: the character needs a wider column to stand in. */
const BEAM_RADIUS: Record<ObjectKey, number> = { chest_starter: 0.35, coin_bundle: 0.35, npc_dj: 0.6 }

const VIEWS: Record<ViewName, { position: [number, number, number]; target: [number, number, number]; text: string }> = {
  near: { position: [0, 1.5, 2], target: [0, 0.7, 0], text: '2 m, front' },
  mid: { position: [0, 1.5, 10], target: [0, 3, 0], text: '10 m' },
  far: { position: [0, 1.5, 25], target: [0, 3.2, 0], text: '25 m' },
  inside: { position: [0.12, 1.45, 0.14], target: [0.02, 5, -1], text: 'inside, looking up' },
  // The foot of the beam out of the picture, its upper part in it: the beam must not be culled.
  'top-only': { position: [0, 1.5, 3], target: [0, 5.2, 0], text: '3 m, looking up: foot out of view' },
  'near-high': { position: [0.9, 1.6, 1.6], target: [0, 0.3, 0], text: '1.8 m, from above' },
}

const COLUMNS = 4
const CELL_W = 360
const CELL_H = 540
const HEADER = 44
const CELLS_PER_PAGE = 12
const STEP = 1 / 60
const FOV = 55
const MOMENTS = [1.0, 1.6, 2.2]

function sheet(): CellSpec[] {
  const objects: ObjectKey[] = ['chest_starter', 'coin_bundle', 'npc_dj']
  const views: ViewName[] = ['near', 'mid', 'far', 'inside']
  const viewPage = (blending: LightBeamBlending): CellSpec[] =>
    objects.flatMap((object) =>
      views.map((view) => ({
        label: `${object} · ${VIEWS[view].text} · ${blending} · camera${view === 'mid' || view === 'far' ? ' · posts = 1.75 m person' : ''}`,
        object,
        view,
        background: 'camera' as const,
        blending,
        age: 1,
      })),
    )
  const backgrounds: Background[] = ['dark', 'light', 'camera', 'alpha']
  const backgroundRow = (blending: LightBeamBlending, view: ViewName, object: ObjectKey = 'chest_starter'): CellSpec[] =>
    backgrounds.map((background) => ({
      label: `${object} · ${VIEWS[view].text} · ${blending} · ${background}`,
      object,
      view,
      background,
      blending,
      age: 1,
    }))
  const moment = (age: number, reducedMotion: boolean, blending: LightBeamBlending = 'normal'): CellSpec => ({
    label: `${reducedMotion ? 'reducedMotion' : 'moving'} · ${age.toFixed(1)} s · ${blending}`,
    object: 'chest_starter',
    view: 'near',
    background: 'camera',
    blending,
    age,
    reducedMotion,
  })
  return [
    // Pages 1 and 2: the four views, over the camera picture.
    ...viewPage('normal'),
    ...viewPage('additive'),
    // Page 3: the chest up close and from 25 m on every background, both blendings.
    ...backgroundRow('normal', 'near'),
    ...backgroundRow('additive', 'near'),
    ...backgroundRow('normal', 'far'),
    // Page 4: from 25 m with additive, the character on every background, the motion.
    ...backgroundRow('additive', 'far'),
    ...backgroundRow('normal', 'mid', 'npc_dj'),
    ...MOMENTS.map((age) => moment(age, false)),
    moment(MOMENTS[0], true),
    // Page 5: the rest of the motion and the checks.
    moment(MOMENTS[1], true),
    moment(MOMENTS[2], true),
    { label: 'chest alone (no beam) · reference', object: 'chest_starter', view: 'near', background: 'camera', blending: 'normal', age: 1, noBeam: true },
    { label: 'chest open (rest) · inner cone + beam', object: 'chest_starter', view: 'near-high', background: 'camera', blending: 'normal', age: 1, openAt: 0 },
    { label: 'chest open +0.8 s (cone peak) · beam', object: 'chest_starter', view: 'near-high', background: 'dark', blending: 'normal', age: 1.3, openAt: 0.5 },
    { label: 'chest open +0.8 s (cone peak) · additive', object: 'chest_starter', view: 'near-high', background: 'dark', blending: 'additive', age: 1.3, openAt: 0.5 },
    { label: 'chest open (rest) · no beam · reference', object: 'chest_starter', view: 'near-high', background: 'dark', blending: 'normal', age: 1.3, openAt: 0, noBeam: true },
    { label: 'npc_dj · radius 0.35 (default) · 2 m', object: 'npc_dj', view: 'near', background: 'camera', blending: 'normal', age: 1, radius: 0.35 },
    { label: 'npc_dj · radius 0.6 · 2 m', object: 'npc_dj', view: 'near', background: 'camera', blending: 'normal', age: 1 },
    { label: 'chest · foot out of view (culling)', object: 'chest_starter', view: 'top-only', background: 'camera', blending: 'normal', age: 1 },
    { label: 'chest · 1.8 m from above · normal', object: 'chest_starter', view: 'near-high', background: 'camera', blending: 'normal', age: 1 },
    { label: 'chest · 1.8 m from above · additive', object: 'chest_starter', view: 'near-high', background: 'camera', blending: 'additive', age: 1 },
  ]
}

/** A deterministic "camera picture" of an evening festival hall: no file, no randomness between runs. */
function cameraPicture(width: number, height: number): Uint8ClampedArray {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  const sky = context.createLinearGradient(0, 0, 0, height * 0.46)
  sky.addColorStop(0, '#30343f')
  sky.addColorStop(1, '#575c66')
  context.fillStyle = sky
  context.fillRect(0, 0, width, height * 0.46)
  // A bright window across the middle, so the beam crosses light and dark parts of the picture.
  context.fillStyle = '#dfe5ec'
  context.fillRect(width * 0.38, height * 0.08, width * 0.36, height * 0.2)
  context.fillStyle = '#b9c3cf'
  context.fillRect(width * 0.55, height * 0.08, width * 0.012, height * 0.2)
  // Lamps.
  for (const [x, y, r] of [
    [0.14, 0.06, 0.07],
    [0.88, 0.12, 0.06],
    [0.3, 0.35, 0.04],
  ]) {
    const lamp = context.createRadialGradient(width * x, height * y, 0, width * x, height * y, width * r)
    lamp.addColorStop(0, 'rgba(255, 244, 214, 1)')
    lamp.addColorStop(1, 'rgba(255, 244, 214, 0)')
    context.fillStyle = lamp
    context.fillRect(0, 0, width, height)
  }
  // The back wall with booths.
  context.fillStyle = '#5f5a52'
  context.fillRect(0, height * 0.46, width, height * 0.14)
  for (const [x, w, color] of [
    [0.02, 0.22, '#7a4b3a'],
    [0.62, 0.2, '#2f5d6a'],
    [0.84, 0.16, '#a89b7a'],
  ] as const) {
    context.fillStyle = color
    context.fillRect(width * x, height * 0.42, width * w, height * 0.16)
  }
  // The floor.
  const floor = context.createLinearGradient(0, height * 0.6, 0, height)
  floor.addColorStop(0, '#6f6860')
  floor.addColorStop(1, '#3b3732')
  context.fillStyle = floor
  context.fillRect(0, height * 0.6, width, height * 0.4)
  // People: dark figures standing on the floor line.
  context.fillStyle = '#1d1e22'
  for (const [x, h] of [
    [0.08, 0.2],
    [0.27, 0.17],
    [0.69, 0.22],
    [0.93, 0.18],
  ]) {
    context.fillRect(width * (x - 0.03), height * (0.62 - h), width * 0.06, height * h)
    context.beginPath()
    context.arc(width * x, height * (0.62 - h - 0.025), width * 0.03, 0, Math.PI * 2)
    context.fill()
  }
  const data = context.getImageData(0, 0, width, height).data
  // Sensor noise, from a fixed seed.
  let seed = 12345
  for (let index = 0; index < data.length; index += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    const noise = ((seed >> 16) % 21) - 10
    data[index] += noise
    data[index + 1] += noise
    data[index + 2] += noise
  }
  return data
}

function plainPicture(width: number, height: number, value: [number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < data.length; index += 4) {
    data[index] = value[0]
    data[index + 1] = value[1]
    data[index + 2] = value[2]
    data[index + 3] = 255
  }
  return data
}

interface Shared {
  cellGroups: (Group | null)[]
  modelGroups: (Group | null)[]
  beamGroups: (Group | null)[]
  committed: number
  draw: boolean
  pixels: Uint8Array | null
  deltaMin: number
  deltaMax: number
}

const shared: Shared = {
  cellGroups: [],
  modelGroups: [],
  beamGroups: [],
  committed: -1,
  draw: false,
  pixels: null,
  deltaMin: Infinity,
  deltaMax: -Infinity,
}

interface LiveCell {
  mounted: boolean
  open: boolean
}

function SheetScene({ specs, live, version, rows }: { specs: CellSpec[]; live: LiveCell[]; version: number; rows: number }) {
  const camera = useMemo(() => new PerspectiveCamera(FOV, CELL_W / CELL_H, 0.05, 40), [])
  const target = useMemo(() => new Vector3(), [])

  useLayoutEffect(() => {
    shared.committed = version
  })

  useFrame((state, delta) => {
    shared.deltaMin = Math.min(shared.deltaMin, delta)
    shared.deltaMax = Math.max(shared.deltaMax, delta)
    if (!shared.draw) return
    const { gl, scene } = state
    const height = rows * CELL_H
    gl.setScissorTest(true)
    specs.forEach((spec, index) => {
      const group = shared.cellGroups[index]
      if (!group) return
      const view = VIEWS[spec.view]
      camera.position.set(...view.position)
      camera.lookAt(target.set(...view.target))
      camera.updateMatrixWorld()
      const x = (index % COLUMNS) * CELL_W
      const y = height - (Math.floor(index / COLUMNS) + 1) * CELL_H
      gl.setViewport(x, y, CELL_W, CELL_H)
      gl.setScissor(x, y, CELL_W, CELL_H)
      // Transparent, like the AR canvas: the background is laid under it afterwards.
      gl.setClearColor(0x000000, 0)
      group.visible = true
      gl.render(scene, camera)
      group.visible = false
    })
    gl.setScissorTest(false)
    const context = gl.getContext()
    const pixels = new Uint8Array(COLUMNS * CELL_W * height * 4)
    context.readPixels(0, 0, COLUMNS * CELL_W, height, context.RGBA, context.UNSIGNED_BYTE, pixels)
    shared.pixels = pixels
  }, 1)

  return (
    <>
      <ModelLights />
      {specs.map((spec, index) => {
        const info = getAssetInfo(spec.object)
        return (
          <group
            key={index}
            visible={false}
            ref={(group) => {
              shared.cellGroups[index] = group
            }}
          >
            {(spec.view === 'mid' || spec.view === 'far') && <People />}
            <group
              ref={(group) => {
                shared.modelGroups[index] = group
              }}
            >
              {live[index]?.mounted && <AssetModel assetKey={spec.object} open={live[index].open} />}
            </group>
            <group
              ref={(group) => {
                shared.beamGroups[index] = group
              }}
            >
              {live[index]?.mounted && !spec.noBeam && (
                <LightBeam
                  color={BEAM_COLOR[spec.object]}
                  radius={spec.radius ?? BEAM_RADIUS[spec.object]}
                  objectHeight={spec.object === 'npc_dj' ? info.size.height : undefined}
                  reducedMotion={spec.reducedMotion}
                  blending={spec.blending}
                />
              )}
            </group>
          </group>
        )
      })}
    </>
  )
}

/** Scale: two light posts the size of a person (1.75 m), 2.5 m either side of the object. The picture behind is not to scale. */
function People() {
  return (
    <>
      {[-2.5, 2.5].map((x) => (
        <mesh key={x} position={[x, 0.875, 0]}>
          <boxGeometry args={[0.45, 1.75, 0.3]} />
          <meshBasicMaterial color="#c9ccd2" toneMapped={false} />
        </mesh>
      ))}
    </>
  )
}

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

/** One cell of the canvas (bottom-up rows, premultiplied) laid over a background, as the WebXR compositor does. */
function composite(
  pixels: Uint8Array,
  canvasWidth: number,
  canvasHeight: number,
  index: number,
  background: Background,
  camera: Uint8ClampedArray,
  out: ImageData,
): void {
  const left = (index % COLUMNS) * CELL_W
  const top = Math.floor(index / COLUMNS) * CELL_H
  const under =
    background === 'camera'
      ? camera
      : background === 'light'
        ? plainPicture(CELL_W, CELL_H, [233, 236, 239])
        : plainPicture(CELL_W, CELL_H, [21, 22, 27])
  for (let row = 0; row < CELL_H; row += 1) {
    const sourceRow = canvasHeight - 1 - (top + row)
    for (let column = 0; column < CELL_W; column += 1) {
      const source = (sourceRow * canvasWidth + left + column) * 4
      const target = ((top + row) * canvasWidth + left + column) * 4
      const back = (row * CELL_W + column) * 4
      const alpha = pixels[source + 3] / 255
      for (let channel = 0; channel < 3; channel += 1) {
        out.data[target + channel] =
          background === 'alpha' ? pixels[source + 3] : pixels[source + channel] + (1 - alpha) * under[back + channel]
      }
      out.data[target + 3] = 255
    }
  }
}

/** Largest difference of one channel between two cells of the composited picture, where, and how many pixels differ by more than 2. */
function cellDifference(out: ImageData, a: number, b: number): string {
  let largest = 0
  let at = ''
  let count = 0
  const width = out.width
  for (let row = 0; row < CELL_H; row += 1) {
    for (let column = 0; column < CELL_W; column += 1) {
      const pa = ((Math.floor(a / COLUMNS) * CELL_H + row) * width + (a % COLUMNS) * CELL_W + column) * 4
      const pb = ((Math.floor(b / COLUMNS) * CELL_H + row) * width + (b % COLUMNS) * CELL_W + column) * 4
      let pixel = 0
      for (let channel = 0; channel < 3; channel += 1) pixel = Math.max(pixel, Math.abs(out.data[pa + channel] - out.data[pb + channel]))
      if (pixel > 2) count += 1
      if (pixel > largest) {
        largest = pixel
        at = `x ${column} y ${row}`
      }
    }
  }
  return `${largest}${largest > 0 ? ` (at ${at}; ${count} pixels differ by more than 2)` : ''}`
}

export default function LightBeamSheetPage() {
  const query = useMemo(() => new URLSearchParams(window.location.search), [])
  const all = useMemo(() => sheet(), [])
  const pages = Math.ceil(all.length / CELLS_PER_PAGE)
  const page = Math.min(pages, Math.max(1, Number(query.get('page') ?? '1') || 1))
  const specs = useMemo(() => all.slice((page - 1) * CELLS_PER_PAGE, page * CELLS_PER_PAGE), [all, page])
  const rows = Math.ceil(specs.length / COLUMNS)
  const width = COLUMNS * CELL_W
  const height = rows * CELL_H
  const picture = useRef<HTMLCanvasElement>(null)

  const [live, setLive] = useState<{ version: number; cells: LiveCell[] }>({ version: 0, cells: [] })
  const [report, setReport] = useState<SheetReport | null>(null)

  useEffect(() => {
    let cancelled = false
    const base = { ready: true, key: 'light-beam', resolvedKey: 'light-beam', known: true, page, pages, width, height: height + HEADER } as const

    const run = async (): Promise<void> => {
      shared.deltaMin = Infinity
      shared.deltaMax = -Infinity
      shared.pixels = null
      const end = Math.max(...specs.map((spec) => spec.age))
      const steps = Math.ceil(end / STEP - 1e-6)
      let version = 0
      let signature = ''

      const committed = async (wanted: number, current: LiveCell[]): Promise<void> => {
        const deadline = performance.now() + 20000
        const present = (): boolean =>
          current.every((liveCell, index) => {
            if (!liveCell.mounted) return true
            let meshes = 0
            shared.modelGroups[index]?.traverse((object) => {
              if ((object as Mesh).isMesh && !object.userData.shadow) meshes += 1
            })
            return meshes > 0
          })
        while (shared.committed !== wanted || !present()) {
          if (cancelled) return
          if (performance.now() > deadline) throw new Error('the scene did not take the new props in 20 s')
          await sleep(4)
        }
        await sleep(0)
      }

      for (let step = 0; step <= steps; step += 1) {
        const time = Math.min(step * STEP, end)
        const next: LiveCell[] = specs.map((spec) => {
          const age = time - (end - spec.age)
          const mounted = age >= -1e-6
          const open = spec.openAt !== undefined && mounted && age >= spec.openAt - 1e-6
          return { mounted, open }
        })
        const nextSignature = JSON.stringify(next)
        if (nextSignature !== signature) {
          signature = nextSignature
          version += 1
          setLive({ version, cells: next })
          await committed(version, next)
          if (cancelled) return
        }
        if (step > 0) advance(time)
      }

      shared.draw = true
      advance(end)
      shared.draw = false

      const pixels = shared.pixels
      const context = picture.current?.getContext('2d')
      if (!pixels || !context) throw new Error('no pixels were read')
      const out = context.createImageData(width, height)
      const camera = cameraPicture(CELL_W, CELL_H)
      specs.forEach((spec, index) => composite(pixels, width, height, index, spec.background, camera, out))
      context.putImageData(out, 0, 0)

      const notes: string[] = []
      // Same camera, same background: the reduced-motion cells must be identical, the moving ones must not.
      const find = (wanted: (spec: CellSpec) => boolean): number[] =>
        specs.flatMap((spec, index) => (wanted(spec) && spec.view === 'near' && spec.object === 'chest_starter' ? [index] : []))
      const reduced = find((spec) => spec.reducedMotion === true)
      const moving = find((spec) => spec.label.startsWith('moving'))
      for (let index = 1; index < reduced.length; index += 1) {
        notes.push(`reducedMotion: largest channel difference between "${specs[reduced[0]].label}" and "${specs[reduced[index]].label}" = ${cellDifference(out, reduced[0], reduced[index])}`)
      }
      for (let index = 1; index < moving.length; index += 1) {
        notes.push(`moving: largest channel difference between "${specs[moving[0]].label}" and "${specs[moving[index]].label}" = ${cellDifference(out, moving[0], moving[index])}`)
      }
      const round = (value: number): number => Math.round(value * 1000) / 1000
      const result: SheetReport = {
        ...base,
        deltaRange: [shared.deltaMin, shared.deltaMax],
        cells: specs.map((spec, index) => {
          const beam = shared.beamGroups[index]
          const model = shared.modelGroups[index]
          const view = VIEWS[spec.view]
          return {
            label: spec.label,
            // The beam alone; the model's own triangles are in the note below.
            triangles: beam ? countTriangles(beam) : 0,
            size: [round(Math.hypot(view.position[0], view.position[2])), view.position[1], 0],
            minY: model ? countTriangles(model) : 0,
            opened: 0,
          }
        }),
        notes: [...notes, 'cells: "tris" is the beam alone; in the printed list, size[0] is the camera distance on the floor, minY the model triangles'],
      }
      window.__sheet = result
      setReport(result)
    }

    run().catch((error: unknown) => {
      const failed: SheetReport = { ...base, deltaRange: [0, 0], cells: [], error: error instanceof Error ? error.message : String(error) }
      window.__sheet = failed
      setReport(failed)
    })

    return () => {
      cancelled = true
    }
  }, [specs, page, pages, width, height])

  return (
    <div style={{ width, background: '#0c0d11', color: '#edeff3', font: '13px/1.3 system-ui, sans-serif' }}>
      <div style={{ height: HEADER, display: 'flex', alignItems: 'center', gap: 16, padding: '0 12px' }}>
        <strong style={{ fontSize: 16 }}>light beam · composited as WebXR does (premultiplied, source-over)</strong>
        <span>
          page {page}/{pages}
        </span>
        {report?.error && <span style={{ color: '#f87171' }}>error: {report.error}</span>}
        {!report && <span>stepping the animation…</span>}
      </div>
      <div style={{ position: 'relative', width, height }}>
        <Canvas
          frameloop="never"
          dpr={1}
          gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }}
          style={{ position: 'absolute', inset: 0, width, height, opacity: 0 }}
        >
          <SheetScene specs={specs} live={live.cells} version={live.version} rows={rows} />
        </Canvas>
        <canvas ref={picture} width={width} height={height} style={{ position: 'absolute', inset: 0, display: 'block' }} />
        {specs.map((spec, index) => (
          <div
            key={index}
            style={{
              position: 'absolute',
              left: (index % COLUMNS) * CELL_W + 6,
              top: Math.floor(index / COLUMNS) * CELL_H + 4,
              width: CELL_W - 12,
              color: spec.background === 'light' ? '#0c0d11' : '#edeff3',
              textShadow: spec.background === 'light' ? 'none' : '0 1px 2px #000',
              fontWeight: 600,
            }}
          >
            {spec.label}
            {report?.cells[index] && <span style={{ fontWeight: 400, opacity: 0.8 }}> · beam {report.cells[index].triangles} tris</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
