import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Box3, type BufferGeometry, type Group, type Mesh, PerspectiveCamera, Vector3 } from 'three'
import { box, countTriangles, mergeParts } from '../geometry'
import { ModelLights } from '../ModelLights'
import { AssetModel } from '../AssetModel'
import { ASSET_KEYS, type AssetModelProps, getAssetInfo } from '../registry'
import type { AssetSize } from '../sizes'
import { measure } from './measure'
import type { SheetReport } from './sheetReport'

/**
 * Development only: the contact sheet of one model, `/play/dev/models?key=<asset key>[&page=2]`.
 * Four angles with 1 m rulers on mid grey, the same four close up on a dark background, then the
 * animation at fixed moments. The page steps the frame loop itself (60 steps per simulated second),
 * so a capture is identical every time; `tools/models/capture.mjs` waits for `window.__sheet`.
 * This file must never be imported by production code.
 */

type ViewName = 'front' | 'quarter' | 'side' | 'top' | 'back'
type Framing = 'wide' | 'tight'
type Background = 'gray' | 'dark'
type ModelProps = Partial<Omit<AssetModelProps, 'assetKey' | 'children' | 'onOpened'>>

interface CellSpec {
  label: string
  view: ViewName
  background: Background
  framing: Framing
  /** Seconds since the model was mounted, at the moment of the capture. */
  age: number
  /** The props the "server" gives the model, as a function of its age. */
  props?: (age: number) => ModelProps
  /** Asset key of a reward placed inside a chest. */
  reward?: string
}

const BACKGROUNDS: Record<Background, string> = { gray: '#8a8d93', dark: '#1a1b20' }
const VIEWS: Record<ViewName, { yaw: number; pitch: number }> = {
  front: { yaw: 0, pitch: 10 },
  quarter: { yaw: 35, pitch: 22 },
  side: { yaw: 90, pitch: 10 },
  top: { yaw: 0, pitch: 45 },
  back: { yaw: 150, pitch: 22 },
}
interface Layout {
  columns: number
  cell: number
}
const HEADER = 44
const CELLS_PER_PAGE = 12
const STEP = 1 / 60
const FOV = 30

const cell = (
  label: string,
  view: ViewName,
  background: Background,
  framing: Framing,
  age: number,
  extra: Pick<CellSpec, 'props' | 'reward'> = {},
): CellSpec => ({ label, view, background, framing, age, ...extra })

function angleRows(age: number, props?: CellSpec['props']): CellSpec[] {
  const views: ViewName[] = ['front', 'quarter', 'side', 'top']
  return [
    ...views.map((view) => cell(`${view} · 1 m rulers, 0.1 m marks`, view, 'gray', 'wide', age, { props })),
    ...views.map((view) => cell(`${view} · dark`, view, 'dark', 'tight', age, { props })),
  ]
}

function sheetFor(assetKey: string): CellSpec[] {
  const kind = getAssetInfo(assetKey).kind

  if (kind === 'chest') {
    const openAt = 0.5
    const opening = (after: number): Pick<CellSpec, 'age' | 'props'> => ({
      age: openAt + after,
      props: (age) => ({ open: age >= openAt }),
    })
    const moment = (label: string, view: ViewName, background: Background, after: number, reward?: string): CellSpec => ({
      label,
      view,
      background,
      framing: 'tight',
      ...opening(after),
      reward,
    })
    return [
      ...angleRows(1),
      moment('open +0.22 s · lid on its way', 'quarter', 'gray', 0.22),
      moment('open +0.22 s · side (hinge)', 'side', 'gray', 0.22),
      moment('open +0.80 s · light at its peak', 'quarter', 'gray', 0.8),
      moment('open +3 s · final', 'quarter', 'gray', 3),
      // Page 2: the extra checks.
      moment('open +0.08 s · flinch', 'quarter', 'gray', 0.08),
      moment('open +3 s · top', 'top', 'dark', 3),
      moment('open +3 s · side', 'side', 'dark', 3),
      moment('open +3 s · with reward', 'quarter', 'gray', 3, 'coin_bundle'),
      cell('mounted open · no animation, no event', 'quarter', 'dark', 'tight', 0.5, { props: () => ({ open: true }) }),
      cell('closed · back (hinge)', 'back', 'gray', 'tight', 1),
      cell('closed · idle twitch at 2.85 s', 'front', 'gray', 'tight', 2.85),
      moment('open +3 s · front', 'front', 'dark', 3),
    ]
  }

  if (kind === 'npc') {
    const states = ['idle', 'talk', 'wave', 'cheer'] as const
    return [
      ...angleRows(0.5),
      ...states.map((state) => cell(`${state} · 1.2 s`, 'quarter', 'gray', 'tight', 1.2, { props: () => ({ state }) })),
      ...states.map((state) => cell(`${state} · 1.7 s`, 'front', 'dark', 'tight', 1.7, { props: () => ({ state }) })),
      cell('idle -> wave, 0.12 s into the fade', 'quarter', 'gray', 'tight', 1.12, {
        props: (age) => ({ state: age >= 1 ? 'wave' : 'idle' }),
      }),
      cell('lookAt [2, 1.5, 2] after 2 s', 'top', 'gray', 'tight', 2, { props: () => ({ lookAt: [2, 1.5, 2] }) }),
      cell('back', 'back', 'gray', 'tight', 0.5),
      cell('no shadow', 'quarter', 'dark', 'tight', 0.5, { props: () => ({ shadow: false }) }),
    ]
  }

  if (kind === 'landmark') {
    const still = (): ModelProps => ({ animate: false })
    const moving = (label: string, view: ViewName, background: Background, age: number): CellSpec =>
      cell(label, view, background, 'tight', age, { props: () => ({ animate: true }) })
    return [
      ...angleRows(1, still),
      moving('animate · 0.7 s', 'quarter', 'gray', 0.7),
      moving('animate · 1.4 s', 'quarter', 'gray', 1.4),
      moving('animate · 2.1 s', 'front', 'dark', 2.1),
      cell('animate=false · 2.1 s (rest pose)', 'front', 'dark', 'tight', 2.1, { props: still }),
      // Page 2: the other sides and the motion switched off half way.
      cell('rest · back', 'back', 'gray', 'tight', 1, { props: still }),
      cell('rest · side', 'side', 'gray', 'tight', 1, { props: still }),
      cell('animate, then false at 1.4 s · picture at 2.1 s', 'quarter', 'dark', 'tight', 2.1, {
        props: (age) => ({ animate: age < 1.4 }),
      }),
      cell('rest · no shadow', 'quarter', 'dark', 'tight', 1, { props: () => ({ animate: false, shadow: false }) }),
    ]
  }

  if (assetKey === 'coin_bundle' || assetKey === 'token') {
    const still = (): ModelProps => ({ animate: false })
    return [
      ...angleRows(0),
      cell('0.5 s · top of the bob', 'quarter', 'gray', 'tight', 0.5),
      cell('1.0 s', 'quarter', 'gray', 'tight', 1),
      cell('1.5 s · bottom of the bob', 'quarter', 'gray', 'tight', 1.5),
      cell('back · 3 s', 'back', 'dark', 'tight', 3),
      // Page 2: the motion switched off.
      cell('animate=false · 1.5 s (rest pose)', 'front', 'gray', 'tight', 1.5, { props: still }),
      cell('animate=false · 1.5 s', 'quarter', 'dark', 'tight', 1.5, { props: still }),
      cell('animate, then false at 1 s · picture at 1.5 s', 'quarter', 'gray', 'tight', 1.5, {
        props: (age) => ({ animate: age < 1 }),
      }),
      cell('rest · no shadow', 'top', 'dark', 'tight', 1.5, { props: () => ({ animate: false, shadow: false }) }),
    ]
  }

  // Floating pieces: collectibles and the fallback object.
  return [
    ...angleRows(0),
    cell('0.5 s · top of the bob', 'quarter', 'gray', 'tight', 0.5),
    cell('1.0 s', 'quarter', 'gray', 'tight', 1),
    cell('1.5 s · bottom of the bob', 'quarter', 'gray', 'tight', 1.5),
    cell('back · 3 s', 'back', 'dark', 'tight', 3),
  ]
}

let rulerParts: { light: BufferGeometry; accent: BufferGeometry } | undefined

function getRulerParts(): { light: BufferGeometry; accent: BufferGeometry } {
  if (!rulerParts) {
    const light: BufferGeometry[] = []
    const accent: BufferGeometry[] = []
    for (let index = 0; index < 10; index += 1) {
      const at = -0.45 + index * 0.1
      const target = index % 2 === 0 ? light : accent
      target.push(box(0.1, 0.012, 0.012).translate(at, 0.006, 0))
    }
    rulerParts = { light: mergeParts(light), accent: mergeParts(accent) }
  }
  return rulerParts
}

/** Three 1 m rods with 0.1 m marks: along X in front, along Z on the right, upright at the back left. */
function Rulers({ size }: { size: AssetSize }) {
  const parts = getRulerParts()
  const rod = (key: string, position: [number, number, number], rotation: [number, number, number]) => (
    <group key={key} position={position} rotation={rotation}>
      <mesh geometry={parts.light}>
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
      <mesh geometry={parts.accent}>
        <meshBasicMaterial color="#ff5d5d" toneMapped={false} />
      </mesh>
    </group>
  )
  const x = size.width / 2 + 0.1
  const z = size.depth / 2 + 0.1
  return (
    <group dispose={null}>
      {rod('x', [0, 0, z], [0, 0, 0])}
      {rod('z', [x, 0, 0], [0, Math.PI / 2, 0])}
      {rod('y', [-x, 0.5, -z], [0, 0, Math.PI / 2])}
    </group>
  )
}

interface LiveCell {
  mounted: boolean
  props: ModelProps
}

interface Shared {
  cellGroups: (Group | null)[]
  modelGroups: (Group | null)[]
  opened: number[]
  committed: number
  draw: boolean
  deltaMin: number
  deltaMax: number
}

/** What the stepping loop and the scene tell each other. One sheet is on the page at a time. */
const shared: Shared = {
  cellGroups: [],
  modelGroups: [],
  opened: [],
  committed: -1,
  draw: false,
  deltaMin: Infinity,
  deltaMax: -Infinity,
}

function SheetScene({
  assetKey,
  cells,
  live,
  version,
  layout,
}: {
  layout: Layout
  assetKey: string
  cells: CellSpec[]
  live: LiveCell[]
  version: number
}) {
  const info = getAssetInfo(assetKey)
  const { columns: COLUMNS, cell: CELL } = layout
  const camera = useMemo(() => new PerspectiveCamera(FOV, 1, 0.05, 60), [])
  const scratch = useMemo(() => ({ box: new Box3(), row: new Box3(), centre: new Vector3(), size: new Vector3() }), [])

  // Tells the stepping loop that this version of the props is really in the scene.
  useLayoutEffect(() => {
    shared.committed = version
  })

  useFrame((state, delta) => {
    shared.deltaMin = Math.min(shared.deltaMin, delta)
    shared.deltaMax = Math.max(shared.deltaMax, delta)
    if (!shared.draw) return
    const { gl, scene, size } = state
    gl.setScissorTest(true)
    cells.forEach((spec, index) => {
      const group = shared.cellGroups[index]
      if (!group) return
      const column = index % COLUMNS
      const row = Math.floor(index / COLUMNS)

      // Close-ups share one framing per row, so the moments of an animation can be compared.
      scratch.row.makeEmpty()
      if (spec.framing === 'tight') {
        for (let other = row * COLUMNS; other < Math.min(cells.length, (row + 1) * COLUMNS); other += 1) {
          const model = shared.modelGroups[other]
          if (model && cells[other].framing === 'tight') scratch.row.union(measure(model, scratch.box))
        }
      }
      let radius = Math.max(0.82, Math.hypot(info.size.width, info.size.height, info.size.depth) * 0.6)
      scratch.centre.set(0, Math.max(0.42, info.size.height / 2), 0)
      if (!scratch.row.isEmpty()) {
        scratch.row.getCenter(scratch.centre)
        radius = scratch.row.getSize(scratch.size).length() * 0.56
      }

      const view = VIEWS[spec.view]
      const yaw = (view.yaw * Math.PI) / 180
      const pitch = (view.pitch * Math.PI) / 180
      const distance = radius / Math.sin((FOV * Math.PI) / 360)
      camera.position.set(
        scratch.centre.x + Math.sin(yaw) * Math.cos(pitch) * distance,
        scratch.centre.y + Math.sin(pitch) * distance,
        scratch.centre.z + Math.cos(yaw) * Math.cos(pitch) * distance,
      )
      camera.lookAt(scratch.centre)
      camera.updateMatrixWorld()

      const x = column * CELL
      const y = size.height - (row + 1) * CELL
      gl.setViewport(x, y, CELL, CELL)
      gl.setScissor(x, y, CELL, CELL)
      gl.setClearColor(BACKGROUNDS[spec.background], 1)
      group.visible = true
      gl.render(scene, camera)
      group.visible = false
    })
    gl.setScissorTest(false)
  }, 1)

  return (
    <>
      <ModelLights />
      {cells.map((spec, index) => (
        <group
          key={index}
          visible={false}
          ref={(group) => {
            shared.cellGroups[index] = group
          }}
        >
          {spec.framing === 'wide' && <Rulers size={info.size} />}
          <group
            ref={(group) => {
              shared.modelGroups[index] = group
            }}
          >
            {live[index]?.mounted && (
              <AssetModel
                assetKey={assetKey}
                {...live[index].props}
                onOpened={() => {
                  shared.opened[index] += 1
                }}
              >
                {spec.reward ? <AssetModel assetKey={spec.reward} shadow={false} /> : null}
              </AssetModel>
            )}
          </group>
        </group>
      ))}
    </>
  )
}

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

export default function ModelPreviewPage() {
  const query = useMemo(() => new URLSearchParams(window.location.search), [])
  const assetKey = query.get('key') ?? 'chest_starter'
  const allCells = useMemo(() => sheetFor(assetKey), [assetKey])
  // &focus=<cell index> shows one cell of the whole sheet, three times larger.
  const focus = query.get('focus')
  const focused = focus !== null && allCells[Number(focus)] ? allCells[Number(focus)] : null
  const layout = useMemo<Layout>(() => (focused ? { columns: 1, cell: 1200 } : { columns: 4, cell: 400 }), [focused])
  const { columns: COLUMNS, cell: CELL } = layout
  const pages = focused ? 1 : Math.ceil(allCells.length / CELLS_PER_PAGE)
  const page = Math.min(pages, Math.max(1, Number(query.get('page') ?? '1') || 1))
  const cells = useMemo(
    () => (focused ? [focused] : allCells.slice((page - 1) * CELLS_PER_PAGE, page * CELLS_PER_PAGE)),
    [allCells, page, focused],
  )
  const rows = Math.ceil(cells.length / COLUMNS)
  const width = COLUMNS * CELL
  const height = rows * CELL

  const [live, setLive] = useState<{ version: number; cells: LiveCell[] }>({ version: 0, cells: [] })
  const [report, setReport] = useState<SheetReport | null>(null)

  useEffect(() => {
    let cancelled = false
    const info = getAssetInfo(assetKey)

    const run = async (): Promise<void> => {
      shared.opened = cells.map(() => 0)
      shared.deltaMin = Infinity
      shared.deltaMax = -Infinity
      const end = Math.max(...cells.map((spec) => spec.age))
      const steps = Math.ceil(end / STEP - 1e-6)
      let version = 0
      let signature = ''

      const committed = async (wanted: number, current: LiveCell[]): Promise<void> => {
        const deadline = performance.now() + 20000
        while (shared.committed !== wanted) {
          if (cancelled) return
          if (performance.now() > deadline) throw new Error('the scene did not take the new props in 20 s')
          await sleep(4)
        }
        // A model that loads a file is in the scene only once the file has arrived.
        const loaded = (): boolean =>
          current.every((liveCell, index) => {
            if (!liveCell.mounted) return true
            let meshes = 0
            shared.modelGroups[index]?.traverse((object) => {
              if ((object as Mesh).isMesh && !object.userData.shadow) meshes += 1
            })
            return meshes > 0
          })
        while (!loaded()) {
          if (cancelled) return
          if (performance.now() > deadline) throw new Error('a model did not load in 20 s')
          await sleep(10)
        }
        await sleep(0)
      }

      for (let step = 0; step <= steps; step += 1) {
        const time = Math.min(step * STEP, end)
        const next: LiveCell[] = cells.map((spec) => {
          const age = time - (end - spec.age)
          return age >= -1e-6 ? { mounted: true, props: spec.props?.(Math.max(0, age)) ?? {} } : { mounted: false, props: {} }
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

      // The models are where they should be: draw every cell once.
      shared.draw = true
      advance(end)
      shared.draw = false

      const box3 = new Box3()
      const size = new Vector3()
      const result: SheetReport = {
        ready: true,
        key: assetKey,
        resolvedKey: info.key,
        known: info.known,
        page,
        pages,
        width,
        height: height + HEADER,
        deltaRange: [shared.deltaMin, shared.deltaMax],
        cells: cells.map((spec, index) => {
          const model = shared.modelGroups[index]
          if (model) measure(model, box3).getSize(size)
          const round = (value: number) => Math.round(value * 1000) / 1000
          return {
            label: spec.label,
            triangles: model ? countTriangles(model) : 0,
            size: [round(size.x), round(size.y), round(size.z)],
            minY: model ? round(box3.min.y) : 0,
            opened: shared.opened[index],
          }
        }),
      }
      window.__sheet = result
      setReport(result)
    }

    run().catch((error: unknown) => {
      const failed: SheetReport = {
        ready: true,
        key: assetKey,
        resolvedKey: info.key,
        known: info.known,
        page,
        pages,
        width,
        height: height + HEADER,
        deltaRange: [0, 0],
        cells: [],
        error: error instanceof Error ? error.message : String(error),
      }
      window.__sheet = failed
      setReport(failed)
    })

    return () => {
      cancelled = true
    }
  }, [assetKey, cells, page, pages, width, height])

  const first = report?.cells[0]

  return (
    <div style={{ width, background: '#0c0d11', color: '#edeff3', font: '13px/1.3 system-ui, sans-serif' }}>
      <div style={{ height: HEADER, display: 'flex', alignItems: 'center', gap: 16, padding: '0 12px' }}>
        <strong style={{ fontSize: 16 }}>
          {assetKey}
          {report && !report.known ? ' → fallback (unknown key)' : ''}
        </strong>
        <span>
          page {page}/{pages}
        </span>
        {report?.error && <span style={{ color: '#f87171' }}>error: {report.error}</span>}
        {first && (
          <span>
            {first.triangles} triangles · {first.size[0]} × {first.size[1]} × {first.size[2]} m (w × h × d, measured) ·
            lowest point y = {first.minY} m
          </span>
        )}
        {!report && <span>stepping the animation…</span>}
        <span style={{ marginLeft: 'auto', opacity: 0.6 }}>
          {ASSET_KEYS.map((key) => (
            <a key={key} href={`?key=${key}`} style={{ color: 'inherit', marginLeft: 10 }}>
              {key}
            </a>
          ))}
        </span>
      </div>
      <div style={{ position: 'relative', width, height }}>
        <Canvas
          frameloop="never"
          dpr={1}
          gl={{ antialias: true, preserveDrawingBuffer: true }}
          style={{ width, height, display: 'block' }}
        >
          <SheetScene
            assetKey={assetKey}
            cells={cells}
            live={live.cells}
            version={live.version}
            layout={layout}
          />
        </Canvas>
        {cells.map((spec, index) => (
          <div
            key={index}
            style={{
              position: 'absolute',
              left: (index % COLUMNS) * CELL + 8,
              top: Math.floor(index / COLUMNS) * CELL + 6,
              color: spec.background === 'dark' ? '#edeff3' : '#0c0d11',
              fontWeight: 600,
            }}
          >
            {spec.label}
            {report?.cells[index] && (
              <span style={{ fontWeight: 400, opacity: 0.75 }}>
                {' '}
                · {report.cells[index].triangles} tris
                {report.cells[index].opened > 0 ? ` · onOpened ×${report.cells[index].opened}` : ''}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
