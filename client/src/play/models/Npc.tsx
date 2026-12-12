import { useFrame, useLoader } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  type Bone,
  Box3,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  LoopRepeat,
  Mesh,
  type Object3D,
  type SkinnedMesh,
  TorusGeometry,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { BlobShadow } from './BlobShadow'
import { MAX_FRAME_SECONDS, mergeParts } from './geometry'
import {
  baristaApron,
  baristaCap,
  explorerBackpack,
  explorerHat,
  type FittedPart,
  trianglesOf,
} from './npcAccessories'
import { configureNpcLoader, NPC_MODEL_URL } from './npcModel'
import { MATERIALS } from './palette'

export type NpcState = 'idle' | 'talk' | 'wave' | 'cheer'
/**
 * What the NPC wears, in violet, built in code on the model of the file:
 * `headphones` the DJ · `backpack` the explorer (a brimmed hat, a backpack with a bedroll and shoulder straps)
 * · `apron` the barista (a folded cap and an apron with a pocket).
 */
export type NpcAccessory = 'headphones' | 'backpack' | 'apron' | 'none'
/** A world position, or 'camera' to keep facing the player without any React update per frame. */
export type NpcLookAt = readonly [number, number, number] | 'camera'

export interface NpcProps {
  /** Loops while it stays set. Comes from the game state, never from a local tap. */
  state?: NpcState
  /** What to face. The NPC turns around the vertical axis only, at a limited speed. */
  lookAt?: NpcLookAt
  accessory?: NpcAccessory
  shadow?: boolean
}

/** Floor to the top of the head; the headphone band adds a few centimetres. */
const HEAD_HEIGHT = 1.2
/** The file is 4.44 units tall to the top of the head, and its soles sit 0.02 units under its origin. */
const SCALE = HEAD_HEIGHT / 4.44
const SOLE_OFFSET = 0.0203 * SCALE
const FADE_SECONDS = 0.25
const TURN_SPEED = 2.5 // radians per second

/** The states the game uses, mapped on the clips the file has (it has no "talk" or "cheer" clip). */
const CLIPS: Record<NpcState, { clip: string; timeScale: number }> = {
  idle: { clip: 'Idle', timeScale: 1 },
  talk: { clip: 'Yes', timeScale: 0.8 },
  wave: { clip: 'Wave', timeScale: 1 },
  cheer: { clip: 'Jump', timeScale: 1 },
}

/** The expression of the file used for the eyes, and how far it is applied in each state. */
const EYES_MORPH = 'Surprised'
const EYES: Record<NpcState, number> = { idle: 0.1, talk: 0.3, wave: 0.4, cheer: 0.6 }
/** While talking the eyes pulse, like the level meter of a mixing desk. */
const TALK_PULSE = { amount: 0.28, perSecond: 3 }

let headphoneParts: { band: BufferGeometry; cups: BufferGeometry } | undefined

/**
 * Headphones for a head that is 2 wide (x: -1..1), with z up and the face towards -y.
 * The band is half a ring of radius 1 from ear to ear; it is stretched to the height of the head when fitted.
 */
function getHeadphones(): { band: BufferGeometry; cups: BufferGeometry } {
  if (!headphoneParts) {
    headphoneParts = {
      band: new TorusGeometry(1, 0.09, 5, 10, Math.PI).rotateX(Math.PI / 2),
      cups: mergeParts([
        new CylinderGeometry(0.36, 0.36, 0.26, 8).rotateZ(Math.PI / 2).translate(1.14, 0, 0),
        new CylinderGeometry(0.36, 0.36, 0.26, 8).rotateZ(Math.PI / 2).translate(-1.14, 0, 0),
      ]),
    }
  }
  return headphoneParts
}

/** The furthest the eyes are ever opened (cheer, or the peak of the talking pulse): the eyebrows are then highest. */
const EYES_MAX = Math.max(...Object.values(EYES), EYES.talk + TALK_PULSE.amount)

interface FittedParts {
  head: FittedPart
  torso?: FittedPart
}

/** Fitted to the surfaces of the file once per loaded file and accessory; every NPC shares the geometry. */
const fittedCache = new WeakMap<Object3D, Map<NpcAccessory, FittedParts>>()

function getFittedParts(
  scene: Object3D,
  accessory: 'backpack' | 'apron',
  head: Object3D,
  face: Mesh,
  torso: Object3D | undefined,
): FittedParts {
  let byAccessory = fittedCache.get(scene)
  if (!byAccessory) {
    byAccessory = new Map()
    fittedCache.set(scene, byAccessory)
  }
  let parts = byAccessory.get(accessory)
  if (!parts) {
    const meshes = (group: Object3D, keep: (mesh: Mesh) => boolean = () => true): Mesh[] =>
      group.children.filter((child): child is Mesh => child instanceof Mesh && keep(child))
    const shell = trianglesOf(meshes(head, (mesh) => mesh !== face))
    const torsoShell = torso ? trianglesOf(meshes(torso)) : undefined
    if (accessory === 'backpack') {
      const faceAtRest = trianglesOf([face])
      const faceRaised = trianglesOf([face], { name: EYES_MORPH, amount: EYES_MAX })
      parts = {
        head: explorerHat(shell, [...faceAtRest, ...faceRaised]),
        torso: torsoShell && explorerBackpack(torsoShell),
      }
    } else {
      parts = { head: baristaCap(shell), torso: torsoShell && baristaApron(torsoShell) }
    }
    byAccessory.set(accessory, parts)
  }
  return parts
}

/** Puts a fitted accessory on a part of the model: the violet pieces and the dark details. */
function wear(part: Object3D, fitted: FittedPart): void {
  part.add(new Mesh(fitted.violet, MATERIALS.violet))
  if (fitted.dark) part.add(new Mesh(fitted.dark, MATERIALS.graphiteDark))
}

interface Rig {
  root: Object3D
  mixer: AnimationMixer
  actions: Record<NpcState, AnimationAction>
  /** The parts of the head that carry the facial expressions of the file. */
  faces: Mesh[]
}

function buildRig(scene: Object3D, clips: AnimationClip[], accessory: NpcAccessory): Rig {
  // Skinned hands: a plain clone would keep pointing at the bones of the original.
  const root = cloneSkinned(scene)
  root.scale.setScalar(SCALE)
  root.position.y = SOLE_OFFSET

  // Recolour into the palette: panels in light graphite, joints in dark graphite, the eyes are the lime detail.
  let face: Mesh | undefined
  let torso: Object3D | undefined
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    // The box of a skinned mesh is taken once, in the first pose: a raised hand would be culled at the screen edge.
    if ((object as SkinnedMesh).isSkinnedMesh) object.frustumCulled = false
    // The torso of the file is a group of rigid meshes (not a bone): the explorer's and the barista's clothes go on it.
    else if (object.parent && !(object.parent as Bone).isBone && object.parent.name.startsWith('Torso')) torso = object.parent
    const name = (object.material as { name?: string }).name
    if (name === 'Black') {
      object.material = MATERIALS.lime
      face = object
    } else if (name === 'Grey') {
      object.material = MATERIALS.graphiteDark
    } else {
      object.material = MATERIALS.graphiteLight
    }
  })

  // The accessory is ours, built in code and fitted to the head of the file.
  const head = face?.parent
  if (accessory === 'headphones' && head) {
    const bounds = new Box3()
    const part = new Box3()
    for (const child of head.children) {
      if (!(child instanceof Mesh)) continue
      if (!child.geometry.boundingBox) child.geometry.computeBoundingBox()
      bounds.union(part.copy(child.geometry.boundingBox!))
    }
    const size = bounds.getSize(new Vector3())
    const centre = bounds.getCenter(new Vector3())
    const parts = getHeadphones()
    const band = new Mesh(parts.band, MATERIALS.violet)
    band.scale.set(1.1, 1, (size.z / size.x) * 1.14)
    // A little behind the middle of the head, clear of the eyebrows.
    band.position.y = 0.18
    const headphones = new Group()
    headphones.add(band, new Mesh(parts.cups, MATERIALS.violet))
    headphones.position.copy(centre)
    headphones.scale.setScalar(size.x / 2)
    head.add(headphones)
  } else if ((accessory === 'backpack' || accessory === 'apron') && head && face) {
    const parts = getFittedParts(scene, accessory, head, face, torso)
    wear(head, parts.head)
    if (torso && parts.torso) wear(torso, parts.torso)
  }

  const mixer = new AnimationMixer(root)
  const action = (state: NpcState): AnimationAction => {
    const wanted = CLIPS[state]
    const clip = clips.find((candidate) => candidate.name === wanted.clip) ?? clips[0]
    const result = mixer.clipAction(clip)
    result.setLoop(LoopRepeat, Infinity)
    result.timeScale = wanted.timeScale
    return result
  }
  return {
    root,
    mixer,
    actions: { idle: action('idle'), talk: action('talk'), wave: action('wave'), cheer: action('cheer') },
    faces: (head?.children ?? []).filter(
      (child): child is Mesh => child instanceof Mesh && child.morphTargetDictionary?.[EYES_MORPH] !== undefined,
    ),
  }
}

/** Applies the eye expression of the file to every part of the head, by `amount` (0..1). */
function openEyes(faces: Mesh[], amount: number): void {
  for (const face of faces) {
    const index = face.morphTargetDictionary?.[EYES_MORPH]
    if (index !== undefined && face.morphTargetInfluences) face.morphTargetInfluences[index] = amount
  }
}

const target = new Vector3()

/**
 * The Game Master NPC. It holds no game state and listens to no taps.
 * It loads a file, so it suspends: `AssetModel` wraps it in its own Suspense and error boundary.
 */
export function Npc({ state = 'idle', lookAt, accessory = 'headphones', shadow = true }: NpcProps) {
  const gltf = useLoader(GLTFLoader, NPC_MODEL_URL, configureNpcLoader)
  const rig = useMemo(() => buildRig(gltf.scene, gltf.animations, accessory), [gltf, accessory])
  const turn = useRef<Group>(null)
  // What moves: the state now playing, how far the eyes are opened (0..1), the clock and the heading.
  const motionRef = useRef<{ playing: NpcState | null; eyes: number; time: number; yaw: number }>({
    playing: null,
    eyes: EYES.idle,
    time: 0,
    yaw: 0,
  })

  useLayoutEffect(
    () => () => {
      rig.mixer.stopAllAction()
      motionRef.current.playing = null
    },
    [rig],
  )

  // Cross-fade to the new state; the very first state starts at full weight, so there is no T-pose frame.
  useLayoutEffect(() => {
    const motion = motionRef.current
    if (motion.playing === state) return
    const next = rig.actions[state]
    const previous = motion.playing ? rig.actions[motion.playing] : null
    next.reset().play()
    if (previous && previous !== next) {
      next.fadeIn(FADE_SECONDS)
      previous.fadeOut(FADE_SECONDS)
    }
    motion.playing = state
    rig.mixer.update(0)
  }, [rig, state])

  useFrame((three, delta) => {
    const motion = motionRef.current
    const step = Math.min(delta, MAX_FRAME_SECONDS)
    rig.mixer.update(step)

    // The face follows the state, eased over about the same quarter second as the body.
    motion.time += step
    const pulse = state === 'talk' ? Math.sin(motion.time * Math.PI * 2 * TALK_PULSE.perSecond) * TALK_PULSE.amount : 0
    motion.eyes += (EYES[state] + pulse - motion.eyes) * Math.min(1, step * 14)
    openEyes(rig.faces, motion.eyes)

    const group = turn.current
    if (!group || !group.parent || !lookAt) return
    if (lookAt === 'camera') three.camera.getWorldPosition(target)
    else target.set(lookAt[0], lookAt[1], lookAt[2])
    group.parent.worldToLocal(target)
    if (Math.hypot(target.x, target.z) < 0.05) return
    const difference = Math.atan2(target.x, target.z) - motion.yaw
    const shortest = Math.atan2(Math.sin(difference), Math.cos(difference))
    const limit = TURN_SPEED * step
    motion.yaw += Math.min(limit, Math.max(-limit, shortest))
    group.rotation.y = motion.yaw
  })

  return (
    <group dispose={null}>
      {shadow && <BlobShadow radius={0.42} />}
      <group ref={turn}>
        <primitive object={rig.root} />
      </group>
    </group>
  )
}
