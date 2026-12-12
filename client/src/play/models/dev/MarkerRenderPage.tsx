import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box3,
  CanvasTexture,
  CircleGeometry,
  type Group,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  type SkinnedMesh,
  Vector3,
} from 'three'
import { AssetModel } from '../AssetModel'
import { countTriangles } from '../geometry'
import { ModelLights } from '../ModelLights'
import { type AssetModelProps, getAssetInfo, resolveAsset } from '../registry'
import { measure } from './measure'

/**
 * Development only: the map marker of one model, `/__models?marker=<name>` on the preview server.
 * The same model, materials and lights as in AR, seen from three quarters above with an orthographic
 * camera, on a transparent background, with one soft shadow under it. The picture is framed on its own
 * pixels (the object fills FILL of the frame, centred) and handed to `tools/models/markers.mjs` as a PNG.
 * A name that is not in MARKERS, or an asset without a real model, gives an error and no picture:
 * the fallback object is never rendered as somebody else's marker.
 * This file must never be imported by production code.
 */

type ModelProps = Partial<Omit<AssetModelProps, 'assetKey' | 'children' | 'onOpened'>>

interface MarkerSpec {
  assetKey: string
  /** Seconds the model has lived when the picture is taken (it fixes the pose of the animated ones). */
  age: number
  props?: ModelProps
  /** Radius of the shadow, as a share of the larger side of the footprint. Default SHADOW_SHARE. */
  shadowShare?: number
  /**
   * Turns the model towards the camera, in radians: [tilt back around X (negative), turn around Y].
   * For pictures used as flat icons (a badge), which must be seen nearly from the front.
   */
  turn?: readonly [x: number, y: number]
  /** Share of the frame the object fills. Default FILL; an icon without a shadow can fill more. */
  fill?: number
}

/** File name (without .png) -> what is in the picture. */
const MARKERS: Record<string, MarkerSpec> = {
  chest_starter: { assetKey: 'chest_starter', age: 1 },
  chest_rare: { assetKey: 'chest_rare', age: 1 },
  // 0.5 s: the bundle has turned so that the leaning token shows its face and the stack stays visible.
  coin_bundle: { assetKey: 'coin_bundle', age: 0.5 },
  // An icon, not a map marker: no shadow, filling the frame, turned to the camera's side (0.5585 rad = YAW,
  // so its star stands upright) and seen from 8° above its face, so the rim shows its thickness.
  token: { assetKey: 'token', age: 0, props: { animate: false }, shadowShare: 0, turn: [-0.21, 0.5585], fill: 0.92 },
  // The footprint of the character counts its arms and headphones: its shadow is kept nearer to its feet.
  npc_dj: { assetKey: 'npc_dj', age: 0.5, shadowShare: 0.4 },
  // The same robot and framing, with the explorer's hat and backpack, and the barista's cap and apron.
  // Their footprints differ (the brim is wide), so the share is set for the same shadow as the DJ's, 0.38 m.
  npc_explorer: { assetKey: 'npc_explorer', age: 0.5, shadowShare: 0.32 },
  npc_barista: { assetKey: 'npc_barista', age: 0.5, shadowShare: 0.42 },
  // Mounted open: the chest of a player who has already collected it.
  chest_starter_open: { assetKey: 'chest_starter', age: 0.5, props: { open: true } },
  // Landmarks: in their rest pose. The stage is wide and low, so its shadow is kept under the deck.
  stage: { assetKey: 'stage', age: 0.5, props: { animate: false }, shadowShare: 0.42 },
  sponsor_stand: { assetKey: 'sponsor_stand', age: 0.5, props: { animate: false }, shadowShare: 0.5 },
  prize_stand: { assetKey: 'prize_stand', age: 0.5, props: { animate: false }, shadowShare: 0.5 },
  announcement: { assetKey: 'announcement', age: 0.5, props: { animate: false }, shadowShare: 0.45 },
  // The prizes (RewardItem.tsx): icons for the inventory and the stakes of a duel, not map markers. In their
  // rest pose, without a shadow, filling the frame. The cap is turned so its peak points to the side; the
  // wristband so its clasp and loose ends sit on the left and the woven face shows in front.
  voucher: { assetKey: 'voucher', age: 0, props: { animate: false }, shadowShare: 0, fill: 0.92 },
  tshirt: { assetKey: 'tshirt', age: 0, props: { animate: false }, shadowShare: 0, fill: 0.92 },
  cap: { assetKey: 'cap', age: 0, props: { animate: false }, shadowShare: 0, turn: [0, 0.6], fill: 0.92 },
  wristband: { assetKey: 'wristband', age: 0, props: { animate: false }, shadowShare: 0, turn: [0, -0.5], fill: 0.92 },
  drink: { assetKey: 'drink', age: 0, props: { animate: false }, shadowShare: 0, fill: 0.92 },
}

const SIZE = 256
/** The scene is drawn three times larger and scaled down, for clean edges at 48 px. */
const RENDER = SIZE * 3
const FILL = 0.8
const YAW = (32 * Math.PI) / 180
const PITCH = (32 * Math.PI) / 180
const STEP = 1 / 60
const SHADOW_SHARE = 0.58
/** The shadow stays this far inside the frame, as a share of half the frame. */
const SHADOW_INSIDE = 0.97

// From the object towards the camera, and the two axes of the picture.
const TO_CAMERA = new Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH))
const RIGHT = new Vector3(Math.cos(YAW), 0, -Math.sin(YAW))
const UP = new Vector3(-Math.sin(YAW) * Math.sin(PITCH), Math.cos(PITCH), -Math.cos(YAW) * Math.sin(PITCH))

interface MarkerReport {
  ready: true
  name: string
  assetKey?: string
  error?: string
  /** The marker: data URL of a SIZE x SIZE PNG. */
  png?: string
  /** The same picture without the shadow, for checking the alpha channel. */
  objectPng?: string
  triangles?: number
  /** Width, height, depth of the model in metres, as pictured. */
  size?: [number, number, number]
  shadowRadius?: number
  wantedShadowRadius?: number
}

declare global {
  interface Window {
    __marker?: MarkerReport
  }
}

interface Shared {
  model: Group | null
  mode: 'idle' | 'object' | 'final'
  target: Vector3
  halfSize: number
  shadow: { position: Vector3; radius: number }
}

/** What the stepping loop and the scene tell each other. One marker is on the page at a time. */
const shared: Shared = {
  model: null,
  mode: 'idle',
  target: new Vector3(),
  halfSize: 1,
  shadow: { position: new Vector3(), radius: 0 },
}

/** The light beam of an open chest is translucent: a marker shows solid parts only. */
function hideTranslucent(root: Group): void {
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const materials: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (materials.some((material) => material.transparent)) mesh.visible = false
  })
}

/** The one camera of the page; its frame is set from `shared` before every picture. */
const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100)

function MarkerScene({ spec }: { spec: MarkerSpec }) {
  const shadow = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const context = canvas.getContext('2d')
    if (context) {
      // Lighter than the contact shadow of the AR scene: on a light map a heavy blob dirties the outline.
      const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
      gradient.addColorStop(0, 'rgba(0, 0, 0, 0.5)')
      gradient.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)')
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
      context.fillStyle = gradient
      context.fillRect(0, 0, 128, 128)
    }
    return {
      geometry: new CircleGeometry(1, 40),
      material: new MeshBasicMaterial({
        map: new CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    }
  }, [])
  const shadowMesh = useRef<Mesh>(null)

  useFrame(({ gl, scene }) => {
    if (shared.mode === 'idle') return
    // After the model's own frame code, which shows the beam again on every frame.
    if (shared.model) hideTranslucent(shared.model)
    if (shadowMesh.current) {
      shadowMesh.current.visible = shared.mode === 'final' && shared.shadow.radius > 0
      shadowMesh.current.position.copy(shared.shadow.position)
      shadowMesh.current.scale.setScalar(Math.max(shared.shadow.radius, 0.0001))
    }
    camera.left = -shared.halfSize
    camera.right = shared.halfSize
    camera.top = shared.halfSize
    camera.bottom = -shared.halfSize
    camera.position.copy(shared.target).addScaledVector(TO_CAMERA, 20)
    camera.lookAt(shared.target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
  }, 1)

  return (
    <>
      <ModelLights />
      <group
        ref={(group) => {
          shared.model = group
        }}
        rotation={[spec.turn?.[0] ?? 0, spec.turn?.[1] ?? 0, 0, 'YXZ']}
      >
        <AssetModel assetKey={spec.assetKey} {...spec.props} shadow={false} />
      </group>
      <mesh
        ref={shadowMesh}
        geometry={shadow.geometry}
        material={shadow.material}
        rotation-x={-Math.PI / 2}
        renderOrder={-1}
        visible={false}
        userData={{ shadow: true }}
      />
    </>
  )
}

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

/** The WebGL canvas, scaled to `size` pixels, as pixels and as a PNG. */
function snapshot(source: HTMLCanvasElement, size: number): { pixels: ImageData; png: string } {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('no 2D canvas')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, size, size)
  return { pixels: context.getImageData(0, 0, size, size), png: canvas.toDataURL('image/png') }
}

/** The box of the fully opaque pixels, in pixels. */
function opaqueBounds(image: ImageData): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (image.data[(y * image.width + x) * 4 + 3] < 250) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  if (maxX < 0) throw new Error('the picture is empty')
  return { minX, minY, maxX, maxY }
}

export default function MarkerRenderPage() {
  const name = useMemo(() => new URLSearchParams(window.location.search).get('marker') ?? '', [])
  const spec = Object.hasOwn(MARKERS, name) ? MARKERS[name] : null
  const [report, setReport] = useState<MarkerReport | null>(null)

  useEffect(() => {
    let cancelled = false

    const run = async (): Promise<MarkerReport> => {
      if (!spec) throw new Error(`no marker is defined for "${name}"`)
      const { known, entry } = resolveAsset(spec.assetKey)
      if (!known) throw new Error(`"${spec.assetKey}" has no model of its own: no marker is rendered for it`)

      // The model is in the scene; one that loads a file must really be the file, not the fallback object.
      const present = (): boolean => {
        let meshes = 0
        let skinned = 0
        shared.model?.traverse((object) => {
          if ((object as Mesh).isMesh) meshes += 1
          if ((object as SkinnedMesh).isSkinnedMesh) skinned += 1
        })
        return entry.loadsFile ? skinned > 0 : meshes > 0
      }
      const deadline = performance.now() + 20000
      while (!present()) {
        if (cancelled) return { ready: true, name }
        if (performance.now() > deadline) throw new Error(`the model of "${spec.assetKey}" did not load in 20 s`)
        await sleep(10)
      }
      await sleep(0)
      const model = shared.model
      const webgl = document.querySelector('canvas')
      if (cancelled || !model || !webgl) return { ready: true, name }

      // Let the model live to its age, in fixed steps.
      const steps = Math.ceil(spec.age / STEP - 1e-6)
      for (let step = 1; step <= steps; step += 1) advance(Math.min(step * STEP, spec.age))
      const now = spec.age

      // Pass 1, loose frame: where the object really is on the picture.
      hideTranslucent(model)
      const box = measure(model, new Box3())
      const size = box.getSize(new Vector3())
      const centre = box.getCenter(new Vector3())
      shared.target.copy(centre)
      shared.halfSize = size.length() * 0.6
      shared.mode = 'object'
      advance(now)
      const loose = opaqueBounds(snapshot(webgl, RENDER).pixels)

      // Pass 2: centred, filling FILL of the frame. An orthographic camera makes this exact in one step.
      const unit = (2 * shared.halfSize) / RENDER
      const offsetRight = ((loose.minX + loose.maxX + 1) / 2 - RENDER / 2) * unit
      const offsetUp = (RENDER / 2 - (loose.minY + loose.maxY + 1) / 2) * unit
      const extent = Math.max(loose.maxX - loose.minX + 1, loose.maxY - loose.minY + 1) * unit
      shared.target.addScaledVector(RIGHT, offsetRight).addScaledVector(UP, offsetUp)
      shared.halfSize = extent / 2 / (spec.fill ?? FILL)
      advance(now)
      const objectOnly = snapshot(webgl, SIZE)

      // Pass 3: with the shadow, right under the object, as large as wanted but never out of the frame.
      const foot = new Vector3(centre.x, box.min.y, centre.z)
      const fromTarget = foot.clone().sub(shared.target)
      const along = fromTarget.dot(RIGHT)
      const above = fromTarget.dot(UP)
      const inside = shared.halfSize * SHADOW_INSIDE
      const wanted = (spec.shadowShare ?? SHADOW_SHARE) * Math.max(size.x, size.z)
      const radius = Math.max(
        0,
        Math.min(wanted, inside - Math.abs(along), (inside + above) / Math.sin(PITCH), (inside - above) / Math.sin(PITCH)),
      )
      shared.shadow.position.copy(foot).setY(box.min.y + 0.002)
      shared.shadow.radius = radius
      shared.mode = 'final'
      advance(now)
      const final = snapshot(webgl, SIZE)

      const round = (value: number) => Math.round(value * 1000) / 1000
      return {
        ready: true,
        name,
        assetKey: spec.assetKey,
        png: final.png,
        objectPng: objectOnly.png,
        triangles: countTriangles(model),
        size: [round(size.x), round(size.y), round(size.z)],
        shadowRadius: round(radius),
        wantedShadowRadius: round(wanted),
      }
    }

    run()
      .catch((error: unknown): MarkerReport => ({
        ready: true,
        name,
        assetKey: spec?.assetKey,
        error: error instanceof Error ? error.message : String(error),
      }))
      .then((result) => {
        if (cancelled) return
        window.__marker = result
        setReport(result)
      })

    return () => {
      cancelled = true
    }
  }, [name, spec])

  return (
    <div style={{ background: '#6f737b', color: '#edeff3', font: '13px/1.4 system-ui, sans-serif', minHeight: '100vh' }}>
      <div style={{ padding: '8px 12px' }}>
        <strong>marker: {name || '(none)'}</strong>
        {spec && <span> · {spec.assetKey} ({getAssetInfo(spec.assetKey).kind})</span>}
        {report?.error && <span style={{ color: '#ffd0d0' }}> · error: {report.error}</span>}
        {!report && <span> · rendering…</span>}
        <span style={{ opacity: 0.7 }}> · markers: {Object.keys(MARKERS).join(', ')}</span>
      </div>
      {spec && (
        <Canvas
          frameloop="never"
          dpr={1}
          gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
          style={{ width: RENDER, height: RENDER, display: 'block' }}
        >
          <MarkerScene spec={spec} />
        </Canvas>
      )}
    </div>
  )
}
