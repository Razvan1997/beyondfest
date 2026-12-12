// The organizers film's map sprites: the REAL landmarks (Landmark.tsx), the REAL rare chest (Chest.tsx, lid open)
// and the REAL light beam (LightBeam.tsx, normal blending), each alone on a transparent background, seen from
// the film's map camera (front, 34 degrees down). window.__shot(subject) returns a PNG data URL.
// Served by serve.mjs with CHEST_ENTRY=entry-map.tsx.
import { advance, Canvas, useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { type Group, PerspectiveCamera, Vector3 } from 'three'
import { Chest } from '@/play/models/Chest'
import { Landmark } from '@/play/models/Landmark'
import { LightBeam } from '@/play/models/LightBeam'
import { ModelLights } from '@/play/models/ModelLights'

const SIZE = 1024
const PITCH = (34 * Math.PI) / 180
type Subject = 'stage' | 'sponsor_stand' | 'prize_stand' | 'chest' | 'beam'
const FRAME: Record<Subject, { target: number; dist: number }> = {
  stage: { target: 0.45, dist: 4.2 },
  sponsor_stand: { target: 0.55, dist: 4.2 },
  prize_stand: { target: 0.55, dist: 4.2 },
  chest: { target: 0.3, dist: 4.2 },
  beam: { target: 1.6, dist: 14 },
}
const shared: { subject: Subject } = { subject: 'stage' }
const camera = new PerspectiveCamera(24, 1, 0.1, 80)

function Scene() {
  const groups = useRef<Partial<Record<Subject, Group | null>>>({})
  useFrame(({ gl, scene }) => {
    const f = FRAME[shared.subject]
    const target = new Vector3(0, f.target, 0)
    camera.position.copy(target).add(new Vector3(0, Math.sin(PITCH), Math.cos(PITCH)).multiplyScalar(f.dist))
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    for (const [k, g] of Object.entries(groups.current)) if (g) g.visible = k === shared.subject
    const chest = groups.current.chest
    // open lid: the lid group sits on the hinge line (y = 0.22, z < 0)
    chest?.traverse((o) => {
      if ((o as Group).isGroup && Math.abs(o.position.y - 0.22) < 1e-3 && o.position.z < -0.01) o.rotation.x = -(100 * Math.PI) / 180
    })
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
  }, 1)
  return (
    <>
      <ModelLights />
      <group ref={(g) => { groups.current.stage = g }}><Landmark kind="stage" animate={false} shadow={false} /></group>
      <group ref={(g) => { groups.current.sponsor_stand = g }}><Landmark kind="sponsor_stand" animate={false} shadow={false} /></group>
      <group ref={(g) => { groups.current.prize_stand = g }}><Landmark kind="prize_stand" animate={false} shadow={false} /></group>
      <group ref={(g) => { groups.current.chest = g }}><Chest variant="rare" open={false} shadow={false} /></group>
      <group ref={(g) => { groups.current.beam = g }}><LightBeam color="#cdf551" reducedMotion blending="normal" /></group>
    </>
  )
}

declare global {
  interface Window {
    __shot?: (subject: Subject) => string
  }
}
window.__shot = (subject: Subject) => {
  shared.subject = subject
  advance(0)
  advance(0)
  return (document.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png')
}
createRoot(document.getElementById('root')!).render(
  <Canvas frameloop="never" dpr={1} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }} style={{ width: SIZE, height: SIZE, display: 'block' }}>
    <Scene />
  </Canvas>,
)
