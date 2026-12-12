import { LIGHT_RIG } from './lightRig'

/**
 * The two lights the models are tuned for: one hemisphere light and one directional light
 * from the front, above, left. No environment map. The preview sheets use exactly these,
 * so an AR scene that mounts <ModelLights /> shows the models as they were checked.
 * The numbers live in lightRig.ts, shared with code that renders without React.
 */
export function ModelLights() {
  const { hemisphere, directional } = LIGHT_RIG
  return (
    <>
      <hemisphereLight args={[hemisphere.sky, hemisphere.ground, hemisphere.intensity]} />
      <directionalLight color={directional.color} position={directional.position} intensity={directional.intensity} />
    </>
  )
}
