import { useLoader } from '@react-three/fiber'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * The NPC model file: "RobotExpressive" by Tomás Laulhé (Quaternius), modified by Don McCurdy, CC0 1.0.
 * Source: https://github.com/mrdoob/three.js/tree/r187/examples/models/gltf/RobotExpressive
 * Compressed with `gltf-transform optimize --compress meshopt` (see docs/build/LICENSES.md).
 * It is recoloured into the project palette at load time and gets its accessory built in code: the DJ's
 * headphones (Npc.tsx), the explorer's and the barista's clothes fitted to its surfaces (npcAccessories.ts).
 * The three NPCs share this one file, loaded once.
 */
export const NPC_MODEL_URL = '/models/npc_dj.glb'

/** The file is meshopt-compressed; the decoder ships with three, so nothing is fetched from a CDN. */
export const configureNpcLoader = (loader: GLTFLoader): void => {
  loader.setMeshoptDecoder(MeshoptDecoder)
}

/** Starts loading the model file (183 KB) before the NPC is first shown, e.g. when the AR screen opens. */
export function preloadNpc(): void {
  useLoader.preload(GLTFLoader, NPC_MODEL_URL, configureNpcLoader)
}
