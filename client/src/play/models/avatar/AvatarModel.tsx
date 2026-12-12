import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { MAX_FRAME_SECONDS } from '../geometry'
import { avatarPieces } from './avatarParts'

/**
 * The festival-goer's avatar: a low-poly bust (from the waist up), procedural, no files.
 *
 * Space: metres, facing +Z, centred on the origin. The body alone is 0.46 wide (x), 0.64 high
 * (y from -0.31 at the waist to 0.325 at the top of the head) and 0.25 deep. With any hair and accessory
 * it stays, at rest, inside AVATAR_BOUNDS (avatarParts.ts): x -0.24 .. 0.24, y -0.32 .. 0.41, z -0.20 .. 0.20.
 *
 * Camera for a square preview (AVATAR_CAMERA.preview in avatarParts.ts): perspective, fov 30,
 * position [0, 0.06, 1.5], looking at [0, 0.03, 0]. Head and shoulders only, for small pictures
 * (AVATAR_CAMERA.portrait): fov 30, position [0, 0.2, 1.0], looking at [0, 0.15, 0].
 * Light it with <ModelLights />, like the AR models; it is tuned for those two lights.
 *
 * Keys the server knows (anything else falls back to the first of its list, without an error):
 *   hair       short, long, curly, bun, mohawk, bald
 *   outfit     tshirt, hoodie, tanktop, jacket
 *   accessory  none, sunglasses, cap, headphones, flower_crown, glow_necklace
 * Colours are CSS hex text (#rgb or #rrggbb); anything else falls back to a default colour.
 *
 * One body, one face, one pose. Two rules between options: under a cap, the hair that would stick
 * out of it is left out; under headphones, curly hair loses the two curls over the ears.
 * The idle motion is a slow sway of the whole bust; `animate={false}` holds it still.
 * The geometry and the materials come from avatarParts.ts, shared with the portrait renderer.
 */
export interface AvatarModelProps {
  skinColor: string
  hair: string
  hairColor: string
  outfit: string
  outfitColor: string
  accessory: string
  /** The idle sway. Default true. */
  animate?: boolean
}

/** The idle pose at a moment: a slow look left and right, a lean, a breath. At 0 it is the neutral pose. */
function applyIdle(target: Group, seconds: number): void {
  target.rotation.y = Math.sin(seconds * 0.9) * 0.14
  target.rotation.z = Math.sin(seconds * 0.6) * 0.02
  target.position.y = Math.sin(seconds * 1.8) * 0.004
}

export function AvatarModel({
  skinColor,
  hair,
  hairColor,
  outfit,
  outfitColor,
  accessory,
  animate = true,
}: AvatarModelProps) {
  const pieces = useMemo(
    () => avatarPieces({ skinColor, hair, hairColor, outfit, outfitColor, accessory }),
    [skinColor, hair, hairColor, outfit, outfitColor, accessory],
  )
  const root = useRef<Group>(null)
  const seconds = useRef(0)

  // Still means the neutral pose, also when the sway is switched off half way.
  useLayoutEffect(() => {
    if (animate || !root.current) return
    seconds.current = 0
    applyIdle(root.current, 0)
  }, [animate])

  useFrame((_, delta) => {
    if (!animate || !root.current) return
    seconds.current += Math.min(delta, MAX_FRAME_SECONDS)
    applyIdle(root.current, seconds.current)
  })

  return (
    // The geometry and the materials are shared between avatars: never disposed with one of them.
    <group ref={root} dispose={null}>
      {pieces.map((piece, index) => (
        <mesh key={index} geometry={piece.geometry} material={piece.material} />
      ))}
    </group>
  )
}
