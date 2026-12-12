/**
 * The two lights the models are tuned for: one hemisphere light and one directional light
 * from the front, above, left. No environment map. The preview sheets use exactly these,
 * so an AR scene that mounts <ModelLights /> shows the models as they were checked.
 */
export function ModelLights() {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#70768a', 2]} />
      <directionalLight position={[-1.5, 3.5, 2.5]} intensity={2.5} />
    </>
  )
}
