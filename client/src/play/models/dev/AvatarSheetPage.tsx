import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Box3, type Group, type Mesh, PerspectiveCamera, Vector3 } from 'three'
import { AvatarModel } from '../avatar/AvatarModel'
import {
  ACCESSORY_KEYS,
  AVATAR_CAMERA,
  type AvatarLook,
  avatarTriangles,
  HAIR_KEYS,
  OUTFIT_KEYS,
} from '../avatar/avatarParts'
import { countTriangles } from '../geometry'
import { ModelLights } from '../ModelLights'
import { measure } from './measure'
import type { SheetReport } from './sheetReport'

/**
 * Development only: the contact sheets of the avatar, on the preview server.
 *   ?key=avatar[&page=n]   every hairstyle, outfit, accessory and skin tone, the hard combinations, the idle motion
 *   ?key=avatar-small      the same avatars as real 64 px and 40 px pictures, on a light and on a dark background
 * The page steps the frame loop itself and reports through `window.__sheet`, like ModelPreviewPage,
 * so `tools/models/capture.mjs avatar avatar-small` writes the pictures.
 * This file must never be imported by production code.
 */

type Framing = keyof typeof AVATAR_CAMERA
type Background = 'gray' | 'dark' | 'light' | 'clear'

interface CellSpec {
  label: string
  look: AvatarLook
  /** Degrees the camera goes around the avatar, towards its left side. */
  yaw: number
  framing: Framing
  background: Background
  animate?: boolean
  /** Seconds the avatar has lived when the picture is taken. */
  age?: number
  /** What the props become at an age, as when a player changes an option in the editor. */
  then?: { at: number; look?: AvatarLook; animate?: boolean }
}

const BACKGROUNDS: Record<Background, string | null> = { gray: '#8a8d93', dark: '#1a1b20', light: '#f1f1ec', clear: null }
const HEADER = 44
const STEP = 1 / 60
const DEFAULT_AGE = 0.25

const SKINS = ['#f2c9a5', '#d9a273', '#a86f47', '#6b4226']
const HAIR_COLORS = ['#5a3b24', '#e3c06a', '#1d1b1a', '#b5462f', '#cdf551', '#f27ab0']
const OUTFIT_COLORS = ['#8b6cf0', '#cdf551', '#ff7a5c', '#2a2d33', '#f4f4f0', '#f2c14e']

const BASE: AvatarLook = {
  skinColor: SKINS[1],
  hair: 'short',
  hairColor: HAIR_COLORS[0],
  outfit: 'tshirt',
  outfitColor: OUTFIT_COLORS[0],
  accessory: 'none',
}
const look = (changes: Partial<AvatarLook>): AvatarLook => ({ ...BASE, ...changes })
const cell = (
  label: string,
  changes: Partial<AvatarLook>,
  yaw = 0,
  background: Background = 'gray',
  extra: Partial<CellSpec> = {},
): CellSpec => ({ label, look: look(changes), yaw, framing: 'preview', background, ...extra })

/** Each hairstyle in its own hair colour and on its own skin tone, so the pages cover the colours too. */
const HEAVY: Partial<AvatarLook> = { hair: 'curly', hairColor: '#f27ab0', outfit: 'hoodie', outfitColor: '#f2c14e', accessory: 'headphones' }
const LIGHT: Partial<AvatarLook> = { hair: 'bald', outfit: 'tanktop', outfitColor: '#ff7a5c', accessory: 'none', skinColor: '#a86f47' }
const hairLook = (index: number): Partial<AvatarLook> => ({
  hair: HAIR_KEYS[index],
  hairColor: HAIR_COLORS[index % HAIR_COLORS.length],
  skinColor: SKINS[index % SKINS.length],
})
const outfitLook = (index: number): Partial<AvatarLook> => ({ outfit: OUTFIT_KEYS[index], outfitColor: OUTFIT_COLORS[index] })

function sheetCells(): CellSpec[] {
  return [
    // Page 1: hairstyles.
    ...HAIR_KEYS.map((hair, index) => cell(`hair ${hair} · front`, hairLook(index))),
    ...HAIR_KEYS.map((hair, index) => cell(`hair ${hair} · three quarters`, hairLook(index), 35, 'dark')),
    cell('hair long · back', hairLook(1), 150),
    cell('hair bun · side', hairLook(3), 90),
    cell('hair mohawk · side', hairLook(4), 90),

    // Page 2: outfits and skin tones.
    ...OUTFIT_KEYS.map((outfit, index) => cell(`outfit ${outfit} · front`, outfitLook(index))),
    ...OUTFIT_KEYS.map((outfit, index) => cell(`outfit ${outfit} · three quarters`, outfitLook(index), 35, 'dark')),
    ...SKINS.map((skinColor, index) => cell(`skin ${skinColor} · bald`, { skinColor, hair: 'bald', outfitColor: OUTFIT_COLORS[index + 2] })),
    cell('jacket, light colour', { outfit: 'jacket', outfitColor: '#f4f4f0' }),
    cell('hoodie · back', outfitLook(1), 150),
    cell('tanktop · side', outfitLook(2), 90),

    // Page 3: accessories.
    ...ACCESSORY_KEYS.map((accessory, index) => cell(`accessory ${accessory} · front`, { accessory, outfitColor: OUTFIT_COLORS[(index + 3) % 6] })),
    ...ACCESSORY_KEYS.map((accessory, index) =>
      cell(`accessory ${accessory} · three quarters`, { accessory, outfitColor: OUTFIT_COLORS[(index + 3) % 6] }, 35, 'dark'),
    ),
    cell('cap · side', { accessory: 'cap' }, 90),
    cell('headphones · side', { accessory: 'headphones' }, 90),
    cell('flower crown · back', { accessory: 'flower_crown' }, 150),

    // Page 4: the hard combinations.
    ...HAIR_KEYS.map((hair, index) => cell(`cap over ${hair} · three quarters`, { ...hairLook(index), accessory: 'cap' }, 35)),
    cell('headphones over long', { ...hairLook(1), accessory: 'headphones' }, 20, 'dark'),
    cell('headphones over bun', { ...hairLook(3), accessory: 'headphones' }, 60, 'dark'),
    cell('headphones over curly', { ...hairLook(2), accessory: 'headphones' }, 20, 'dark'),
    ...SKINS.map((skinColor) => cell(`sunglasses on ${skinColor}`, { skinColor, accessory: 'sunglasses', hairColor: '#1d1b1a' })),
    cell('dark long hair on a dark outfit', { hair: 'long', hairColor: '#1d1b1a', outfit: 'hoodie', outfitColor: '#2a2d33' }, 20),
    cell('unknown keys and colours -> defaults', {
      skinColor: 'pink',
      hair: 'ponytail',
      hairColor: '',
      outfit: 'cape',
      outfitColor: '#12345',
      accessory: 'crown',
    }),

    // Page 5: cap from the side and from behind, more mixes, the idle motion.
    ...HAIR_KEYS.map((hair, index) => cell(`cap over ${hair} · side`, { ...hairLook(index), accessory: 'cap' }, 90, 'dark')),
    cell('cap over curly · back', { ...hairLook(2), accessory: 'cap' }, 150),
    cell('cap over long · back', { ...hairLook(1), accessory: 'cap' }, 150),
    cell('flower crown over curly', { ...hairLook(2), accessory: 'flower_crown', outfit: 'tanktop', outfitColor: '#f2c14e' }, 20),
    cell('glow necklace on a lime hoodie', { accessory: 'glow_necklace', outfit: 'hoodie', outfitColor: '#cdf551' }),
    cell('glow necklace on a jacket', { accessory: 'glow_necklace', outfit: 'jacket', outfitColor: '#2a2d33', hair: 'long' }, 35),
    cell('idle · 0.6 s', {}, 0, 'dark', { animate: true, age: 0.6 }),
    cell('idle · 1.75 s (turned most)', {}, 0, 'dark', { animate: true, age: 1.75 }),
    cell('idle · 5.2 s (turned the other way)', {}, 0, 'dark', { animate: true, age: 5.2 }),
    cell('animate=false · 5.2 s', {}, 0, 'dark', { animate: false, age: 5.2 }),

    // Page 6: props that change while the avatar is on screen.
    cell('curly + hoodie + headphones, then changed live to ->', HEAVY, 20, 'gray', { age: 1, then: { at: 0.5, look: look(LIGHT) } }),
    cell('mounted as bald + tanktop (must look the same)', LIGHT, 20),
    cell('bald + tanktop, then changed live to ->', LIGHT, 20, 'dark', { age: 1, then: { at: 0.5, look: look(HEAVY) } }),
    cell('mounted as curly + hoodie + headphones (same)', HEAVY, 20, 'dark'),
    cell('animate true, then false at 1.75 s · picture at 2 s', {}, 0, 'dark', { animate: true, age: 2, then: { at: 1.75, animate: false } }),
  ]
}

/** The looks of the small-size sheet: label and what the player picked. */
function smallLooks(): { label: string; look: AvatarLook }[] {
  const named = (label: string, changes: Partial<AvatarLook>) => ({ label, look: look(changes) })
  return [
    ...HAIR_KEYS.map((hair, index) => named(`hair ${hair}`, { ...hairLook(index), outfitColor: OUTFIT_COLORS[index] })),
    ...HAIR_KEYS.map((hair, index) => named(`cap over ${hair}`, { ...hairLook(index), outfitColor: OUTFIT_COLORS[index], accessory: 'cap' })),
    ...OUTFIT_KEYS.map((outfit, index) => named(`outfit ${outfit}`, { ...outfitLook(index), hair: index % 2 ? 'long' : 'short' })),
    ...ACCESSORY_KEYS.filter((accessory) => accessory !== 'none' && accessory !== 'cap').map((accessory, index) =>
      named(accessory, { accessory, outfit: OUTFIT_KEYS[index], outfitColor: OUTFIT_COLORS[index + 2], hair: index % 2 ? 'curly' : 'short' }),
    ),
    ...SKINS.map((skinColor, index) => named(`skin ${skinColor}`, { skinColor, hair: HAIR_KEYS[index], hairColor: '#1d1b1a', outfitColor: '#f2c14e' })),
    named('all dark', { skinColor: SKINS[3], hair: 'long', hairColor: '#1d1b1a', outfit: 'hoodie', outfitColor: '#2a2d33' }),
    named('all light', { skinColor: SKINS[0], hair: 'long', hairColor: '#e3c06a', outfit: 'tshirt', outfitColor: '#f4f4f0' }),
  ]
}

function smallCells(): CellSpec[] {
  return smallLooks().flatMap(({ label, look: picked }): CellSpec[] => [
    { label: `${label} · bust`, look: picked, yaw: 0, framing: 'preview', background: 'clear' },
    { label: `${label} · head and shoulders`, look: picked, yaw: 0, framing: 'portrait', background: 'clear' },
  ])
}

// The small sheet: one tile per look, with the pictures at their real size.
const SMALL = { perRow: 6, tileWidth: 238, tileHeight: 248, label: 20, panel: 76, sizes: [64, 40] as const }
const SMALL_PANELS = ['#f1f1ec', '#15161b']
/** Third row of a tile: the head-and-shoulders picture as a round chip, on these chip colours. */
const SMALL_CHIPS = ['#3a3e4a', '#7b8090']

function composeSmall(source: HTMLCanvasElement, target: HTMLCanvasElement, columns: number, cellSize: number): void {
  const looks = smallLooks()
  const rows = Math.ceil(looks.length / SMALL.perRow)
  target.width = SMALL.perRow * SMALL.tileWidth + 6
  target.height = rows * SMALL.tileHeight + 6
  const context = target.getContext('2d')
  if (!context) throw new Error('no 2D canvas')
  context.fillStyle = '#4a4d55'
  context.fillRect(0, 0, target.width, target.height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.font = '600 12px system-ui, sans-serif'
  looks.forEach(({ label }, index) => {
    const left = 6 + (index % SMALL.perRow) * SMALL.tileWidth
    const top = 6 + Math.floor(index / SMALL.perRow) * SMALL.tileHeight
    context.fillStyle = '#edeff3'
    context.fillText(label, left + 2, top + 14)
    SMALL_PANELS.forEach((panel, panelIndex) => {
      const panelTop = top + SMALL.label + panelIndex * SMALL.panel
      context.fillStyle = panel
      context.fillRect(left, panelTop, SMALL.tileWidth - 6, SMALL.panel - 2)
      let x = left + 6
      // Bust at 64 and 40, then head and shoulders at 64 and 40.
      for (let framing = 0; framing < 2; framing += 1) {
        const from = index * 2 + framing
        const sourceX = (from % columns) * cellSize
        const sourceY = Math.floor(from / columns) * cellSize
        for (const size of SMALL.sizes) {
          context.drawImage(source, sourceX, sourceY, cellSize, cellSize, x, panelTop + 5 + (64 - size) / 2, size, size)
          x += size + 6
        }
      }
    })

    // The round chips: what a list or a map pin would show.
    const chipTop = top + SMALL.label + SMALL_PANELS.length * SMALL.panel
    context.fillStyle = SMALL_PANELS[1]
    context.fillRect(left, chipTop, SMALL.tileWidth - 6, SMALL.panel - 2)
    const from = index * 2 + 1
    const sourceX = (from % columns) * cellSize
    const sourceY = Math.floor(from / columns) * cellSize
    let x = left + 6
    for (const chip of SMALL_CHIPS) {
      for (const size of SMALL.sizes) {
        const y = chipTop + 5 + (64 - size) / 2
        context.save()
        context.beginPath()
        context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2)
        context.clip()
        context.fillStyle = chip
        context.fillRect(x, y, size, size)
        context.drawImage(source, sourceX, sourceY, cellSize, cellSize, x, y, size, size)
        context.restore()
        x += size + 6
      }
    }
  })
}

interface Shared {
  cellGroups: (Group | null)[]
  modelGroups: (Group | null)[]
  committed: number
  draw: boolean
  deltaMin: number
  deltaMax: number
}

/** What the stepping loop and the scene tell each other. One sheet is on the page at a time. */
const shared: Shared = { cellGroups: [], modelGroups: [], committed: -1, draw: false, deltaMin: Infinity, deltaMax: -Infinity }

/** The one camera of the page, moved for every cell. */
const camera = new PerspectiveCamera(30, 1, 0.05, 30)
const cameraTarget = new Vector3()

function SheetScene({
  cells,
  mounted,
  late,
  version,
  columns,
  cellSize,
}: {
  cells: CellSpec[]
  mounted: boolean[]
  late: boolean[]
  version: number
  columns: number
  cellSize: number
}) {
  // Tells the stepping loop that this version of the sheet is really in the scene.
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
      const { fov, position, target } = AVATAR_CAMERA[spec.framing]
      const yaw = (spec.yaw * Math.PI) / 180
      const x = position[0] - target[0]
      const z = position[2] - target[2]
      cameraTarget.set(target[0], target[1], target[2])
      camera.fov = fov
      camera.position.set(target[0] + x * Math.cos(yaw) + z * Math.sin(yaw), position[1], target[2] - x * Math.sin(yaw) + z * Math.cos(yaw))
      camera.lookAt(cameraTarget)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()

      const left = (index % columns) * cellSize
      const bottom = size.height - (Math.floor(index / columns) + 1) * cellSize
      gl.setViewport(left, bottom, cellSize, cellSize)
      gl.setScissor(left, bottom, cellSize, cellSize)
      const background = BACKGROUNDS[spec.background]
      if (background) gl.setClearColor(background, 1)
      else gl.setClearColor(0x000000, 0)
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
            shared.modelGroups[index] = group
          }}
        >
          {mounted[index] && (
            <AvatarModel
              {...((late[index] && spec.then?.look) || spec.look)}
              animate={(late[index] ? spec.then?.animate : undefined) ?? spec.animate ?? false}
            />
          )}
        </group>
      ))}
    </>
  )
}

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
const round = (value: number) => Math.round(value * 1000) / 1000

/** Triangles over every combination of hairstyle, outfit and accessory. */
function triangleNotes(): string[] {
  const counts: { triangles: number; name: string }[] = []
  for (const hair of HAIR_KEYS) {
    for (const outfit of OUTFIT_KEYS) {
      for (const accessory of ACCESSORY_KEYS) {
        counts.push({ triangles: avatarTriangles(look({ hair, outfit, accessory })), name: `${hair} + ${outfit} + ${accessory}` })
      }
    }
  }
  counts.sort((first, second) => first.triangles - second.triangles)
  const middle = counts[Math.floor(counts.length / 2)]
  const last = counts[counts.length - 1]
  return [
    `triangles over all ${counts.length} combinations: lightest ${counts[0].triangles} (${counts[0].name}), median ${middle.triangles}, heaviest ${last.triangles} (${last.name})`,
    `over 2500 triangles: ${counts.filter((entry) => entry.triangles > 2500).length} of ${counts.length} combinations`,
  ]
}

export default function AvatarSheetPage() {
  const query = useMemo(() => new URLSearchParams(window.location.search), [])
  const key = query.get('key') ?? 'avatar'
  const small = key === 'avatar-small'
  const allCells = useMemo(() => (small ? smallCells() : sheetCells()), [small])
  // &focus=<cell index> shows one cell of the whole sheet, three times larger.
  const focus = query.get('focus')
  const focused = !small && focus !== null && allCells[Number(focus)] ? allCells[Number(focus)] : null
  const perPage = small ? allCells.length : 15
  const pages = focused ? 1 : Math.ceil(allCells.length / perPage)
  const page = Math.min(pages, Math.max(1, Number(query.get('page') ?? '1') || 1))
  const cells = useMemo(
    () => (focused ? [focused] : allCells.slice((page - 1) * perPage, page * perPage)),
    [allCells, focused, page, perPage],
  )
  const columns = focused ? 1 : small ? 8 : 5
  const cellSize = focused ? 960 : small ? 256 : 320
  const width = columns * cellSize
  const height = Math.ceil(cells.length / columns) * cellSize

  const [live, setLive] = useState<{ version: number; mounted: boolean[]; late: boolean[] }>({ version: 0, mounted: [], late: [] })
  const [report, setReport] = useState<SheetReport | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const composite = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancelled = false
    const base = { ready: true as const, key, resolvedKey: key, known: true, page, pages }

    const run = async (): Promise<SheetReport | null> => {
      shared.deltaMin = Infinity
      shared.deltaMax = -Infinity
      const ages = cells.map((spec) => spec.age ?? DEFAULT_AGE)
      const end = Math.max(...ages)
      const steps = Math.ceil(end / STEP - 1e-6)
      let version = 0
      let signature = ''

      for (let step = 0; step <= steps; step += 1) {
        const time = Math.min(step * STEP, end)
        const next = ages.map((age) => time - (end - age) >= -1e-6)
        const late = cells.map((spec, index) => spec.then !== undefined && time - (end - ages[index]) >= spec.then.at - 1e-6)
        const nextSignature = next.join() + '|' + late.join()
        if (nextSignature !== signature) {
          signature = nextSignature
          version += 1
          setLive({ version, mounted: next, late })
          const deadline = performance.now() + 20000
          const inScene = (): boolean =>
            shared.committed === version &&
            next.every((isMounted, index) => {
              if (!isMounted) return true
              let meshes = 0
              shared.modelGroups[index]?.traverse((object) => {
                if ((object as Mesh).isMesh) meshes += 1
              })
              return meshes > 0
            })
          while (!inScene()) {
            if (cancelled) return null
            if (performance.now() > deadline) throw new Error('the scene did not take the avatars in 20 s')
            await sleep(4)
          }
          await sleep(0)
          if (cancelled) return null
        }
        if (step > 0) advance(time)
      }

      shared.draw = true
      advance(end)
      shared.draw = false

      let sheetWidth = width
      let sheetHeight = height
      if (small) {
        const source = stage.current?.querySelector('canvas')
        if (!source || !composite.current) throw new Error('no canvas to compose from')
        composeSmall(source, composite.current, columns, cellSize)
        sheetWidth = composite.current.width
        sheetHeight = composite.current.height
      }

      const box = new Box3()
      const size = new Vector3()
      return {
        ...base,
        width: sheetWidth,
        height: sheetHeight + HEADER,
        deltaRange: [shared.deltaMin, shared.deltaMax],
        notes: triangleNotes(),
        cells: cells.map((spec, index) => {
          const model = shared.modelGroups[index]
          if (!model) return { label: spec.label, triangles: 0, size: [0, 0, 0], minY: 0, opened: 0 }
          measure(model, box).getSize(size)
          const root = model.children[0]
          const pose = root
            ? ` | x ${round(box.min.x)}..${round(box.max.x)} y ${round(box.min.y)}..${round(box.max.y)} z ${round(box.min.z)}..${round(box.max.z)} | turn ${round(root.rotation.y)} lean ${round(root.rotation.z)} lift ${round(root.position.y)}`
            : ''
          return {
            label: spec.label + pose,
            triangles: countTriangles(model),
            size: [round(size.x), round(size.y), round(size.z)],
            minY: round(box.min.y),
            opened: 0,
          }
        }),
      }
    }

    run()
      .catch((error: unknown): SheetReport => ({
        ...base,
        width,
        height: height + HEADER,
        deltaRange: [0, 0],
        cells: [],
        error: error instanceof Error ? error.message : String(error),
      }))
      .then((result) => {
        if (cancelled || !result) return
        window.__sheet = result
        setReport(result)
      })

    return () => {
      cancelled = true
    }
  }, [key, cells, page, pages, width, height, small, columns, cellSize])

  return (
    <div style={{ width: Math.max(width, 1434), background: '#0c0d11', color: '#edeff3', font: '13px/1.3 system-ui, sans-serif' }}>
      <div style={{ height: HEADER, display: 'flex', alignItems: 'center', gap: 16, padding: '0 12px' }}>
        <strong style={{ fontSize: 16 }}>{key}</strong>
        {small ? (
          <span>
            real pixels, not enlarged · rows 1-2 (light, dark): bust 64 px, bust 40 px, head and shoulders 64 px, 40 px ·
            row 3: head and shoulders as round chips, 64 and 40 px, on #3a3e4a and on #7b8090
          </span>
        ) : (
          <span>
            page {page}/{pages}
          </span>
        )}
        {report?.error && <span style={{ color: '#f87171' }}>error: {report.error}</span>}
        {!small && report?.notes?.[0] && <span style={{ opacity: 0.75 }}>{report.notes[0]}</span>}
        {!report && <span>rendering…</span>}
      </div>
      {small && <canvas ref={composite} style={{ display: 'block' }} />}
      <div ref={stage} style={{ position: 'relative', width, height }}>
        <Canvas
          frameloop="never"
          dpr={1}
          gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
          style={{ width, height, display: 'block' }}
        >
          <SheetScene cells={cells} mounted={live.mounted} late={live.late} version={live.version} columns={columns} cellSize={cellSize} />
        </Canvas>
        {!small &&
          cells.map((spec, index) => (
            <div
              key={index}
              style={{
                position: 'absolute',
                left: (index % columns) * cellSize + 8,
                top: Math.floor(index / columns) * cellSize + 6,
                color: spec.background === 'dark' ? '#edeff3' : '#0c0d11',
                fontWeight: 600,
              }}
            >
              {spec.label}
              {report?.cells[index] && <span style={{ fontWeight: 400, opacity: 0.75 }}> · {report.cells[index].triangles} tris</span>}
            </div>
          ))}
      </div>
    </div>
  )
}
