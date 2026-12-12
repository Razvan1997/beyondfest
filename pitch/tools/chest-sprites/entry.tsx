// The film's chest sprites: the REAL AR chest (Chest.tsx, starter variant, the app's own lights), on a transparent
// background, from one fixed camera, with the lid set to an exact angle. window.__shot(deg) returns a PNG data URL.
// Translucent parts (the beam, the glowing floor) are hidden: the film draws its own light.
import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { type Group, type Material, type Mesh, PerspectiveCamera, Vector3 } from 'three'
import { Chest } from '@/play/models/Chest'
import { ModelLights } from '@/play/models/ModelLights'

const SIZE = 1024
const YAW = (14 * Math.PI) / 180
const PITCH = (13 * Math.PI) / 180
const TARGET = new Vector3(0, 0.3, 0)
const DIST = 2.75
const shared = { angle: 0 }

const camera = new PerspectiveCamera(24, 1, 0.1, 50)
camera.position.copy(TARGET).add(new Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH)).multiplyScalar(DIST))
camera.lookAt(TARGET)
camera.updateProjectionMatrix()
camera.updateMatrixWorld()

function Scene() {
  const root = useRef<Group>(null)
  useFrame(({ gl, scene }) => {
    const r = root.current
    if (!r) return
    r.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh) {
        const mats: Material[] = Array.isArray(m.material) ? m.material : [m.material]
        if (mats.some((x) => x.transparent)) m.visible = false
      }
      // the lid group sits on the hinge line: y = body height (0.22), z = minus half the depth
      if ((o as Group).isGroup && Math.abs(o.position.y - 0.22) < 1e-3 && o.position.z < -0.01) o.rotation.x = -shared.angle
    })
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
  }, 1)
  return (
    <>
      <ModelLights />
      <group ref={root}>
        <Chest open={false} shadow={false} />
      </group>
    </>
  )
}

declare global {
  interface Window {
    __shot?: (deg: number) => string
  }
}

window.__shot = (deg: number) => {
  shared.angle = (deg * Math.PI) / 180
  advance(0)
  advance(0)
  return (document.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png')
}

createRoot(document.getElementById('root')!).render(
  <Canvas frameloop="never" dpr={1} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }} style={{ width: SIZE, height: SIZE, display: 'block' }}>
    <Scene />
  </Canvas>,
)
