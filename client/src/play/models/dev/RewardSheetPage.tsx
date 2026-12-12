import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Box3, type Group, type Material, type Mesh, type Object3D, PerspectiveCamera, Vector3 } from 'three'
import { AssetModel } from '../AssetModel'
import { countTriangles } from '../geometry'
import { ModelLights } from '../ModelLights'
import { REWARD_ITEM_KINDS } from '../rewardItemKinds'
import { measure } from './measure'
import type { SheetReport } from './sheetReport'

/**
 * Development only: every prize (RewardItem.tsx) as the reward of an open chest, on the preview server.
 *   ?key=reward-items[&page=2]
 * One row per prize: the chest three seconds after it opened, seen as a player sees it (three quarters,
 * front) with the prize in its rest turn, then from the side and from above with the prize a quarter turn
 * further, when its long side points at the lid. The last row has the prize half way up and the rare chest.
 * Besides the pictures the page measures the room around each prize: how far it reaches from the axis it
 * turns around, and how near the chest comes to that axis at the heights the prize passes through.
 * The page steps the frame loop itself and reports through `window.__sheet`, like ModelPreviewPage,
 * so `tools/models/capture.mjs reward-items` writes the pictures and prints the measurements.
 * This file must never be imported by production code.
 */

type ViewName = 'front' | 'quarter' | 'side' | 'top'
type Background = 'gray' | 'dark'

interface CellSpec {
  label: string
  chest: string
  reward: string
  view: ViewName
  background: Background
  /** Seconds the chest and its reward have lived when the picture is taken. */
  age: number
  /** Seconds since `open` turned true, at that moment. */
  openFor: number
}

const BACKGROUNDS: Record<Background, string> = { gray: '#8a8d93', dark: '#1a1b20' }
const VIEWS: Record<ViewName, { yaw: number; pitch: number }> = {
  front: { yaw: 0, pitch: 10 },
  quarter: { yaw: 35, pitch: 22 },
  side: { yaw: 90, pitch: 10 },
  top: { yaw: 0, pitch: 45 },
}
const COLUMNS = 4
const CELL = 400
const HEADER = 44
const CELLS_PER_PAGE = 12
const STEP = 1 / 60
const FOV = 30
/** A prize turns 0.7 rad a second: after this long it is back in its rest turn… */
const FULL_TURN = (Math.PI * 2) / 0.7
/** …and after this long it is a quarter turn past it. */
const QUARTER_PAST = (Math.PI * 2.5) / 0.7
/** The bob of a prize is 0.03 up and down: whatever its phase, it stays within this of where it is now. */
const BOB_TRAVEL = 0.06

function cells(): CellSpec[] {
  const settled = (reward: string, view: ViewName, background: Background, age: number, note: string, chest = 'chest_starter'): CellSpec => ({
    label: `${reward} in ${chest} · open +3 s · ${view}${note}`,
    chest,
    reward,
    view,
    background,
    age,
    openFor: 3,
  })
  const rows = REWARD_ITEM_KINDS.flatMap((kind) => [
    settled(kind, 'quarter', 'gray', FULL_TURN, ''),
    settled(kind, 'front', 'dark', FULL_TURN, ''),
    settled(kind, 'side', 'gray', QUARTER_PAST, ' · a quarter turn on'),
    settled(kind, 'top', 'dark', QUARTER_PAST, ' · a quarter turn on'),
  ])
  return [
    ...rows,
    // The prize on its way up: still small, passing the rim.
    { label: 'voucher · open +0.95 s · rising', chest: 'chest_starter', reward: 'voucher', view: 'quarter', background: 'gray', age: 4, openFor: 0.95 },
    { label: 'tshirt · open +1.05 s · rising, side', chest: 'chest_starter', reward: 'tshirt', view: 'side', background: 'gray', age: 4, openFor: 1.05 },
    settled('tshirt', 'quarter', 'gray', FULL_TURN, '', 'chest_rare'),
    settled('wristband', 'side', 'dark', QUARTER_PAST, ' · a quarter turn on', 'chest_rare'),
  ]
}

interface LiveCell {
  mounted: boolean
  open: boolean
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

interface Room {
  /** How far the prize reaches from the vertical axis it turns around. */
  reach: number
  low: number
  high: number
  /** How near the solid parts of the chest come to that axis, between the heights the prize passes through. */
  nearest: number
}

/**
 * The room around the reward of a chest. The chest is sampled on a grid over every triangle, because the
 * nearest point of a large flat face (the inside of the lid) is not one of its corners. The light beam is
 * not a solid part: the prize floats inside it.
 */
function measureRoom(model: Object3D): Room | null {
  model.updateMatrixWorld(true)
  const rewards: Object3D[] = []
  model.traverse((object) => {
    if (object.userData.reward) rewards.push(object)
  })
  if (rewards.length === 0) return null

  const point = new Vector3()
  const own = new Set<Object3D>()
  let reach = 0
  let low = Infinity
  let high = -Infinity
  rewards[0].traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    own.add(mesh)
    const position = mesh.geometry.attributes.position
    for (let index = 0; index < position.count; index += 1) {
      point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld)
      reach = Math.max(reach, Math.hypot(point.x, point.z))
      low = Math.min(low, point.y)
      high = Math.max(high, point.y)
    }
  })
  if (own.size === 0) return null

  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  const grid = 12
  let nearest = Infinity
  model.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh || !mesh.visible || mesh.userData.shadow || own.has(mesh)) return
    if ((mesh.material as Material).transparent) return
    const position = mesh.geometry.attributes.position
    const index = mesh.geometry.index
    const count = index ? index.count : position.count
    for (let corner = 0; corner + 2 < count; corner += 3) {
      a.fromBufferAttribute(position, index ? index.getX(corner) : corner).applyMatrix4(mesh.matrixWorld)
      b.fromBufferAttribute(position, index ? index.getX(corner + 1) : corner + 1).applyMatrix4(mesh.matrixWorld)
      c.fromBufferAttribute(position, index ? index.getX(corner + 2) : corner + 2).applyMatrix4(mesh.matrixWorld)
      for (let i = 0; i <= grid; i += 1) {
        for (let j = 0; j <= grid - i; j += 1) {
          const u = i / grid
          const v = j / grid
          const y = a.y + (b.y - a.y) * u + (c.y - a.y) * v
          if (y < low - BOB_TRAVEL || y > high + BOB_TRAVEL) continue
          nearest = Math.min(nearest, Math.hypot(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.z + (b.z - a.z) * u + (c.z - a.z) * v))
        }
      }
    }
  })
  return { reach, low, high, nearest }
}

function SheetScene({ specs, live, version }: { specs: CellSpec[]; live: LiveCell[]; version: number }) {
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
    specs.forEach((spec, index) => {
      const group = shared.cellGroups[index]
      if (!group) return
      const column = index % COLUMNS
      const row = Math.floor(index / COLUMNS)

      // One framing per row, so the four views of a prize can be compared.
      scratch.row.makeEmpty()
      for (let other = row * COLUMNS; other < Math.min(specs.length, (row + 1) * COLUMNS); other += 1) {
        const model = shared.modelGroups[other]
        if (model) scratch.row.union(measure(model, scratch.box))
      }
      if (scratch.row.isEmpty()) return
      scratch.row.getCenter(scratch.centre)
      const radius = scratch.row.getSize(scratch.size).length() * 0.56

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
      {specs.map((spec, index) => (
        <group
          key={index}
          visible={false}
          ref={(group) => {
            shared.cellGroups[index] = group
          }}
        >
          <group
            ref={(group) => {
              shared.modelGroups[index] = group
            }}
          >
            {live[index]?.mounted && (
              <AssetModel
                assetKey={spec.chest}
                open={live[index].open}
                onOpened={() => {
                  shared.opened[index] += 1
                }}
              >
                <group userData={{ reward: true }}>
                  <AssetModel assetKey={spec.reward} shadow={false} />
                </group>
              </AssetModel>
            )}
          </group>
        </group>
      ))}
    </>
  )
}

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
const round = (value: number): number => Math.round(value * 1000) / 1000

export default function RewardSheetPage() {
  const query = useMemo(() => new URLSearchParams(window.location.search), [])
  const all = useMemo(() => cells(), [])
  const pages = Math.ceil(all.length / CELLS_PER_PAGE)
  const page = Math.min(pages, Math.max(1, Number(query.get('page') ?? '1') || 1))
  const specs = useMemo(() => all.slice((page - 1) * CELLS_PER_PAGE, page * CELLS_PER_PAGE), [all, page])
  const rows = Math.ceil(specs.length / COLUMNS)
  const width = COLUMNS * CELL
  const height = rows * CELL

  const [live, setLive] = useState<{ version: number; cells: LiveCell[] }>({ version: 0, cells: [] })
  const [report, setReport] = useState<SheetReport | null>(null)

  useEffect(() => {
    let cancelled = false
    const base = { ready: true, key: 'reward-items', resolvedKey: 'reward-items', known: true, page, pages, width, height: height + HEADER } as const

    const run = async (): Promise<void> => {
      shared.opened = specs.map(() => 0)
      shared.deltaMin = Infinity
      shared.deltaMax = -Infinity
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
          return { mounted: age >= -1e-6, open: age >= spec.age - spec.openFor - 1e-6 }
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
      const notes: string[] = []
      const seen = new Set<string>()
      specs.forEach((spec, index) => {
        const model = shared.modelGroups[index]
        const pair = `${spec.reward} in ${spec.chest}`
        if (!model || spec.openFor < 2 || seen.has(pair)) return
        seen.add(pair)
        const room = measureRoom(model)
        if (!room) {
          notes.push(`${pair}: the reward is not in the scene`)
          return
        }
        const gap = room.nearest - room.reach
        notes.push(
          `${pair}: reaches ${round(room.reach)} m from its axis, at y ${round(room.low)} to ${round(room.high)} m ` +
            `(the rim of the chest is at 0.22); nearest solid part of the chest in that band (bob included): ` +
            `${Number.isFinite(room.nearest) ? `${round(room.nearest)} m from the axis, gap ${round(gap)} m` : 'none'}` +
            `${Number.isFinite(room.nearest) && gap < 0.02 ? '  <-- TOO CLOSE' : ''}`,
        )
      })
      const result: SheetReport = {
        ...base,
        deltaRange: [shared.deltaMin, shared.deltaMax],
        cells: specs.map((spec, index) => {
          const model = shared.modelGroups[index]
          if (model) measure(model, box3).getSize(size)
          return {
            label: spec.label,
            triangles: model ? countTriangles(model) : 0,
            size: [round(size.x), round(size.y), round(size.z)],
            minY: model ? round(box3.min.y) : 0,
            opened: shared.opened[index],
          }
        }),
        notes,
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
        <strong style={{ fontSize: 16 }}>prizes as the reward of an open chest</strong>
        <span>
          page {page}/{pages}
        </span>
        {report?.error && <span style={{ color: '#f87171' }}>error: {report.error}</span>}
        {!report && <span>stepping the animation…</span>}
      </div>
      <div style={{ position: 'relative', width, height }}>
        <Canvas frameloop="never" dpr={1} gl={{ antialias: true, preserveDrawingBuffer: true }} style={{ width, height, display: 'block' }}>
          <SheetScene specs={specs} live={live.cells} version={live.version} />
        </Canvas>
        {specs.map((spec, index) => (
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
