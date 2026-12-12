import { Canvas } from '@react-three/fiber'
import {
  createXRStore,
  IfInSessionMode,
  useXR,
  useXRHitTest,
  useXRInputSourceEvent,
  useXRSessionFeatureEnabled,
  XR,
  XRDomOverlay,
} from '@react-three/xr'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { type Group, Matrix4, Vector3 } from 'three'
import { reportClientEvent } from '@/shared/clientLog'

const CUBE_SIZE = 0.2

// Real WebXR only: the desktop emulator stays off so missing AR support is never hidden.
// Session features: true = optional, 'required' = mandatory, false = not requested.
const store = createXRStore({
  emulate: false,
  offerSession: false,
  hitTest: true,
  domOverlay: true,
  anchors: false,
  handTracking: false,
  layers: false,
  meshDetection: false,
  planeDetection: false,
  depthSensing: false,
  // A phone has no controllers, hands or gaze pointer to draw.
  controller: false,
  hand: false,
  gaze: false,
  transientPointer: false,
})

type Support = 'checking' | 'supported' | 'unsupported' | 'insecure'

function useArSupport(): Support {
  const [support, setSupport] = useState<Support>('checking')

  useEffect(() => {
    if (!window.isSecureContext) {
      setSupport('insecure')
      return
    }
    if (!navigator.xr) {
      setSupport('unsupported')
      return
    }
    navigator.xr.isSessionSupported('immersive-ar').then(
      (supported) => setSupport(supported ? 'supported' : 'unsupported'),
      () => setSupport('unsupported'),
    )
  }, [])

  return support
}

const hitMatrix = new Matrix4()
const ignoredScale = new Vector3()

/** Reticle on the floor (hit-test), cubes placed with a screen tap, and the HUD over the camera. */
function ArScene() {
  const reticle = useRef<Group>(null)
  const surfaceFound = useRef(false)
  const [hasSurface, setHasSurface] = useState(false)
  const [cubes, setCubes] = useState<Vector3[]>([])
  const hitTestEnabled = useXRSessionFeatureEnabled('hit-test')
  const visibility = useXR((state) => state.visibilityState)

  // A ray from the centre of the screen against detected planes, on every XR frame.
  useXRHitTest(
    (results, getWorldMatrix) => {
      const group = reticle.current
      if (!group) return
      const found = results.length > 0 && getWorldMatrix(hitMatrix, results[0])
      if (found) hitMatrix.decompose(group.position, group.quaternion, ignoredScale)
      if (found !== surfaceFound.current) {
        surfaceFound.current = found
        setHasSurface(found)
      }
    },
    'viewer',
    'plane',
  )

  useXRInputSourceEvent(
    'all',
    'select',
    () => {
      const group = reticle.current
      if (!group || !surfaceFound.current) return
      const position = group.position.clone()
      setCubes((current) => [...current, position])
      reportClientEvent('ar', 'cube placed', position.toArray().map((value) => value.toFixed(2)).join(', '))
    },
    [],
  )

  // A tap on the HUD must not also place a cube.
  const blockSelect = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    const cancel = (event: Event) => event.preventDefault()
    element.addEventListener('beforexrselect', cancel)
    return () => element.removeEventListener('beforexrselect', cancel)
  }, [])

  return (
    <>
      <ambientLight intensity={1.4} />
      <directionalLight position={[1, 3, 2]} intensity={2} />

      <group ref={reticle} visible={hasSurface}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.07, 0.09, 40]} />
          <meshBasicMaterial color="#cdf551" />
        </mesh>
      </group>

      {cubes.map((position, index) => (
        <group key={index} position={position}>
          <mesh position-y={CUBE_SIZE / 2}>
            <boxGeometry args={[CUBE_SIZE, CUBE_SIZE, CUBE_SIZE]} />
            <meshStandardMaterial color="#cdf551" roughness={0.5} />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position-y={0.002}>
            <circleGeometry args={[CUBE_SIZE * 0.85, 32]} />
            <meshBasicMaterial color="#000000" transparent opacity={0.35} depthWrite={false} />
          </mesh>
        </group>
      ))}

      <XRDomOverlay className="pointer-events-none absolute inset-0">
        <div
          ref={blockSelect}
          className="pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <p className="rounded-xl border border-white/10 bg-[rgb(12_13_17/0.55)] px-3 py-2 font-mono text-xs text-white backdrop-blur-md">
            sesiune: {visibility ?? 'necunoscut'} · hit-test: {hitTestEnabled ? 'da' : 'nu'} · suprafață:{' '}
            {hasSurface ? 'găsită' : 'se caută'} · cuburi: {cubes.length}
          </p>
          <button
            className="min-h-11 rounded-xl bg-primary px-4 py-3 font-bold text-primary-foreground"
            onClick={() => void store.getState().session?.end()}
          >
            Ieși din AR
          </button>
        </div>
      </XRDomOverlay>
    </>
  )
}

/** M0 check: a cube on the floor, placed with a tap, that stays put while the phone moves. */
export default function ArTestPage() {
  const support = useArSupport()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (support !== 'checking') reportClientEvent('ar', `support: ${support}`, navigator.userAgent)
  }, [support])

  // Called straight from the tap: requesting an XR session needs a user gesture.
  const start = () => {
    setError(null)
    store.enterAR().catch((reason: unknown) => {
      const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason)
      setError(message)
      reportClientEvent('ar', 'enterAR failed', message)
    })
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <Link className="text-sm text-muted-foreground" to="/">
        ← Înapoi
      </Link>
      <h1 className="text-2xl font-extrabold">Test AR</h1>
      <p className="text-muted-foreground">
        Îndreaptă telefonul spre podea, așteaptă inelul și atinge ecranul ca să pui un cub. Cubul trebuie să rămână pe
        loc când te miști.
      </p>

      {support === 'checking' && <p className="text-muted-foreground">Se verifică suportul AR…</p>}
      {support === 'supported' && (
        <button className="min-h-12 rounded-xl bg-primary px-4 py-4 font-bold text-primary-foreground" onClick={start}>
          Pornește AR
        </button>
      )}
      {support === 'unsupported' && (
        <p className="rounded-xl border border-border bg-card p-4" role="alert">
          Acest dispozitiv sau browser nu suportă AR cu tracking spațial. Deschide pagina în Chrome, pe un telefon
          Android cu „Google Play Services for AR”.
        </p>
      )}
      {support === 'insecure' && (
        <p className="rounded-xl border border-border bg-card p-4" role="alert">
          AR merge doar prin HTTPS. Deschide pagina prin adresa publică, nu prin adresa locală.
        </p>
      )}
      {error && (
        <p className="rounded-xl border border-destructive/50 bg-card p-4 text-destructive" role="alert">
          Sesiunea AR nu a pornit: {error}
        </p>
      )}

      <div className="pointer-events-none fixed inset-0 -z-10">
        <Canvas>
          <XR store={store}>
            <IfInSessionMode allow="immersive-ar">
              <ArScene />
            </IfInSessionMode>
          </XR>
        </Canvas>
      </div>
    </main>
  )
}
