import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  NormalBlending,
  RingGeometry,
  ShaderMaterial,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MAX_FRAME_SECONDS } from './geometry'

export type LightBeamBlending = 'normal' | 'additive'

export interface LightBeamProps {
  /** Hex colour: COLORS.lime for a chest, COLORS.gold for tokens, COLORS.violet for characters. */
  color: string
  /** Metres from the floor to the top, where the beam has faded out. Default 7. */
  height?: number
  /** Radius of the column, metres. Default 0.35 (it holds the chest). A character wants ~0.6. */
  radius?: number
  /** Multiplies the opacity. Default 1. */
  intensity?: number
  /** Stops the rising bands and the pulse of the floor ring: the beam stays, in its rest pose. Default false. */
  reducedMotion?: boolean
  /**
   * How the beam is added to what is behind it. Default `normal` (see LIGHT_BEAM_DEFAULT_BLENDING).
   * Over the camera of an AR session the two differ little: three.js writes the beam's alpha in both,
   * so the browser lays it over the camera picture the same way. They differ where the beam crosses
   * itself or an object: `additive` brightens the object, `normal` veils it.
   */
  blending?: LightBeamBlending
  /**
   * Height of the object that stands in the beam, metres. Where the eye looks through the beam at the object
   * (up to about this height, within ~3 m), the beam thins, so the object keeps its own colours. Default 0.45:
   * the closed chest (0.38) and the floating tokens (0.29). For a character pass its height (NPC_SIZE.height);
   * for an open chest 0.6 keeps the lid (0.57) clear too.
   */
  objectHeight?: number
}

/** The variant chosen on the preview sheets: it keeps the object under it readable and reads on a bright camera picture. */
export const LIGHT_BEAM_DEFAULT_BLENDING: LightBeamBlending = 'normal'

/** Transparent pieces of the models use 1 and 2; the beam is drawn after them. */
export const LIGHT_BEAM_RENDER_ORDER = 3

const SIDES = 32
/** The floor ring runs from this share of the radius… */
const RING_INNER = 0.45
/** …to this one, softest at both ends. */
const RING_OUTER = 2.4
/** A few millimetres above the floor, over the contact shadow and the reach rings. */
const RING_Y = 0.005

const vertexShader = /* glsl */ `
  attribute float part;
  uniform float uRadius;
  varying float vPart;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vFar;
  varying float vNear;
  varying float vInside;
  varying vec3 vFoot;
  varying vec3 vAxis;

  void main() {
    vPart = part;
    vLocal = position;
    // How far the viewer is from the foot of the beam: 0 up close, 1 from ~20 m.
    vec4 foot = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vFar = smoothstep(4.0, 20.0, length(foot.xyz));
    // 1 within ~3 m, where the object behind the beam is large enough to need the window (overObject).
    vNear = 1.0 - smoothstep(3.0, 7.0, length(foot.xyz));
    // 1 when the viewer stands in the column (the camera is the origin of view space).
    vec3 axis = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vFoot = foot.xyz;
    vAxis = axis;
    vec3 toViewer = -foot.xyz;
    vInside = 1.0 - smoothstep(uRadius * 0.9, uRadius * 1.8, length(toViewer - dot(toViewer, axis) * axis));
    vec3 local = position;
    // From far away the column widens, so it stays a few pixels wide on the phone.
    if (part < 0.5) local.xz *= 1.0 + 0.8 * vFar;
    vec4 view = modelViewMatrix * vec4(local, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uMotion;
  uniform float uIntensity;
  uniform float uHeight;
  uniform float uRadius;
  uniform float uObjectHeight;
  varying float vPart;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vFar;
  varying float vNear;
  varying float vInside;
  varying vec3 vFoot;
  varying vec3 vAxis;

  const float TAU = 6.2831853;
  // Soft bands that rise: one every BAND metres, at SPEED metres a second, DEPTH of the opacity.
  const float BAND = 1.6;
  const float SPEED = 0.55;
  const float DEPTH = 0.42;

  // 0..1, a smooth wave; the rest pose (no motion) is its average.
  float bands(float y) {
    float wave = 0.5 + 0.5 * sin(TAU * (y / BAND - uTime * SPEED));
    float slow = 0.5 + 0.5 * sin(TAU * (y / (BAND * 2.7) - uTime * SPEED * 0.63) + 1.7);
    return mix(0.5, 0.65 * wave + 0.35 * slow, uMotion);
  }

  // 1 where the eye, through this point of the wall, looks at the object standing on the axis: the ray passes
  // the axis closer than most of the radius, below the top of the object. Worked out in view space, where
  // the eye is the origin, as the closest approach of the ray and the axis line.
  float overObject() {
    vec3 ray = normalize(-vView);
    vec3 axis = normalize(vAxis);
    vec3 w = -vFoot;
    float b = dot(ray, axis);
    float denominator = max(1.0 - b * b, 1e-4);
    float along = (dot(axis, w) - b * dot(ray, w)) / denominator;
    float onRay = (b * dot(axis, w) - dot(ray, w)) / denominator;
    float miss = length(w + onRay * ray - along * axis);
    // Rays to the foot of the object pass the axis under the floor when seen from above: they count too.
    float below = (1.0 - smoothstep(uObjectHeight * 0.8, uObjectHeight * 1.3, along)) * smoothstep(-0.6, -0.3, along);
    return below * (1.0 - smoothstep(uRadius * 0.35, uRadius * 0.9, miss));
  }

  void main() {
    float alpha;
    float white = 0.0;
    if (vPart < 0.5) {
      float y = vLocal.y;
      float t = clamp(y / uHeight, 0.0, 1.0);
      // Full where the wall faces the viewer, faint along the outline: it reads as a column of light,
      // the way a real beam is densest where the eye looks through most of it.
      float facing = abs(dot(normalize(vNormal), normalize(vView)));
      float body = mix(0.28, 1.0, mix(facing, 1.0, 0.45 * vFar));
      // Strongest in its first metre, still there high up, gone at the top.
      float fade = pow(1.0 - t, 0.9) * (1.0 - smoothstep(0.8, 1.0, t)) * (0.8 + 0.45 * exp(-y / 0.9));
      // In front of the object the wall thins (up close only), so the object keeps its own colours.
      float window = overObject() * vNear;
      // Far away the bands are only a few pixels tall: softer, so they never read as stripes.
      alpha = 0.4 * fade * body * (1.0 - DEPTH * (1.0 - 0.5 * vFar) * bands(y)) * (1.0 - 0.75 * window);
      // From far away the beam is a thin line: it gets denser so it still reads.
      alpha *= 1.0 + 1.3 * vFar;
      white = 0.1 * fade * facing * (1.0 - vFar) * (1.0 - window);
    } else {
      // The ring on the floor: brightest just outside the column, soft on both sides, pulsing with the bands.
      float r = length(vLocal.xz) / uRadius;
      float d = r < 1.0 ? (1.0 - r) / (1.0 - ${RING_INNER.toFixed(3)}) : (r - 1.0) / (${RING_OUTER.toFixed(3)} - 1.0);
      float ring = 1.0 - smoothstep(0.0, 1.0, d);
      alpha = 0.5 * ring * ring * (1.0 - 0.5 * bands(0.0));
      white = 0.15 * ring;
    }
    // Standing in the column, the player sees a light tint, not a fog.
    alpha *= 1.0 - 0.6 * vInside;
    alpha = clamp(alpha * uIntensity, 0.0, 1.0);
    gl_FragColor = vec4(mix(uColor, vec3(1.0), white), alpha);
    #include <colorspace_fragment>
  }
`

function beamGeometry(height: number, radius: number): BufferGeometry {
  const column = new CylinderGeometry(radius, radius, height, SIDES, 1, true).translate(0, height / 2, 0)
  const ring = new RingGeometry(radius * RING_INNER, radius * RING_OUTER, SIDES, 1)
    .rotateX(-Math.PI / 2)
    .translate(0, RING_Y, 0)
  // The one material tells the two apart by this attribute: 0 for the column, 1 for the ring.
  column.setAttribute('part', new BufferAttribute(new Float32Array(column.attributes.position.count).fill(0), 1))
  ring.setAttribute('part', new BufferAttribute(new Float32Array(ring.attributes.position.count).fill(1), 1))
  const merged = mergeGeometries([column, ring], false)
  column.dispose()
  ring.dispose()
  if (!merged) throw new Error('models: the light beam could not be built')
  return merged
}

function beamMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color() },
      uTime: { value: 0 },
      uMotion: { value: 1 },
      uIntensity: { value: 1 },
      uHeight: { value: 7 },
      uRadius: { value: 0.35 },
      uObjectHeight: { value: 0.45 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  })
}

function applyProps(material: ShaderMaterial, props: Required<Omit<LightBeamProps, 'color'>> & { color: string }, time: number): void {
  const uniforms = material.uniforms
  uniforms.uColor.value.set(props.color)
  uniforms.uIntensity.value = props.intensity
  uniforms.uHeight.value = props.height
  uniforms.uRadius.value = props.radius
  uniforms.uObjectHeight.value = props.objectHeight
  // The rest pose is the average of the bands: no motion, same overall strength.
  uniforms.uMotion.value = props.reducedMotion ? 0 : 1
  uniforms.uTime.value = time
  material.blending = props.blending === 'additive' ? AdditiveBlending : NormalBlending
}

function setTime(material: ShaderMaterial, time: number): void {
  material.uniforms.uTime.value = time
}

/**
 * A vertical column of light over an object on the floor, so it can be found from far away.
 * Not an asset key: it is mounted next to a model, with the same origin (on the floor, in the centre).
 * One mesh, one material, about 130 triangles, no textures. The motion lives in the shader: the frame
 * loop only moves one time uniform, and with `reducedMotion` not even that.
 */
export function LightBeam({
  color,
  height = 7,
  radius = 0.35,
  intensity = 1,
  reducedMotion = false,
  blending = LIGHT_BEAM_DEFAULT_BLENDING,
  objectHeight = 0.45,
}: LightBeamProps) {
  const material = useMemo(() => beamMaterial(), [])
  const geometry = useMemo(() => beamGeometry(height, radius), [height, radius])
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => geometry.dispose(), [geometry])

  const time = useRef(0)

  // Applied before the first frame is drawn, and whenever a prop changes.
  useLayoutEffect(() => {
    applyProps(material, { color, intensity, height, radius, objectHeight, reducedMotion, blending }, time.current)
  }, [material, color, intensity, height, radius, objectHeight, reducedMotion, blending])

  // The only work per frame: one number into one uniform. Nothing is allocated.
  useFrame((_, delta) => {
    if (reducedMotion) return
    time.current += Math.min(delta, MAX_FRAME_SECONDS)
    setTime(material, time.current)
  })

  // Frustum culling stays on: the bounding sphere of the real geometry (built at full height) holds the whole
  // column, so the beam is drawn while any part of it is in view; the far widening stays inside that sphere.
  return <mesh dispose={null} geometry={geometry} material={material} renderOrder={LIGHT_BEAM_RENDER_ORDER} />
}
