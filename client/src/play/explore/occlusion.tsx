import { useFrame, useThree } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useMemo, useRef } from 'react'
import { AlwaysDepth, ClampToEdgeWrapping, DataTexture, FloatType, LinearFilter, Matrix4, NearestFilter, RedFormat, ShaderMaterial, type Texture, Vector3 } from 'three'
import { OCCLUSION_TEST, OCCLUSION_WANTED, setOcclusion } from './occlusionState'

// Occlusion in AR: real things (a bush, a tree, a person walking past) hide the object when they are in
// front of it. WebXR Depth Sensing on Chrome for Android (ARCore) gives, each frame, how far the real world
// is at each point of the camera picture; that distance is written into the depth buffer before anything
// is drawn, so the object, its beam and its ring disappear wherever something real is closer.
// Chrome on Android offers only 'cpu-optimized' depth (16-bit, millimetres), which also keeps three.js's own
// depth path (Quest only, 'gpu-optimized') switched off. Depth is read with getDepthInMeters(u, v), which
// applies the depth buffer's own transform (portrait rotation included), so no convention is guessed here.
// The switches and what the screen shows about it are in occlusionState.ts.

/** The session request with depth asked for, never required: a phone without it starts AR as before. */
export function sessionInitWithDepth(overlayRoot: Element): XRSessionInit {
  return {
    requiredFeatures: ['local-floor'],
    optionalFeatures: ['depth-sensing', 'dom-overlay', 'hit-test'],
    domOverlay: { root: overlayRoot },
    // 'luminance-alpha' only: every phone with depth supports it, and an unknown value would fail the request.
    depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha'] },
  }
}

/** Real things this close or closer than the object still let it show: the floor under it, depth noise. */
const BIAS_METERS = 0.12
const BIAS_SHARE = 0.04
/** Phone depth gets rougher with distance (about with its square) and the floor is seen at a grazing angle further out: + 0.012·(d−3)² past 3 m. */
const BIAS_FAR = 0.012
/** The margin at a real distance of d metres: 0.20 m at 2 m, 0.29 at 4, 0.37 at 5, 0.53 at 6.5, 0.82 at 8.5. */
const margin = (d: number) => BIAS_METERS + BIAS_SHARE * d + BIAS_FAR * Math.max(0, d - 3) ** 2
/** Depth outside this range is not trusted (no occlusion there). */
const MIN_METERS = 0.05
const MAX_METERS = 20
/** Stored where the phone has no depth: far away, so that smoothing next to it never makes a false near point. */
const NO_DEPTH = 1000
/** Columns of the depth grid sampled each frame (rows follow the screen's shape). */
const GRID_COLUMNS = 48
/** With no new depth for this long, nothing is hidden any more (old depth would hide the wrong places). */
const STALE_MS = 300
/** The object's middle covered this long before the player is told. */
const HIDDEN_HOLD_MS = 1200

const vertexShader = /* glsl */ `
varying vec2 vUv;
varying float vP22;
varying float vP32;
void main() {
  vUv = uv;
  vP22 = projectionMatrix[2][2];
  vP32 = projectionMatrix[3][2];
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

// The quad covers the screen; vUv has its origin bottom-left, the depth grid's first row is the top of the view.
const depthFragment = /* glsl */ `
uniform sampler2D depthMap;
uniform float depthLive;
varying vec2 vUv;
varying float vP22;
varying float vP32;
void main() {
  float d = texture2D(depthMap, vec2(vUv.x, 1.0 - vUv.y)).r;
  if (depthLive < 0.5 || d < ${MIN_METERS.toFixed(2)} || d > ${MAX_METERS.toFixed(1)}) {
    gl_FragDepth = 1.0;
  } else {
    float beyond = max(0.0, d - 3.0);
    float z = -(d + ${BIAS_METERS.toFixed(2)} + ${BIAS_SHARE.toFixed(2)} * d + ${BIAS_FAR.toFixed(3)} * beyond * beyond);
    gl_FragDepth = clamp(((vP22 * z + vP32) / -z) * 0.5 + 0.5, 0.0, 1.0);
  }
  gl_FragColor = vec4(0.0);
}`

const testFragment = /* glsl */ `
uniform sampler2D depthMap;
uniform float depthLive;
varying vec2 vUv;
void main() {
  float d = texture2D(depthMap, vec2(vUv.x, 1.0 - vUv.y)).r;
  if (depthLive < 0.5 || d < ${MIN_METERS.toFixed(2)} || d > ${MAX_METERS.toFixed(1)}) discard;
  float t = clamp(d / 6.0, 0.0, 1.0);
  vec3 color = t < 0.5 ? mix(vec3(1.0, 0.15, 0.1), vec3(1.0, 0.9, 0.1), t * 2.0) : mix(vec3(1.0, 0.9, 0.1), vec3(0.1, 0.4, 1.0), t * 2.0 - 1.0);
  gl_FragColor = vec4(color, 0.45);
}`

/**
 * The depth pass (only depth, no colour, written whatever was there) and the test view (the depth painted
 * over the camera). They share the uniforms: depthMap holds metres, row 0 at the top of the view.
 */
export function createOcclusionMaterials() {
  const uniforms = { depthMap: { value: null as Texture | null }, depthLive: { value: 0 } }
  const depth = new ShaderMaterial({
    vertexShader,
    fragmentShader: depthFragment,
    uniforms,
    colorWrite: false,
    // Depth is written only with the depth test on, so it is on and always passes.
    depthTest: true,
    depthWrite: true,
    depthFunc: AlwaysDepth,
  })
  const test = new ShaderMaterial({ vertexShader, fragmentShader: testFragment, uniforms, transparent: true, depthTest: false, depthWrite: false })
  return { uniforms, depth, test }
}

const objectPoint = new Vector3()
const viewFromWorld = new Matrix4()
const viewProjection = new Matrix4()

type Props = {
  /** Where the object's middle is, when it is drawn; null otherwise. */
  target: { current: Vector3 | null }
}

/** Inside an AR session: writes the real world's depth first, so real things hide what is behind them. */
export function DepthOcclusion({ target }: Props) {
  const gl = useThree((state) => state.gl)
  // From the XR store (set when the session starts), not from three.js, which may not have it yet.
  const session = useXR((state) => state.session)
  const granted = useMemo(() => {
    if (!session) return false
    try {
      return Boolean(session.enabledFeatures?.includes('depth-sensing')) && session.depthUsage === 'cpu-optimized'
    } catch {
      return false
    }
  }, [session])
  // What the phone granted, once per session, for chrome://inspect (nothing else tells why there is no occlusion).
  useEffect(() => {
    if (!session) return
    let usage = '-'
    let format = '-'
    try {
      usage = session.depthUsage ?? '-'
      format = session.depthDataFormat ?? '-'
    } catch {
      // Not granted: reading these throws.
    }
    console.info('[occlusion] features', session.enabledFeatures, usage, format)
  }, [session])
  const warned = useRef(false)
  const warnOnce = (error: unknown) => {
    if (warned.current) return
    warned.current = true
    console.warn('[occlusion] depth read failed', error)
  }
  // "?ocluzie-test": how long reading the depth takes, logged once a second.
  const cost = useRef({ total: 0, worst: 0, frames: 0, since: 0 })
  const grid = useRef<{ texture: DataTexture; data: Float32Array; columns: number; rows: number } | null>(null)
  const lastDepthAt = useRef(0)
  const hiddenSince = useRef<number | null>(null)
  const materials = useMemo(createOcclusionMaterials, [])

  useEffect(() => {
    setOcclusion({ status: !OCCLUSION_WANTED ? 'off' : granted ? 'waiting' : 'unsupported', objectHidden: false })
    return () => setOcclusion({ status: OCCLUSION_WANTED ? 'waiting' : 'off', objectHidden: false })
  }, [granted])

  useEffect(
    () => () => {
      grid.current?.texture.dispose()
      materials.depth.dispose()
      materials.test.dispose()
    },
    [materials],
  )

  useFrame((state, _delta, frame?: XRFrame) => {
    if (!granted || !frame) return
    const now = performance.now()
    const space = gl.xr.getReferenceSpace()
    const view = space ? frame.getViewerPose(space)?.views[0] : undefined
    let info: XRCPUDepthInformation | null | undefined
    try {
      info = view ? frame.getDepthInformation(view) : null
    } catch (error) {
      warnOnce(error)
      info = null
    }
    if (info && info.width > 0 && info.height > 0) {
      try {
      if (!grid.current) {
        const viewport = gl.xr.getCamera().cameras[0]?.viewport
        const aspect = viewport && viewport.z > 0 && viewport.w > 0 ? viewport.w / viewport.z : state.size.height / Math.max(1, state.size.width)
        const columns = GRID_COLUMNS
        const rows = Math.max(16, Math.min(160, Math.round(columns * aspect)))
        const data = new Float32Array(columns * rows)
        const texture = new DataTexture(data, columns, rows, RedFormat, FloatType)
        const smooth = gl.extensions.has('OES_texture_float_linear')
        texture.minFilter = smooth ? LinearFilter : NearestFilter
        texture.magFilter = smooth ? LinearFilter : NearestFilter
        texture.wrapS = ClampToEdgeWrapping
        texture.wrapT = ClampToEdgeWrapping
        texture.flipY = false
        texture.generateMipmaps = false
        grid.current = { texture, data, columns, rows }
        materials.uniforms.depthMap.value = texture
      }
      const { texture, data, columns, rows } = grid.current
      // Row 0 is the top of the view (normalized view coordinates: origin top-left, y down), sampled at cell centres.
      for (let row = 0; row < rows; row++) {
        const v = (row + 0.5) / rows
        for (let column = 0; column < columns; column++) {
          const meters = info.getDepthInMeters((column + 0.5) / columns, v)
          data[row * columns + column] = meters > MIN_METERS && Number.isFinite(meters) ? meters : NO_DEPTH
        }
      }
      texture.needsUpdate = true
      lastDepthAt.current = now
      if (OCCLUSION_TEST) {
        const spent = performance.now() - now
        const c = cost.current
        c.total += spent
        c.worst = Math.max(c.worst, spent)
        c.frames += 1
        if (now - c.since > 1000) {
          console.info(`[occlusion] depth read ${(c.total / c.frames).toFixed(2)} ms average, ${c.worst.toFixed(2)} ms worst, ${c.frames} frames, grid ${columns}x${rows}`)
          cost.current = { total: 0, worst: 0, frames: 0, since: now }
        }
      }
      } catch (error) {
        // A frame the depth could not be read in: the last depth stays until it is too old.
        warnOnce(error)
      }
    }
    const fresh = grid.current !== null && now - lastDepthAt.current < STALE_MS
    materials.uniforms.depthLive.value = fresh ? 1 : 0
    if (grid.current) setOcclusion({ status: fresh ? 'on' : 'waiting' })

    // Is the object's middle behind something real? Same margin as the drawing.
    let hiddenNow = false
    const middle = target.current
    if (fresh && middle && grid.current && view) {
      // This frame's view (the scene is the session's floor space: the camera has no parent).
      objectPoint.copy(middle).applyMatrix4(viewFromWorld.fromArray(view.transform.inverse.matrix))
      const ahead = -objectPoint.z
      if (ahead > 0.1) {
        objectPoint.applyMatrix4(viewProjection.fromArray(view.projectionMatrix))
        const u = (objectPoint.x + 1) / 2
        const v = (1 - objectPoint.y) / 2
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
          const { data, columns, rows } = grid.current
          const real = data[Math.min(rows - 1, Math.floor(v * rows)) * columns + Math.min(columns - 1, Math.floor(u * columns))]
          hiddenNow = real <= MAX_METERS && real + margin(real) < ahead
        }
      }
    }
    if (!hiddenNow) hiddenSince.current = null
    else if (hiddenSince.current === null) hiddenSince.current = now
    setOcclusion({ objectHidden: hiddenSince.current !== null && now - hiddenSince.current >= HIDDEN_HOLD_MS })
  })

  if (!granted) return null
  return (
    <>
      {/* First of all (lowest render order, opaque): only depth, no colour. */}
      <mesh frustumCulled={false} material={materials.depth} renderOrder={-1_000_000}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      {OCCLUSION_TEST && (
        <mesh frustumCulled={false} material={materials.test} renderOrder={1_000_000}>
          <planeGeometry args={[2, 2]} />
        </mesh>
      )}
    </>
  )
}
