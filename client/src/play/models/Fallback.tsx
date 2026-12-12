import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { BufferGeometry, Group } from 'three'
import { BlobShadow } from './BlobShadow'
import { box, chamferBox, MAX_FRAME_SECONDS, mergeParts } from './geometry'
import { MATERIALS } from './palette'
import { FALLBACK_SIZE } from './sizes'

const SIZE = FALLBACK_SIZE.width
const HOVER = FALLBACK_SIZE.height - SIZE
const BAR = 0.016
const SPIN_SPEED = 0.6 // radians per second

interface Parts {
  cube: BufferGeometry
  edges: BufferGeometry
}

let parts: Parts | undefined

function getParts(): Parts {
  if (!parts) {
    // One lime bar along each of the twelve edges: bars, not 1 px lines, so they show on a phone.
    const edge = SIZE / 2 - BAR / 2 + 0.002
    const length = SIZE + 0.004
    const bars: BufferGeometry[] = []
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        bars.push(box(length, BAR, BAR).translate(0, a * edge, b * edge))
        bars.push(box(BAR, length, BAR).translate(a * edge, 0, b * edge))
        bars.push(box(BAR, BAR, length).translate(a * edge, b * edge, 0))
      }
    }
    parts = { cube: chamferBox(SIZE, SIZE, SIZE, 0.012), edges: mergeParts(bars) }
  }
  return parts
}

/** The safe object shown for any asset key the client does not know. Never throws. */
export function Fallback({ shadow = true }: { shadow?: boolean }) {
  const spin = useRef<Group>(null)
  const geometry = getParts()

  useFrame((_, delta) => {
    if (spin.current) spin.current.rotation.y += Math.min(delta, MAX_FRAME_SECONDS) * SPIN_SPEED
  })

  return (
    <group dispose={null}>
      {shadow && <BlobShadow radius={0.2} />}
      <group ref={spin} position-y={HOVER + SIZE / 2} rotation-y={0.5}>
        <mesh geometry={geometry.cube} material={MATERIALS.graphite} />
        <mesh geometry={geometry.edges} material={MATERIALS.lime} />
      </group>
    </group>
  )
}
