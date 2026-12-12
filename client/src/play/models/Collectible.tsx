import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { type BufferGeometry, CylinderGeometry, type Group, LatheGeometry, Vector2 } from 'three'
import { BlobShadow } from './BlobShadow'
import { MAX_FRAME_SECONDS, mergeParts } from './geometry'
import { MATERIALS } from './palette'

/** Kinds that exist today. `emerald`, `diamond` and `crown` are P1 and still show the fallback object. */
export type CollectibleKind = 'coin_bundle'

export interface CollectibleProps {
  kind: CollectibleKind
  shadow?: boolean
}

// Metres. Coins: twelve-sided, 0.14 across, 0.02 thick.
const COIN_RADIUS = 0.07
const COIN_THICKNESS = 0.02
const COIN_SIDES = 12
const STACK_COUNT = 6
const HOVER = 0.12
const BOB_AMPLITUDE = 0.03
const BOB_PERIOD = 2
const SPIN_SPEED = 0.7 // radians per second

interface Parts {
  gold: BufferGeometry
  goldDeep: BufferGeometry
}

let coinParts: Parts | undefined

function getCoinParts(): Parts {
  if (coinParts) return coinParts

  const coin = (): BufferGeometry => new CylinderGeometry(COIN_RADIUS, COIN_RADIUS, COIN_THICKNESS, COIN_SIDES)
  // The raised ring on a coin face, lying on the plane y = 0 and rising upwards.
  const ring = (): BufferGeometry =>
    new LatheGeometry(
      [new Vector2(0.036, 0), new Vector2(0.036, 0.004), new Vector2(0.052, 0.004), new Vector2(0.052, 0)],
      COIN_SIDES,
    )

  // The whole bundle is shifted left, so stack + leaning coin are centred on the origin.
  const stackX = -0.03
  const gold: BufferGeometry[] = []
  const goldDeep: BufferGeometry[] = []

  // A fixed pattern of small offsets: the stack looks hand-made and the same in every capture.
  const offsets: [number, number, number][] = [
    [0, 0, 0],
    [0.007, -0.004, 0.4],
    [-0.005, 0.006, 0.15],
    [0.004, 0.005, 0.7],
    [-0.007, -0.003, 0.3],
    [0.003, -0.006, 0.55],
  ]
  offsets.forEach(([dx, dz, turn], index) => {
    const piece = coin()
      .rotateY(turn)
      .translate(stackX + dx, COIN_THICKNESS / 2 + index * COIN_THICKNESS, dz)
    // Two tones, so the coins of the stack read as separate coins; the top one is the bright gold.
    ;(index % 2 === 1 ? gold : goldDeep).push(piece)
  })
  const [topX, topZ] = offsets[STACK_COUNT - 1]
  const stackHeight = STACK_COUNT * COIN_THICKNESS
  goldDeep.push(ring().translate(stackX + topX, stackHeight, topZ))

  // One coin on its edge, leaning against the stack.
  const lean = 0.31 // radians from vertical
  const footX = stackX + COIN_RADIUS + stackHeight * Math.tan(lean) + COIN_THICKNESS / 2 / Math.cos(lean) + 0.004
  // Faces to ±X (standing on its edge), then tipped towards the stack around its foot.
  const stand = (piece: BufferGeometry): BufferGeometry =>
    piece
      .rotateZ(Math.PI / 2)
      .translate(0, COIN_RADIUS, 0)
      .rotateZ(lean)
      .translate(footX, 0, 0.004)
  gold.push(stand(coin()))
  goldDeep.push(
    stand(ring().translate(0, COIN_THICKNESS / 2, 0)),
    stand(ring().rotateX(Math.PI).translate(0, -COIN_THICKNESS / 2, 0)),
  )

  coinParts = { gold: mergeParts(gold), goldDeep: mergeParts(goldDeep) }
  return coinParts
}

/** A collectible floating above its spot: it bobs and turns slowly. Driven by time only, no taps. */
export function Collectible({ shadow = true }: CollectibleProps) {
  const geometry = getCoinParts()
  const float = useRef<Group>(null)
  const time = useRef(0)

  const pose = (): void => {
    if (!float.current) return
    float.current.position.y = HOVER + Math.sin((time.current / BOB_PERIOD) * Math.PI * 2) * BOB_AMPLITUDE
    float.current.rotation.y = time.current * SPIN_SPEED
  }

  useLayoutEffect(pose)

  useFrame((_, delta) => {
    time.current += Math.min(delta, MAX_FRAME_SECONDS)
    pose()
  })

  return (
    <group dispose={null}>
      {shadow && <BlobShadow radius={0.17} />}
      <group ref={float}>
        <mesh geometry={geometry.gold} material={MATERIALS.gold} />
        <mesh geometry={geometry.goldDeep} material={MATERIALS.goldDeep} />
      </group>
    </group>
  )
}
