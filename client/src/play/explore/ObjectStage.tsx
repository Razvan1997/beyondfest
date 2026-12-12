import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { createXRStore, IfInSessionMode, useXRHitTest, useXRInputSourceEvent, XR } from '@react-three/xr'
import { memo, type ReactNode, type Ref, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { type Group, Matrix4, type MeshBasicMaterial, Ray, Sphere, Vector3 } from 'three'
import { AssetModel, type AssetSize, COLORS, getAssetInfo, LightBeam, ModelLights, NPC_SIZE } from '@/play/models'
import { VIEW_VERTICAL_DEGREES } from './geo'
import { floorDistance, NEAR_ENTER_METERS, nextNear, type Reach, worthTelling } from './reach'
import { XR_EMULATED } from './useArSupport'

/** Height of the phone above the floor, in metres, for a person holding it up to look at the screen. */
const EYE_HEIGHT = 1.4
/** How far below the middle of the screen the object sits (0 = middle, 1 = bottom edge). */
const LOW_ON_SCREEN = 0.02
/** The object never fills more than this share of the screen's width and height. */
const MAX_WIDTH_SHARE = 0.44
const MAX_HEIGHT_SHARE = 0.3

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

// Development emulator only: the emulator replaces WebXR only where the browser has none, and a
// desktop Chrome has one (without AR). Hiding it lets the emulator install itself. Never in a build.
if (XR_EMULATED) Object.defineProperty(navigator, 'xr', { value: undefined, configurable: true })

// The AR session of the floor mode. Real WebXR only: the desktop emulator stays off (except `?xr-emulate`
// in development, labelled on screen), so a browser without AR is never shown as having it. Same session set-up as the AR test page (hit-test and
// dom-overlay optional, everything a phone does not have switched off).
const store = createXRStore({
  emulate: XR_EMULATED ? { type: 'metaQuest3', inject: true, syntheticEnvironment: 'living_room' } : false,
  offerSession: false,
  hitTest: true,
  domOverlay: true,
  anchors: false,
  handTracking: false,
  layers: false,
  meshDetection: false,
  planeDetection: false,
  depthSensing: false,
  controller: false,
  hand: false,
  gaze: false,
  transientPointer: false,
})

// Development emulator only, never in a build. Its control panel draws with another copy of three.js
// and throws on every frame before the page's own frame runs, so the panel is left out; a test script
// moves the emulated phone instead: `__bfXrStore.getState().emulator.position.set(x, 1.6, z)`.
if (XR_EMULATED) {
  Object.assign(window, { __bfXrStore: store })
  const dropPanel = () => {
    const device = store.getState().emulator as unknown as Record<symbol, unknown> | undefined
    if (!device) return false
    for (const key of Object.getOwnPropertySymbols(device)) {
      const inner = device[key]
      if (typeof inner === 'object' && inner !== null && 'devui' in inner) Object.assign(inner, { devui: undefined })
    }
    return true
  }
  if (!dropPanel()) {
    const stop = store.subscribe(() => {
      if (dropPanel()) stop()
    })
  }
}

/** How the screen starts and stops the floor mode. It exists once the 3D part has loaded. */
export type FloorApi = {
  /** Starts the AR session. Call it straight from a tap, with nothing awaited before it. */
  enter: () => Promise<unknown>
  exit: () => void
  /** The element the browser shows over the camera during the session: the HUD is drawn into it. */
  overlayRoot: Element | null
}

/** Looking for the floor, floor found (a tap places the object), object standing on the floor. */
export type FloorPhase = 'searching' | 'ready' | 'placed'

/**
 * Puts the camera where a phone would be and aims it so that an object of this size, standing on
 * the floor in front, shows whole in the lower middle of the screen at its real size.
 * It runs again every time the fixed view comes back, because an AR session moves the camera.
 */
function Framing({ assetKey }: { assetKey: string }) {
  const camera = useThree((state) => state.camera)
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height))
  const { size } = getAssetInfo(assetKey)

  useLayoutEffect(() => {
    const halfVertical = Math.tan(toRadians(VIEW_VERTICAL_DEGREES / 2))
    const halfHorizontal = halfVertical * aspect
    // Seen from above, an object also shows part of its depth.
    const tall = size.height + size.depth * 0.5
    const sight = Math.max(size.width / (2 * halfHorizontal * MAX_WIDTH_SHARE), tall / (2 * halfVertical * MAX_HEIGHT_SHARE))
    const drop = EYE_HEIGHT - size.height / 2
    const ahead = Math.max(1.3, Math.sqrt(Math.max(0, sight * sight - drop * drop)))
    const pitchToObject = Math.atan2(drop, ahead)
    const pitch = pitchToObject - Math.atan(LOW_ON_SCREEN * halfVertical)

    camera.position.set(0, EYE_HEIGHT, ahead)
    camera.rotation.set(-pitch, 0, 0)
    camera.updateProjectionMatrix()
  }, [camera, aspect, size.width, size.height, size.depth])

  return null
}

const hitMatrix = new Matrix4()
const ignoredScale = new Vector3()
const cameraPoint = new Vector3()
const viewerPoint = new Vector3()
const tapMatrix = new Matrix4()
const tapRay = new Ray()
const tapTarget = new Sphere()

/** True when a screen tap points at the object standing at `base`. */
function tapHits(event: XRInputSourceEvent, base: Vector3, size: AssetSize): boolean {
  const space = store.getState().originReferenceSpace
  const pose = space ? event.frame.getPose(event.inputSource.targetRaySpace, space) : undefined
  // Without the tap's ray, any tap counts: an object that opens too easily is better than one that cannot be opened.
  if (!pose) return true
  tapMatrix.fromArray(pose.transform.matrix)
  tapRay.origin.setFromMatrixPosition(tapMatrix)
  tapRay.direction.set(0, 0, -1).transformDirection(tapMatrix)
  // A generous target: a finger on a phone screen is not a precise pointer.
  tapTarget.center.set(base.x, base.y + size.height / 2, base.z)
  tapTarget.radius = Math.max(size.width, size.height) * 0.9
  return tapRay.intersectsSphere(tapTarget)
}

/** The participant's "reduce motion" setting, followed live: the beam then stands still. */
function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true)
  useEffect(() => {
    const list = window.matchMedia?.(query)
    if (!list) return
    const update = () => setReduced(list.matches)
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [])
  return reduced
}

type FloorSceneProps = {
  assetKey: string
  /** The column of light over the placed object; told whether the phone is close enough, to glow brighter. */
  beam?: (near: boolean) => ReactNode
  onPhase?: (phase: FloorPhase) => void
  onObjectTap?: () => void
  /** How far the phone is from the object on the floor; null while it is not placed. */
  onReach?: (reach: Reach | null) => void
  children: ReactNode
}

/** The rings' colours: white while too far, lime once close enough. */
const RING_FAR = '#ffffff'
const RING_NEAR = '#cdf551'

/**
 * A thin ring on the floor at 2 m around the placed object: the line to step over. It turns lime when
 * the phone is close enough, repainted by the frame loop, never through React. (The light beam's own
 * ring marks the object's foot.)
 */
function ReachRing({ edge }: { edge: Ref<MeshBasicMaterial> }) {
  return (
    <mesh position-y={0.003} renderOrder={1} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[NEAR_ENTER_METERS - 0.02, NEAR_ENTER_METERS, 96]} />
      <meshBasicMaterial color={RING_FAR} depthWrite={false} opacity={0.3} ref={edge} transparent />
    </mesh>
  )
}

/**
 * The floor mode's scene: a ring follows the floor the phone points at, a tap puts the object
 * there, and from then on a tap on the object asks to open it. The object stays where it was put
 * while the phone moves, because here the browser tracks the room.
 */
function FloorScene({ assetKey, beam, onPhase, onObjectTap, onReach, children }: FloorSceneProps) {
  const reticle = useRef<Group>(null)
  const surfaceFound = useRef(false)
  const [hasSurface, setHasSurface] = useState(false)
  const [placed, setPlaced] = useState<{ position: Vector3; turn: number } | null>(null)
  const camera = useThree((state) => state.camera)
  const { size } = getAssetInfo(assetKey)
  const edgeRing = useRef<MeshBasicMaterial>(null)
  // Only for the beam's brightness: set when the answer flips, never per frame.
  const [nearNow, setNearNow] = useState(false)
  // The tap listener is registered once; it reads what is current through this.
  const live = useRef({ placed, camera, size, onObjectTap })
  useEffect(() => {
    live.current = { placed, camera, size, onObjectTap }
  })

  // What the screen was last told, so React hears only about flips and 0.2 m steps.
  const shown = useRef<Reach | null>(null)

  const tellReach = useRef(onReach)
  useEffect(() => {
    tellReach.current = onReach
  })
  // Not on the floor (yet, or any more): nothing is measured.
  useEffect(() => {
    if (placed) return
    shown.current = null
    tellReach.current?.(null)
  }, [placed])
  useEffect(() => () => tellReach.current?.(null), [])

  // Each AR frame: the phone's position (the camera follows the viewer pose) against the object's
  // foot, on the floor plane. A few multiplications; React is told only when the answer changes.
  useFrame(() => {
    const object = live.current.placed
    if (!object) return
    camera.getWorldPosition(viewerPoint)
    const distance = floorDistance(viewerPoint, object.position)
    const near = nextNear(distance, shown.current?.near ?? false)
    const reach = { distance, near }
    if (worthTelling(reach, shown.current)) {
      if (near !== shown.current?.near) {
        edgeRing.current?.color.set(near ? RING_NEAR : RING_FAR)
        if (edgeRing.current) edgeRing.current.opacity = near ? 0.75 : 0.3
        setNearNow(near)
      }
      shown.current = reach
      tellReach.current?.(reach)
    }
  })

  useEffect(() => {
    onPhase?.(placed ? 'placed' : hasSurface ? 'ready' : 'searching')
  }, [placed, hasSurface, onPhase])

  // A ray from the centre of the screen against the detected floor, on every AR frame.
  useXRHitTest(
    (results, getWorldMatrix) => {
      const group = reticle.current
      // Once the object stands on the floor the ring is hidden: no work per frame.
      if (!group || live.current.placed) return
      const found = results.length > 0 && getWorldMatrix(hitMatrix, results[0])
      if (found) hitMatrix.decompose(group.position, group.quaternion, ignoredScale)
      else if (XR_EMULATED) return // the emulator keeps its stand-in point (below) or its last hit
      if (found !== surfaceFound.current) {
        surfaceFound.current = found
        setHasSurface(found)
      }
    },
    'viewer',
    'plane',
  )

  // Development emulator only: until its room answers the ray, a floor point 2.6 m ahead stands in, to
  // try placing, walking up and the 2 m rule on a desktop. Never in a build.
  useFrame(() => {
    if (!XR_EMULATED || surfaceFound.current || !reticle.current) return
    reticle.current.position.set(0, 0, -2.6)
    surfaceFound.current = true
    setHasSurface(true)
  })

  useXRInputSourceEvent(
    'all',
    'select',
    (event) => {
      const now = live.current
      if (now.placed) {
        if (tapHits(event, now.placed.position, now.size)) now.onObjectTap?.()
        return
      }
      const group = reticle.current
      if (!group || !surfaceFound.current) return
      const position = group.position.clone()
      // The object's front faces the person who placed it.
      now.camera.getWorldPosition(cameraPoint)
      const next = { position, turn: Math.atan2(cameraPoint.x - position.x, cameraPoint.z - position.z) }
      live.current = { ...now, placed: next }
      setPlaced(next)
    },
    [],
  )

  return (
    <>
      <group ref={reticle} visible={hasSurface && !placed}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.09, 0.115, 40]} />
          <meshBasicMaterial color="#cdf551" />
        </mesh>
      </group>
      {placed && (
        <group position={placed.position} rotation-y={placed.turn}>
          <ReachRing edge={edgeRing} />
          {children}
          {beam?.(nearNow)}
        </group>
      )}
    </>
  )
}

export type ObjectStageProps = {
  assetKey: string
  /** Chests: true once the server has confirmed the claim. The lid never opens before that. */
  open: boolean
  /** What rises out of the chest when it opens. */
  rewardKey?: string
  /** Called when the opening has finished playing. */
  onOpened: () => void
  /** A character greets instead of standing still. */
  greeting?: boolean
  /** Floor mode: receives the way to start it once the 3D part is ready, and null when it goes away. */
  onFloorApi?: (api: FloorApi | null) => void
  /** Floor mode: called when the AR session starts and when it ends, however it ends. */
  onFloorActive?: (active: boolean) => void
  onFloorPhase?: (phase: FloorPhase) => void
  /** Floor mode: the object standing on the floor was tapped. */
  onObjectTap?: () => void
  /** Floor mode: change it to take the object off the floor and place it again. */
  placement?: number
  /** Floor mode: how far the phone is from the placed object, told on flips and 0.2 m steps; null when not placed. */
  onReach?: (reach: Reach | null) => void
}

/**
 * The object in reach, drawn over the camera.
 *
 * Fixed view (the default): the object is drawn in one place on the screen, as if it stood on the
 * floor in front of the participant. This is not spatial tracking: it does not stay put when the
 * phone moves, and the screen says so.
 *
 * Floor mode (an AR session, only where the phone supports it): the same object, placed with a tap
 * on the real floor, where it stays.
 */
function ObjectStage({
  assetKey,
  open,
  rewardKey,
  onOpened,
  greeting = false,
  onFloorApi,
  onFloorActive,
  onFloorPhase,
  onObjectTap,
  placement = 0,
  onReach,
}: ObjectStageProps) {
  useEffect(() => {
    if (!onFloorApi) return
    onFloorApi({
      enter: () => store.enterAR(),
      exit: () => void store.getState().session?.end(),
      overlayRoot: store.getState().domOverlayRoot ?? null,
    })
    return () => {
      // The canvas is going away: a session must not outlive it.
      void store.getState().session?.end()
      onFloorApi(null)
    }
  }, [onFloorApi])

  useEffect(() => {
    if (!onFloorActive) return
    return store.subscribe((state, previous) => {
      const active = state.session != null
      if (active !== (previous.session != null)) onFloorActive(active)
    })
  }, [onFloorActive])

  const reducedMotion = usePrefersReducedMotion()
  const { kind } = getAssetInfo(assetKey)
  // The beam over the object in AR: lime for a chest, gold for tokens, violet and wider for a character.
  const beam = (near: boolean) => (
    <LightBeam
      color={kind === 'npc' ? COLORS.violet : kind === 'collectible' ? COLORS.gold : COLORS.lime}
      intensity={near ? 1.3 : 1}
      objectHeight={kind === 'npc' ? NPC_SIZE.height : kind === 'chest' && open ? 0.6 : 0.45}
      radius={kind === 'npc' ? 0.6 : 0.35}
      reducedMotion={reducedMotion}
    />
  )

  const model = (
    <AssetModel assetKey={assetKey} lookAt="camera" onOpened={onOpened} open={open} state={greeting ? 'wave' : 'idle'}>
      {rewardKey ? <AssetModel assetKey={rewardKey} shadow={false} /> : null}
    </AssetModel>
  )

  return (
    <Canvas
      camera={{ fov: VIEW_VERTICAL_DEGREES, near: 0.05, far: 40 }}
      dpr={[1, 1.5]}
      // Transparent, so the camera picture underneath stays visible. No background is ever set.
      gl={{ alpha: true, antialias: true }}
      style={{ pointerEvents: 'none' }}
    >
      <XR store={store}>
        <ModelLights />
        <IfInSessionMode deny="immersive-ar">
          <Framing assetKey={assetKey} />
          {model}
        </IfInSessionMode>
        <IfInSessionMode allow="immersive-ar">
          <FloorScene assetKey={assetKey} beam={beam} key={placement} onObjectTap={onObjectTap} onPhase={onFloorPhase} onReach={onReach}>
            {model}
          </FloorScene>
        </IfInSessionMode>
      </XR>
    </Canvas>
  )
}

// The camera screen re-renders often (position, compass); the 3D view only when its own props change.
export default memo(ObjectStage)
