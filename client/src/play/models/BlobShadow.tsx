import { CanvasTexture, CircleGeometry, MeshBasicMaterial } from 'three'

/**
 * Contact shadow: a disc on the floor with a radial gradient drawn in code.
 * AR on the phone uses no shadow maps; this disc is what ties an object to the real floor.
 */

let geometry: CircleGeometry | undefined
let material: MeshBasicMaterial | undefined

function getShadow(): { geometry: CircleGeometry; material: MeshBasicMaterial } {
  if (!geometry || !material) {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const context = canvas.getContext('2d')
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
      gradient.addColorStop(0, 'rgba(0, 0, 0, 0.55)')
      gradient.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)')
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
      context.fillStyle = gradient
      context.fillRect(0, 0, 64, 64)
    }
    geometry = new CircleGeometry(1, 20)
    material = new MeshBasicMaterial({
      map: new CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  }
  return { geometry, material }
}

/** `radius` in metres. Sits 3 mm above the floor, so it never fights with a floor plane. */
export function BlobShadow({ radius }: { radius: number }) {
  const shadow = getShadow()
  return (
    <mesh
      geometry={shadow.geometry}
      material={shadow.material}
      rotation-x={-Math.PI / 2}
      position-y={0.003}
      scale={radius}
      renderOrder={-1}
      userData={{ shadow: true }}
      dispose={null}
    />
  )
}
