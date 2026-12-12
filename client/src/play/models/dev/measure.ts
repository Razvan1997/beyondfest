import { Box3, type Mesh, type Object3D, type SkinnedMesh } from 'three'

const scratchBox = new Box3()

/** Bounding box of the visible meshes under `root`, without the contact shadow. Development tools only. */
export function measure(root: Object3D, target: Box3): Box3 {
  target.makeEmpty()
  // updateMatrixWorld (not updateWorldMatrix): only it refreshes the bind matrices of skinned meshes,
  // and without them the box of a skinned mesh is nonsense before the first render.
  root.updateWorldMatrix(true, false)
  root.updateMatrixWorld(true)
  const visit = (object: Object3D): void => {
    if (!object.visible && object !== root) return
    const mesh = object as Mesh
    if (mesh.isMesh && !mesh.userData.shadow) {
      const skinned = object as SkinnedMesh
      if (skinned.isSkinnedMesh) {
        // The box of a skinned mesh follows its bones, not its rest geometry.
        skinned.computeBoundingBox()
        if (skinned.boundingBox) target.union(scratchBox.copy(skinned.boundingBox).applyMatrix4(mesh.matrixWorld))
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        target.union(scratchBox.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld))
      }
    }
    object.children.forEach(visit)
  }
  visit(root)
  return target
}
