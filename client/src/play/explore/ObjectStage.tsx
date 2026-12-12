import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { createXRStore, IfInSessionMode, useXRHitTest, useXRInputSourceEvent, XR } from '@react-three/xr'
import { memo, type ReactNode, type Ref, useEffect, useRef, useState } from 'react'
import { DoubleSide, type Group, Matrix4, type MeshBasicMaterial, Ray, Shape, Sphere, Vector3 } from 'three'
import { AssetModel, type AssetSize, COLORS, getAssetInfo, LightBeam, ModelLights, NPC_SIZE } from '@/play/models'
import type { LatLng } from '@/shared/world'
import { offsetMeters, VIEW_VERTICAL_DEGREES } from './geo'
import { DepthOcclusion, sessionInitWithDepth } from './occlusion'
import { forgetOcclusion, OCCLUSION_WANTED } from './occlusionState'
import { floorDistance, NEAR_ENTER_METERS, nextNear, nextRevealed, type Reach, REVEAL_METERS, worthTelling } from './reach'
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
// Our own overlay root, so the session request can name it; with occlusion on (see occlusion.tsx) the request
// also asks for depth, optional: a phone without it starts AR as before.
const overlayRoot = typeof document === 'undefined' ? undefined : document.createElement('div')
const xrOptions: NonNullable<Parameters<typeof createXRStore>[0]> = {
  domOverlay: overlayRoot ?? true,
  customSessionInit: OCCLUSION_WANTED && !XR_EMULATED && overlayRoot ? sessionInitWithDepth(overlayRoot) : undefined,
  emulate: XR_EMULATED ? { type: 'metaQuest3', inject: true, syntheticEnvironment: 'living_room' } : false,
  offerSession: false,
  hitTest: true,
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
}
const store = createXRStore(xrOptions)

/**
 * Starts AR. If the phone refuses the request itself (not something after it started), the same AR again
 * without depth, in the same tap (Chrome checks the tap, it does not use it up); depth is dropped for the tab
 * only once that second request works, so a phone that refuses AR for another reason keeps asking for it.
 */
async function enterAr() {
  const withDepth = xrOptions.customSessionInit
  try {
    return await store.enterAR()
  } catch (reason) {
    const name = reason instanceof Error ? reason.name : ''
    const refused = name === 'NotSupportedError' || (name === 'TypeError' && /requestSession/.test((reason as Error).message))
    if (!withDepth || !refused || store.getState().session) throw reason
    console.warn('[occlusion] AR refused with depth, retrying without', reason)
    xrOptions.customSessionInit = undefined
    try {
      const session = await store.enterAR()
      forgetOcclusion()
      return session
    } catch (again) {
      // Depth was not the cause.
      xrOptions.customSessionInit = withDepth
      throw again
    }
  }
}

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
 * Where the object is, as the phone estimates it from GPS and the compass: the organizer put it on
 * the map, so the participant does not place it. The AR session puts it there by itself, on the floor,
 * where it waits in the distance and grows as the participant walks up to it. Only an estimate: GPS is
 * a few metres off and the compass 10-15 degrees, and the screen says so.
 */
export type GeoAim = {
  /** Where the object lies from the participant now, in metres east and north (GPS); null without a position. */
  offset: { east: number; north: number } | null
  /**
   * True when the direction cannot be trusted (demo location, rough GPS, no compass, or the participant
   * asked for it): the object goes straight ahead of the phone, at the GPS distance.
   */
  ahead: boolean
  /** The compass heading now, read in the same frame as the phone's direction in the scene (null: no compass). */
  heading: { current: number | null }
  /** The object's place on the map: when the organizer moves it, it moves by as much in AR. */
  target: LatLng
}

/** The object is put at least this far, so there is a walk to see, and at most this far, so it stays in view. */
export const AUTO_PLACE_MIN_METERS = 3
export const AUTO_PLACE_MAX_METERS = 60

/** How the AR scene is turned against the compass: the camera's direction in the scene at a known compass heading. */
type Align = { sceneDegrees: number; heading: number }

/** A floor hit counts only facing up and at least this far below the phone: not a table, a stage edge or a wall. */
const FLOOR_BELOW_PHONE_METERS = 0.85

const toDegrees = (radians: number) => (radians * 180) / Math.PI
/** A direction on the floor of the AR scene, as a compass would read it: 0 = the scene's -Z, 90 = +X. */
const sceneAngle = (x: number, z: number) => toDegrees(Math.atan2(x, -z))

/** The fixed view follows the GPS distance up to this far; further away the object would be a dot. */
const FIXED_FAR_METERS = 30
/** How fast the fixed view follows a new distance (share per second): GPS jumps, the object glides. */
const FIXED_EASE_PER_SECOND = 2.5

/**
 * Puts the camera where a phone would be and aims it at an object of this size standing on the floor
 * in front: as far away as GPS says (small in the distance, growing while the participant walks up),
 * and never closer than the distance at which it shows whole in the lower middle of the screen.
 * It runs on every frame, so it also comes back after an AR session moved the camera.
 */
function Framing({ assetKey, distance }: { assetKey: string; distance: number | null }) {
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height))
  const { size } = getAssetInfo(assetKey)
  const shown = useRef<number | null>(null)
  const wantedRef = useRef(distance)
  useEffect(() => {
    wantedRef.current = distance
  })

  useFrame(({ camera }, delta) => {
    const halfVertical = Math.tan(toRadians(VIEW_VERTICAL_DEGREES / 2))
    const halfHorizontal = halfVertical * aspect
    // Seen from above, an object also shows part of its depth.
    const tall = size.height + size.depth * 0.5
    const sight = Math.max(size.width / (2 * halfHorizontal * MAX_WIDTH_SHARE), tall / (2 * halfVertical * MAX_HEIGHT_SHARE))
    const drop = EYE_HEIGHT - size.height / 2
    const closest = Math.max(1.3, Math.sqrt(Math.max(0, sight * sight - drop * drop)))
    const far = wantedRef.current
    const wanted = far === null ? closest : Math.max(closest, Math.min(FIXED_FAR_METERS, far))
    const from = shown.current ?? wanted
    const ahead = from + (wanted - from) * Math.min(1, delta * FIXED_EASE_PER_SECOND)
    shown.current = ahead
    const pitch = Math.atan2(drop, ahead) - Math.atan(LOW_ON_SCREEN * halfVertical)
    camera.position.set(0, EYE_HEIGHT, ahead)
    camera.rotation.set(-pitch, 0, 0)
  })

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
  /** The column of light over the placed object. It keeps one brightness: at 1 m it already veils the screen. */
  beam?: ReactNode
  onPhase?: (phase: FloorPhase) => void
  onObjectTap?: () => void
  /** How far the phone is from the object on the floor; null while it is not placed. */
  onReach?: (reach: Reach | null) => void
  /** Where GPS and the compass say the object is. Without it (no position) the participant places it with a tap. */
  aim?: GeoAim
  /** How the scene is turned against the compass, kept for the whole session (a new placement keeps it). */
  align: { current: Align | null }
  reducedMotion: boolean
  children: ReactNode
}

const posePoint = new Matrix4()
const poseForward = new Vector3()
const hitUp = new Vector3()
const lookDirection = new Vector3()

const bearingOf = (offset: { east: number; north: number }) => toDegrees(Math.atan2(offset.east, offset.north))

/**
 * Where the object goes in the AR scene: from the phone's place now, along the compass direction of
 * the GPS offset turned into the scene, as far as GPS says (kept between 3 and 60 m), on the floor.
 */
function placeByGps(aim: GeoAim, align: Align, camera: { getWorldPosition: (target: Vector3) => Vector3 }, floorY: number) {
  if (!aim.offset) return null
  camera.getWorldPosition(cameraPoint)
  const { east, north } = aim.offset
  const meters = Math.max(AUTO_PLACE_MIN_METERS, Math.min(AUTO_PLACE_MAX_METERS, Math.hypot(east, north)))
  const bearing = toDegrees(Math.atan2(east, north))
  const angle = toRadians(bearing - align.heading + align.sceneDegrees)
  const position = new Vector3(cameraPoint.x + meters * Math.sin(angle), floorY, cameraPoint.z - meters * Math.cos(angle))
  // The object's front faces the participant walking up to it.
  return { position, turn: Math.atan2(cameraPoint.x - position.x, cameraPoint.z - position.z) }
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

/** A flat arrow, pointing along +Y of its plane (-Z once laid on the floor): 0.6 m long before scaling. */
const ARROW_SHAPE = (() => {
  const shape = new Shape()
  shape.moveTo(0, 0.34)
  shape.lineTo(0.24, 0.06)
  shape.lineTo(0.085, 0.06)
  shape.lineTo(0.085, -0.26)
  shape.lineTo(-0.085, -0.26)
  shape.lineTo(-0.085, 0.06)
  shape.lineTo(-0.24, 0.06)
  shape.closePath()
  return shape
})()
const arrowEye = new Vector3()
const arrowLook = new Vector3()

/**
 * Further than 5 m in AR the object is not drawn (owner, 12 Dec): only this arrow, on the floor a
 * little ahead of the phone (where the middle of the screen meets the floor, 1.3-3 m away), turned
 * toward where the object stands. It shows the way, not the spot.
 */
function FloorArrow({ target, reducedMotion }: { target: Vector3; reducedMotion: boolean }) {
  const group = useRef<Group>(null)
  const paint = useRef<MeshBasicMaterial>(null)
  // The last direction the phone faced on the floor: kept while it points straight down.
  const facing = useRef(new Vector3(0, 0, -1))
  const camera = useThree((state) => state.camera)

  useFrame(({ clock }) => {
    const arrow = group.current
    if (!arrow) return
    camera.getWorldPosition(arrowEye)
    camera.getWorldDirection(arrowLook)
    const flat = Math.hypot(arrowLook.x, arrowLook.z)
    if (flat > 0.05) facing.current.set(arrowLook.x / flat, 0, arrowLook.z / flat)
    // Where the middle of the screen meets the floor (0.6-4.5 m); looking level, 4.5 m, low but above the
    // bottom buttons. Its size grows with the distance, so it reads the same on the screen.
    const drop = arrowEye.y - target.y
    const ahead = arrowLook.y < -0.15 ? (drop / -arrowLook.y) * flat : 4.5
    const meters = Math.max(0.6, Math.min(4.5, ahead))
    arrow.position.set(arrowEye.x + facing.current.x * meters, target.y + 0.02, arrowEye.z + facing.current.z * meters)
    arrow.scale.setScalar(0.47 * Math.max(1.3, meters))
    // Turned from the phone to the object, like a compass needle: steady while the phone sweeps.
    arrow.rotation.y = Math.atan2(-(target.x - arrowEye.x), -(target.z - arrowEye.z))
    if (paint.current) paint.current.opacity = reducedMotion ? 0.9 : 0.78 + 0.2 * Math.sin(clock.elapsedTime * 3)
  })

  return (
    <group ref={group}>
      {/* A guide, not a thing in the world: never hidden by the occlusion (no depth test). */}
      <mesh renderOrder={2} rotation-x={-Math.PI / 2}>
        <shapeGeometry args={[ARROW_SHAPE]} />
        <meshBasicMaterial color={RING_NEAR} depthTest={false} depthWrite={false} opacity={0.9} ref={paint} side={DoubleSide} transparent />
      </mesh>
    </group>
  )
}

/**
 * The floor mode's scene: a ring follows the floor the phone points at, a tap puts the object
 * there, and from then on a tap on the object asks to open it. The object stays where it was put
 * while the phone moves, because here the browser tracks the room.
 */
function FloorScene({ assetKey, beam, onPhase, onObjectTap, onReach, aim, align, reducedMotion, children }: FloorSceneProps) {
  const reticle = useRef<Group>(null)
  // Placed, but drawn only from 5 m: until then an arrow on the floor shows the way (see FloorArrow).
  const [revealed, setRevealed] = useState(false)
  const surfaceFound = useRef(false)
  const [hasSurface, setHasSurface] = useState(false)
  const [placed, setPlaced] = useState<{ position: Vector3; turn: number } | null>(null)
  const camera = useThree((state) => state.camera)
  const { size } = getAssetInfo(assetKey)
  const edgeRing = useRef<MeshBasicMaterial>(null)
  // The tap listener is registered once; it reads what is current through this.
  const live = useRef({ placed, camera, size, onObjectTap, aim })
  useEffect(() => {
    live.current = { placed, camera, size, onObjectTap, aim }
  })

  // With a compass: on the first frame with the phone's pose, the direction the camera faces in the
  // scene, paired with the compass heading of that same moment. Kept for the session, so later
  // placements agree with the first. (Straight-ahead placements set it when they place.)
  useFrame((_state, _delta, frame?: XRFrame) => {
    const now = live.current.aim
    if (align.current || !frame || !now || now.ahead || now.heading.current === null) return
    const space = store.getState().originReferenceSpace
    const pose = space ? frame.getViewerPose(space) : undefined
    if (!pose) return
    posePoint.fromArray(pose.transform.matrix)
    poseForward.set(0, 0, -1).transformDirection(posePoint)
    // Pointed straight at the floor or the sky, the phone's direction on the floor is unclear: wait.
    if (Math.hypot(poseForward.x, poseForward.z) < 0.25) return
    align.current = { sceneDegrees: sceneAngle(poseForward.x, poseForward.z), heading: now.heading.current }
  })

  // The organizer moved the object while it stands here: it moves in AR by as much as it moved on the
  // map, in the same direction (not by a fresh GPS reading, which would add the participant's GPS error).
  const targetLat = aim?.target.lat
  const targetLng = aim?.target.lng
  const lastTarget = useRef(aim?.target ?? null)
  useEffect(() => {
    const previous = lastTarget.current
    const next = live.current.aim?.target ?? null
    lastTarget.current = next
    const now = live.current
    if (!previous || !next || !now.placed || !align.current) return
    if (previous.lat === next.lat && previous.lng === next.lng) return
    const { east, north } = offsetMeters(previous, next)
    const meters = Math.hypot(east, north)
    const angle = toRadians(toDegrees(Math.atan2(east, north)) - align.current.heading + align.current.sceneDegrees)
    const position = now.placed.position.clone().add(new Vector3(meters * Math.sin(angle), 0, -meters * Math.cos(angle)))
    camera.getWorldPosition(cameraPoint)
    const moved = { position, turn: Math.atan2(cameraPoint.x - position.x, cameraPoint.z - position.z) }
    live.current = { ...now, placed: moved }
    setPlaced(moved)
  }, [targetLat, targetLng, align, camera])

  // What the screen was last told, so React hears only about flips and 0.2 m steps.
  const shown = useRef<Reach | null>(null)
  // The object's middle while it is drawn, for the occlusion check ("something is in front of it").
  const middle = useRef<Vector3 | null>(null)
  const middlePoint = useRef(new Vector3())

  const tellReach = useRef(onReach)
  useEffect(() => {
    tellReach.current = onReach
  })
  // Not on the floor (yet, or any more): nothing is measured.
  useEffect(() => {
    if (placed) return
    shown.current = null
    setRevealed(false)
    tellReach.current?.(null)
  }, [placed])
  useEffect(() => () => tellReach.current?.(null), [])

  // Each AR frame: the phone's position (the camera follows the viewer pose) against the object's
  // foot, on the floor plane. A few multiplications; React is told only when the answer changes.
  useFrame(() => {
    const object = live.current.placed
    if (!object) {
      middle.current = null
      return
    }
    camera.getWorldPosition(viewerPoint)
    const distance = floorDistance(viewerPoint, object.position)
    const near = nextNear(distance, shown.current?.near ?? false)
    const reach = { distance, near, revealed: nextRevealed(distance, shown.current?.revealed ?? false) }
    middle.current = reach.revealed ? middlePoint.current.copy(object.position).setY(object.position.y + live.current.size.height / 2) : null
    if (worthTelling(reach, shown.current)) {
      if (reach.revealed !== shown.current?.revealed) setRevealed(reach.revealed)
      if (near !== shown.current?.near) {
        edgeRing.current?.color.set(near ? RING_NEAR : RING_FAR)
        if (edgeRing.current) edgeRing.current.opacity = near ? 0.75 : 0.3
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
      if (found) {
        // Only the real floor places the object: a surface facing up, well below the phone.
        live.current.camera.getWorldPosition(cameraPoint)
        const facesUp = hitUp.set(0, 1, 0).applyQuaternion(group.quaternion).y > 0.9
        if (facesUp && cameraPoint.y - group.position.y >= FLOOR_BELOW_PHONE_METERS) placeByItself(group.position.y)
      }
    },
    'viewer',
    'plane',
  )

  // The floor is known: the object is put where GPS and the compass say, with no tap. Only the floor's
  // height comes from the hit; the place comes from the map.
  const placeByItself = (floorY: number) => {
    const now = live.current
    if (now.placed || !now.aim?.offset) return
    if (now.aim.ahead || now.aim.heading.current === null) {
      // Straight ahead of where the phone looks now, at the GPS distance.
      now.camera.getWorldDirection(lookDirection)
      if (Math.hypot(lookDirection.x, lookDirection.z) < 0.25) return
      align.current = { sceneDegrees: sceneAngle(lookDirection.x, lookDirection.z), heading: bearingOf(now.aim.offset) }
    }
    if (!align.current) return
    const next = placeByGps(now.aim, align.current, now.camera, floorY)
    if (!next) return
    live.current = { ...now, placed: next }
    // Within 5 m already: drawn from the first frame, without the arrow flashing once.
    setRevealed(floorDistance(cameraPoint, next.position) <= REVEAL_METERS)
    setPlaced(next)
  }

  // Development emulator only: until its room answers the ray, a floor point 2.6 m ahead stands in, to
  // try placing, walking up and the 2 m rule on a desktop. Never in a build.
  useFrame(() => {
    if (!XR_EMULATED || !reticle.current) return
    if (!surfaceFound.current) {
      reticle.current.position.set(0, 0, -2.6)
      surfaceFound.current = true
      setHasSurface(true)
    }
    placeByItself(reticle.current.position.y)
  })

  useXRInputSourceEvent(
    'all',
    'select',
    (event) => {
      const now = live.current
      if (now.placed) {
        // Not drawn yet (further than 5 m): there is nothing to tap.
        if (shown.current?.revealed && tapHits(event, now.placed.position, now.size)) now.onObjectTap?.()
        return
      }
      // With a position the object places itself; a tap places it only when there is none.
      if (now.aim?.offset) return
      const group = reticle.current
      if (!group || !surfaceFound.current) return
      const position = group.position.clone()
      // The object's front faces the person who placed it.
      now.camera.getWorldPosition(cameraPoint)
      const next = { position, turn: Math.atan2(cameraPoint.x - position.x, cameraPoint.z - position.z) }
      live.current = { ...now, placed: next }
      setRevealed(floorDistance(cameraPoint, next.position) <= REVEAL_METERS)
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
        // Kept mounted while hidden, so it does not load again or restart when it shows.
        <group position={placed.position} rotation-y={placed.turn} visible={revealed}>
          <ReachRing edge={edgeRing} />
          {children}
          {beam}
        </group>
      )}
      {placed && !revealed && <FloorArrow reducedMotion={reducedMotion} target={placed.position} />}
      {OCCLUSION_WANTED && <DepthOcclusion target={middle} />}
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
  /** Floor mode: where GPS and the compass put the object, so it places itself. */
  aim?: GeoAim
  /** Fixed view: false keeps it empty (the object is not in reach yet; the canvas waits only for AR). */
  showFixed?: boolean
  /** Fixed view: the GPS distance, so the object stands small far away and grows on the way. */
  distance?: number | null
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
  aim,
  showFixed = true,
  distance = null,
}: ObjectStageProps) {
  // The scene's turn against the compass belongs to one AR session: a new session measures it again.
  const align = useRef<Align | null>(null)
  useEffect(
    () =>
      store.subscribe((state, previous) => {
        if (state.session !== previous.session) align.current = null
      }),
    [],
  )

  useEffect(() => {
    if (!onFloorApi) return
    onFloorApi({
      enter: () => enterAr(),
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
  // One brightness, also in reach: brighter right when the player has to tap would only veil the object.
  const beam = (
    <LightBeam
      color={kind === 'npc' ? COLORS.violet : kind === 'collectible' ? COLORS.gold : COLORS.lime}
      intensity={1}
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
      camera={{ fov: VIEW_VERTICAL_DEGREES, near: 0.05, far: 150 }}
      // Nothing to draw outside AR while the object is not in reach: no frames then (AR frames still run).
      frameloop={showFixed ? 'always' : 'demand'}
      dpr={[1, 1.5]}
      // Transparent, so the camera picture underneath stays visible. No background is ever set.
      gl={{ alpha: true, antialias: true }}
      style={{ pointerEvents: 'none' }}
    >
      <XR store={store}>
        <ModelLights />
        <IfInSessionMode deny="immersive-ar">
          {showFixed && (
            <>
              <Framing assetKey={assetKey} distance={distance} />
              {model}
            </>
          )}
        </IfInSessionMode>
        <IfInSessionMode allow="immersive-ar">
          <FloorScene
            aim={aim}
            align={align}
            assetKey={assetKey}
            beam={beam}
            key={placement}
            onObjectTap={onObjectTap}
            onPhase={onFloorPhase}
            onReach={onReach}
            reducedMotion={reducedMotion}
          >
            {model}
          </FloorScene>
        </IfInSessionMode>
      </XR>
    </Canvas>
  )
}

// The camera screen re-renders often (position, compass); the 3D view only when its own props change.
export default memo(ObjectStage)
