import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Group } from 'three'
import type { AvatarLook } from '@/play/avatar/avatar'
import { AvatarModel } from '@/play/models/avatar/AvatarModel'
import { AVATAR_CAMERA } from '@/play/models/avatar/avatarParts'
import { ModelLights } from '@/play/models/ModelLights'

/** How far the avatar can be turned to each side, in radians. */
const MAX_TURN = 0.9

/** Points the camera at the middle of the bust, as the model's own preview does. */
function Aim() {
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    const [x, y, z] = AVATAR_CAMERA.preview.target
    camera.lookAt(x, y, z)
  }, [camera])
  return null
}

/**
 * The 3D avatar on the editor's stage: one small canvas, the model's own camera and lights, and a
 * sideways drag that turns it. Loaded lazily, so three.js stays out of the first screen; the canvas
 * and its WebGL context go away when the editor closes.
 */
export default function AvatarStage3d({ look }: { look: AvatarLook }) {
  const turn = useRef<Group>(null)
  const drag = useRef<{ x: number; from: number } | null>(null)

  function start(event: ReactPointerEvent<HTMLDivElement>) {
    drag.current = { x: event.clientX, from: turn.current?.rotation.y ?? 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current || !turn.current) return
    const next = drag.current.from + (event.clientX - drag.current.x) * 0.012
    turn.current.rotation.y = Math.max(-MAX_TURN, Math.min(MAX_TURN, next))
  }

  function end() {
    drag.current = null
  }

  const { fov, position } = AVATAR_CAMERA.preview
  return (
    <div
      className="aspect-square h-full max-w-full min-w-0 cursor-grab touch-pan-y active:cursor-grabbing"
      onPointerCancel={end}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
    >
      <Canvas camera={{ fov, position: [position[0], position[1], position[2]] }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }}>
        <Aim />
        <ModelLights />
        <group ref={turn}>
          <AvatarModel
            accessory={look.accessory}
            hair={look.hair}
            hairColor={look.hairColor}
            outfit={look.outfit}
            outfitColor={look.outfitColor}
            skinColor={look.skinColor}
          />
        </group>
      </Canvas>
    </div>
  )
}
