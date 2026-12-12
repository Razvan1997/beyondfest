import 'maplibre-gl/dist/maplibre-gl.css'
import '@/play/map/mapExtras.css'
import '@/play/map/mapNight.css'
import {
  LngLatBounds,
  MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
  type PositionAnchor,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import {
  accuracyData,
  HATCH_IMAGE,
  hatchImage,
  outlineData,
  overlaySources,
  perimeterData,
  playMapPalette,
  playMapStyle,
  reachData,
  ROUTE_DASH_STEPS,
  routeData,
  toLngLat,
  veilData,
  zonesData,
  type OverlayData,
} from '@/play/map/mapStyle'
import { MeArrow, MeFigure } from '@/play/map/MeFigure'
import { SpawnArt } from '@/play/map/SpawnArt'
import { hasTakenArt } from '@/play/map/sprites'
import type { AvatarLook } from '@/play/avatar/avatar'
import { markerArtUrl, useMarkerArt } from '@/shared/markerArt'
import { kindColor, type LatLng, type MapAnnouncement, type MapSpawn, type PlayerPosition, type WorldMapProps } from '@/shared/world'
import type { Zone } from '@/shared/zones'

// The bundler does not see the library's own worker file, so it is named here.
setWorkerUrl(workerUrl)

/**
 * If the map has not drawn itself by then, the parent shows the simple map instead. Generous on
 * purpose: on festival 4G the first tiles can take a while, and a calm loading state shows meanwhile.
 * A real failure (no WebGL, the style not loading) gives up at once.
 */
const LOAD_TIMEOUT_MS = 15_000
/** Room kept free for the top bar and the bottom sheet when the festival is framed. */
const FRAME_PADDING = { top: 104, bottom: 128, left: 18, right: 18 }
const PITCH = 48
/** A slight turn, so the map reads as a place seen from somewhere and not as a diagram. */
const SKEW = -14
const MARKER_ATTRIBUTE = 'data-bf-marker'
/** How close the small corner map looks at the participant. */
const MINI_ZOOM = 17
/** Following the participant: close and tilted, like a navigation app. */
const FOLLOW_ZOOM = 18.2
const FOLLOW_PITCH = 58
/** Where the participant stands while followed: below the middle, so more of what is ahead shows. */
const FOLLOW_LOW = 0.18

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/** An outline narrower than this on the screen (px) is brought closer before its corners are moved by hand. */
const HANDLES_ROOM = 200

function festivalBounds(perimeter: LatLng[]): LngLatBounds {
  return perimeter.reduce((bounds, point) => bounds.extend(toLngLat(point)), new LngLatBounds())
}

/** How much ground an outline covers, in square degrees: only for telling a small zone from a large one (always far below 1). */
function ringSize(ring: LatLng[]): number {
  let twice = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    twice += ring[j].lng * ring[i].lat - ring[i].lng * ring[j].lat
  }
  return Math.abs(twice) / 2
}

function isInRing(point: LatLng, ring: LatLng[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (a.lat > point.lat !== b.lat > point.lat && point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng) {
      inside = !inside
    }
  }
  return inside
}

/**
 * Which way is up on the screen. A wide festival on an upright phone is turned a quarter, so its
 * long side runs along the screen's long side and everything in it is drawn as large as it can be.
 */
function framingBearing(frame: LngLatBounds, screen: HTMLElement): number {
  const metresPerDegree = 111_320
  const eastWest = (frame.getEast() - frame.getWest()) * Math.cos((frame.getCenter().lat * Math.PI) / 180) * metresPerDegree
  const northSouth = (frame.getNorth() - frame.getSouth()) * metresPerDegree
  const festivalIsWide = eastWest > northSouth
  const screenIsWide = screen.clientWidth > screen.clientHeight
  return festivalIsWide === screenIsWide ? SKEW : 90 + SKEW
}

/**
 * The festival's map, the same one for the participant and for the organizer: a bright, tilted
 * street map with the festival drawn on it and every resource shown as the object it is. Tap a
 * resource to select it; tap the map to tell the parent where. When it cannot be shown (no WebGL,
 * no tiles, too slow) it calls `onUnavailable` once.
 *
 * The organizer's extras are all optional and change nothing when left out: drafts and switched-off
 * resources look their state (`status`), a place being picked changes the cursor (`placing`,
 * `pointing`), an announcement tells the parent it was tapped (`onAnnouncement`) instead of
 * opening on the map, a zone's name can be tapped (`onZone`), while `drawing` one finger
 * puts the corners of an outline one click at a time (`onCornerAdd`), and the corners of `outline` can
 * be moved by their handles (`onOutlineChange`).
 */
export default function PlayMap({
  festival,
  zones,
  spawns,
  announcements = [],
  selectedId,
  selectedAnnouncementId,
  placing,
  pointing,
  framePadding = FRAME_PADDING,
  drawing = false,
  outline,
  me,
  meLook,
  recenterKey,
  camera,
  onCameraFree,
  route,
  onMapClick,
  onSelect,
  onAnnouncement,
  crowd,
  draftCorners,
  onCornerAdd,
  onDraftClose,
  onCornerUndo,
  onOutlineChange,
  onZone,
  onSpawnMove,
  onUnavailable,
  variant = 'full',
}: WorldMapProps) {
  const mini = variant === 'mini'
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  // The announcement whose whole text is open. A tap anywhere else on the map, or on a resource, folds it back.
  const [openAnnouncementId, setOpenAnnouncementId] = useState<string | null>(null)
  // Organizer, while drawing: where the mouse is (for the line to the next corner), and a tick that
  // redraws the corners when the map moves under them.
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [, setViewTick] = useState(0)
  const selected = spawns.find((spawn) => spawn.id === selectedId)
  // As text, so a parent that builds the outline anew on every render does not redraw it.
  const outlineKey = outline ? JSON.stringify(outline) : ''
  // Only the tint of each zone, as text, so the counts refreshing every few seconds redraw the zones only when a tint changes.
  const heatKey = crowd ? JSON.stringify(Object.fromEntries(Object.entries(crowd).map(([id, zone]) => [id, Math.round(zone.level * 20) / 20]))) : ''

  // Built from plain numbers, so a parent that re-renders does not redraw the map for nothing.
  const reachLat = selected?.position.lat
  const reachLng = selected?.position.lng
  const reachRadius = selected?.radiusMeters
  const meLat = me?.lat
  const meLng = me?.lng
  const meAccuracy = me?.accuracyMeters
  const meHeading = typeof me?.heading === 'number' ? me.heading : null
  const routeFromLat = route?.from.lat
  const routeFromLng = route?.from.lng
  const routeToLat = route?.to.lat
  const routeToLng = route?.to.lng
  const overlay: OverlayData = useMemo(
    () => ({
      veil: veilData(festival),
      perimeter: perimeterData(festival),
      zones: zonesData(zones, heatKey ? (JSON.parse(heatKey) as Record<string, number>) : undefined),
      reach: reachData(
        reachLat === undefined || reachLng === undefined || reachRadius === undefined
          ? undefined
          : { position: { lat: reachLat, lng: reachLng }, radiusMeters: reachRadius },
      ),
      me: accuracyData(
        meLat === undefined || meLng === undefined || meAccuracy === undefined
          ? null
          : { lat: meLat, lng: meLng, accuracyMeters: meAccuracy, isDemo: false },
      ),
      outline: outlineData(outlineKey ? (JSON.parse(outlineKey) as { polygon: LatLng[]; forbidden?: boolean }) : null),
      route: routeData(
        routeFromLat === undefined || routeFromLng === undefined || routeToLat === undefined || routeToLng === undefined
          ? null
          : { from: { lat: routeFromLat, lng: routeFromLng }, to: { lat: routeToLat, lng: routeToLng } },
      ),
    }),
    [festival, zones, heatKey, reachLat, reachLng, reachRadius, meLat, meLng, meAccuracy, outlineKey, routeFromLat, routeFromLng, routeToLat, routeToLng],
  )

  // The map is created once per festival; what changes later reaches it through these.
  const latest = useRef({ overlay, me, onMapClick, onUnavailable, framePadding, drawing, draftCorners, onCornerAdd, onDraftClose, onCornerUndo, onZone, zones, outline, camera, onCameraFree })
  useEffect(() => {
    latest.current = { overlay, me, onMapClick, onUnavailable, framePadding, drawing, draftCorners, onCornerAdd, onDraftClose, onCornerUndo, onZone, zones, outline, camera, onCameraFree }
  })

  const view = useRef({ bearing: SKEW })
  const perimeterKey = JSON.stringify(festival.perimeter)
  const frame = useMemo(() => festivalBounds(JSON.parse(perimeterKey) as LatLng[]), [perimeterKey])

  useEffect(() => {
    const element = container.current
    if (!element) {
      return
    }

    let settled = false
    const giveUp = (reason: unknown) => {
      if (settled) {
        return
      }
      settled = true
      console.warn('[play map] not available, the simple map takes over:', reason)
      latest.current.onUnavailable?.()
    }

    // The corner map is flat and north-up: at that size a tilt only costs legibility. The full map
    // also starts flat, because a flat first frame needs fewer tiles, and tilts once it is drawn.
    const bearing = mini ? 0 : framingBearing(frame, element)
    const pitch = 0
    view.current = { bearing }

    let created: MapLibreMap
    try {
      created = new MapLibreMap({
        container: element,
        style: playMapStyle(latest.current.overlay, mini),
        bounds: frame,
        fitBoundsOptions: { padding: mini ? 10 : latest.current.framePadding, bearing, pitch },
        pitch,
        bearing,
        maxPitch: 62,
        minZoom: 13,
        maxZoom: 21,
        // Far enough to look around, close enough that nobody gets lost outside the festival.
        maxBounds: [
          [frame.getWest() - 0.02, frame.getSouth() - 0.015],
          [frame.getEast() + 0.02, frame.getNorth() + 0.015],
        ],
        attributionControl: false, // written by the screen itself, always visible
        // The corner map takes no gestures: a tap on it belongs to whoever shows it.
        interactive: !mini,
        fadeDuration: mini ? 0 : 300,
        renderWorldCopies: false,
      })
    } catch (error) {
      giveUp(error)
      return
    }

    const startedAt = performance.now()
    // A hidden tab draws nothing, so its time does not count: the wait starts again when it is seen.
    let timer = 0
    const arm = () => {
      timer = window.setTimeout(() => (document.hidden ? arm() : giveUp(`no first frame after ${LOAD_TIMEOUT_MS} ms`)), LOAD_TIMEOUT_MS)
    }
    arm()
    created.on('error', (event: { error?: unknown; sourceId?: string; tile?: unknown }) => {
      // A tile that fails to come (a weak network) leaves a hole the next pan fills: not a reason
      // to give the map up. Only the style itself failing before the first frame is.
      if (event.sourceId || event.tile) {
        console.warn('[play map] a tile did not load:', event.error)
        return
      }
      if (!settled) {
        giveUp(event.error)
      } else {
        console.warn('[play map]', event.error)
      }
    })
    // The forbidden zones' hatch is drawn here, the moment the style first asks for it.
    created.setMissingStyleImageResolver((id) => {
      const image = id === HATCH_IMAGE && !created.hasImage(HATCH_IMAGE) ? hatchImage() : null
      if (image) {
        created.addImage(HATCH_IMAGE, image, { pixelRatio: 2 })
      }
    })
    created.on('click', (event) => {
      // A tap on a marker is the marker's own business.
      const target = event.originalEvent.target
      if (target instanceof Element && target.closest(`[${MARKER_ATTRIBUTE}]`)) {
        return
      }
      // While an outline is drawn, a click adds a corner; a click on the first corner closes it.
      if (latest.current.drawing) {
        const corners = latest.current.draftCorners ?? []
        if (corners.length >= 3) {
          const first = created.project([corners[0].lng, corners[0].lat])
          if (Math.hypot(first.x - event.point.x, first.y - event.point.y) <= CLOSE_ON_FIRST_PX) {
            latest.current.onDraftClose?.()
            return
          }
        }
        latest.current.onCornerAdd?.({ lat: event.lngLat.lat, lng: event.lngLat.lng })
        return
      }
      // Organizer: a tap on a zone's name opens that zone. A finger is wider than a letter.
      if (latest.current.onZone) {
        const { x, y } = event.point
        const reach = 16
        const named = created
          .queryRenderedFeatures(
            [
              [x - reach, y - reach],
              [x + reach, y + reach],
            ],
            { layers: ['zone-name'] },
          )
          .map((feature): unknown => feature.properties?.id)
        // Names of zones that overlap sit close together: the tap means the smallest zone it falls in.
        const tapped = { lat: event.lngLat.lat, lng: event.lngLat.lng }
        const zone = latest.current.zones
          .filter((candidate) => named.includes(candidate.id))
          .map((candidate) => ({ id: candidate.id, size: ringSize(candidate.polygon) + (isInRing(tapped, candidate.polygon) ? 0 : 1) }))
          .sort((a, b) => a.size - b.size)[0]
        if (zone) {
          latest.current.onZone(zone.id)
          return
        }
      }
      latest.current.onMapClick?.({ lat: event.lngLat.lat, lng: event.lngLat.lng })
    })
    created.once('load', () => {
      if (settled) {
        return
      }
      settled = true
      window.clearTimeout(timer)
      // How close this phone and network came to the time limit; read it when tuning the limit.
      console.info(`[play map] ready in ${Math.round(performance.now() - startedAt)} ms`)
      setMap(created)
      // Drawn flat first; now the festival tilts into view. Whoever moves the camera (the
      // participant's follow mode) does so on its own, with its own tilt.
      if (!mini && !latest.current.camera) {
        created.fitBounds(frame, {
          padding: latest.current.framePadding,
          pitch: PITCH,
          bearing,
          duration: reducedMotion() ? 0 : 900,
        })
      }
    })

    return () => {
      settled = true
      window.clearTimeout(timer)
      setMap(null)
      // Frees the WebGL context: the camera view needs it next.
      created.remove()
    }
  }, [frame, mini])

  // Later changes of the festival, the selection and the participant's position.
  useEffect(() => {
    if (!map) {
      return
    }
    for (const key of Object.keys(overlaySources) as (keyof typeof overlaySources)[]) {
      map.getSource<GeoJSONSource>(overlaySources[key])?.setData(overlay[key])
    }
  }, [map, overlay])

  useEffect(() => {
    if (!map) {
      return
    }
    const fold = (event: { originalEvent: MouseEvent }) => {
      const target = event.originalEvent.target
      if (!(target instanceof Element && target.closest('.bf-ann'))) {
        setOpenAnnouncementId(null)
      }
    }
    map.on('click', fold)
    return () => {
      map.off('click', fold)
    }
  }, [map])

  // Organizer, while drawing: clicks add corners (see the click handler), the map still pans and
  // zooms between them, a double click or Enter closes the outline, Backspace takes back a corner.
  useEffect(() => {
    if (!map || !drawing) {
      return
    }
    const quiet = [map.doubleClickZoom, map.boxZoom]
    const wereOn = quiet.map((handler) => handler.isEnabled())
    quiet.forEach((handler) => handler.disable())
    const onMove = (event: MapMouseEvent) => setCursor({ x: event.point.x, y: event.point.y })
    const onOut = () => setCursor(null)
    const onView = () => setViewTick((tick) => tick + 1)
    const onDouble = (event: MapMouseEvent) => {
      event.preventDefault()
      latest.current.onDraftClose?.()
    }
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))
      if (typing) return
      if (event.key === 'Enter') latest.current.onDraftClose?.()
      if (event.key === 'Backspace' || (event.key === 'z' && (event.ctrlKey || event.metaKey))) {
        event.preventDefault()
        latest.current.onCornerUndo?.()
      }
    }
    map.on('mousemove', onMove)
    map.on('mouseout', onOut)
    map.on('move', onView)
    map.on('dblclick', onDouble)
    window.addEventListener('keydown', onKey)
    return () => {
      map.off('mousemove', onMove)
      map.off('mouseout', onOut)
      map.off('move', onView)
      map.off('dblclick', onDouble)
      window.removeEventListener('keydown', onKey)
      quiet.forEach((handler, index) => {
        if (wereOn[index]) {
          handler.enable()
        }
      })
      setCursor(null)
    }
  }, [map, drawing])

  // The camera goes to what the participant picks, unless it is following the participant.
  useEffect(() => {
    if (map && reachLat !== undefined && reachLng !== undefined && latest.current.camera?.mode !== 'follow') {
      map.easeTo({ center: toLngLat({ lat: reachLat, lng: reachLng }), zoom: Math.max(map.getZoom(), 17), offset: [0, -40], duration: 600 })
    }
  }, [map, reachLat, reachLng])

  // Participant: the camera follows them (turned to where the phone faces, or north up), or frames
  // the whole festival. A finger on the map wins: the camera never moves under a gesture.
  const cameraMode = mini ? undefined : camera?.mode
  const cameraKey = camera?.key
  const followZoom = useRef(FOLLOW_ZOOM)
  const followPitch = useRef(FOLLOW_PITCH)
  const gesture = useRef(false)
  const lastMove = useRef<string | null>(null)
  useEffect(() => {
    if (!map || !cameraMode) {
      return
    }
    // A new mode, or the same button pressed again, moves slowly; following a step is quick. The
    // move counts as done only once it is made (following waits for a first position).
    const moveKey = `${cameraMode}:${cameraKey}`
    const switched = lastMove.current !== moveKey
    const quiet = reducedMotion()
    if (cameraMode === 'overview' && switched) {
      lastMove.current = moveKey
      map.fitBounds(frame, {
        padding: latest.current.framePadding,
        pitch: PITCH,
        bearing: view.current.bearing,
        duration: quiet ? 0 : 1000,
      })
      return
    }
    if (cameraMode !== 'follow' || meLat === undefined || meLng === undefined || (gesture.current && !switched)) {
      return
    }
    lastMove.current = moveKey
    map.easeTo({
      center: toLngLat({ lat: meLat, lng: meLng }),
      zoom: switched ? Math.max(followZoom.current, 17) : map.getZoom(),
      pitch: switched ? followPitch.current : map.getPitch(),
      bearing: meHeading ?? 0,
      offset: [0, map.getContainer().clientHeight * FOLLOW_LOW],
      duration: quiet ? 0 : switched ? 1000 : 450,
      // A step is followed at an even pace, so steps chain smoothly. (An `easing` key left
      // undefined would replace the library's default with nothing.)
      ...(switched ? {} : { easing: (t: number) => t }),
    })
  }, [map, cameraMode, cameraKey, meLat, meLng, meHeading, frame])

  // While following, the heading turns the map: the fingers only zoom and tilt it. A pan lets it go.
  useEffect(() => {
    if (!map || mini || !camera) {
      return
    }
    const following = cameraMode === 'follow'
    if (following) {
      map.touchZoomRotate.disableRotation()
      map.dragRotate.disable()
    } else {
      map.touchZoomRotate.enableRotation()
      map.dragRotate.enable()
    }
    type Gesture = { originalEvent?: Event }
    const fingers = (event: Gesture) => (typeof TouchEvent !== 'undefined' && event.originalEvent instanceof TouchEvent ? event.originalEvent.touches.length : 1)
    const onDragStart = (event: Gesture) => {
      // Two fingers zoom: the camera keeps following. One finger (or the mouse) moves the map away.
      if (event.originalEvent && following && fingers(event) < 2) {
        latest.current.onCameraFree?.()
      }
    }
    const onMoveStart = (event: Gesture) => {
      if (event.originalEvent) gesture.current = true
    }
    const onMoveEnd = () => {
      gesture.current = false
    }
    const onZoomEnd = (event: Gesture) => {
      if (event.originalEvent && following) followZoom.current = map.getZoom()
    }
    const onPitchEnd = (event: Gesture) => {
      if (event.originalEvent && following) followPitch.current = map.getPitch()
    }
    map.on('dragstart', onDragStart)
    map.on('movestart', onMoveStart)
    map.on('moveend', onMoveEnd)
    map.on('zoomend', onZoomEnd)
    map.on('pitchend', onPitchEnd)
    return () => {
      map.off('dragstart', onDragStart)
      map.off('movestart', onMoveStart)
      map.off('moveend', onMoveEnd)
      map.off('zoomend', onZoomEnd)
      map.off('pitchend', onPitchEnd)
    }
  }, [map, mini, camera, cameraMode])

  // The route's dashes flow towards the target. Changed in place, a few times a second: nothing re-renders.
  const routeShown = !mini && routeToLat !== undefined
  useEffect(() => {
    if (!map || !routeShown || reducedMotion()) {
      return
    }
    let step = 0
    const timer = window.setInterval(() => {
      if (document.hidden || !map.getLayer('route-line')) {
        return
      }
      step = (step + 1) % ROUTE_DASH_STEPS.length
      map.setPaintProperty('route-line', 'line-dasharray', ROUTE_DASH_STEPS[step])
    }, 80)
    return () => window.clearInterval(timer)
  }, [map, routeShown])

  // The corner map keeps the participant in the middle; without a position it shows the whole festival.
  useEffect(() => {
    if (!map || !mini) {
      return
    }
    if (meLat !== undefined && meLng !== undefined) {
      map.easeTo({ center: toLngLat({ lat: meLat, lng: meLng }), zoom: MINI_ZOOM, duration: 400 })
    } else {
      map.fitBounds(frame, { padding: 10, duration: 0 })
    }
  }, [map, mini, meLat, meLng, frame])

  // Organizer: when the corners of an outline become handles and the outline is small on the screen,
  // the map comes closer, so every handle has room for a finger.
  const handles = !mini && !drawing && Boolean(outline && onOutlineChange)
  useEffect(() => {
    const ring = latest.current.outline?.polygon
    if (!map || !handles || !ring || ring.length < 3) {
      return
    }
    const on = ring.map((corner) => map.project(toLngLat(corner)))
    const wide = Math.max(...on.map((point) => point.x)) - Math.min(...on.map((point) => point.x))
    const tall = Math.max(...on.map((point) => point.y)) - Math.min(...on.map((point) => point.y))
    if (Math.max(wide, tall) >= HANDLES_ROOM) {
      return
    }
    const bounds = ring.reduce((box, corner) => box.extend(toLngLat(corner)), new LngLatBounds())
    const padding = latest.current.framePadding
    map.fitBounds(bounds, {
      padding: { top: padding.top + 40, bottom: padding.bottom + 150, left: padding.left + 40, right: padding.right + 40 },
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      maxZoom: 19.5,
      duration: 600,
    })
  }, [map, handles])

  useEffect(() => {
    if (!map || recenterKey === undefined || recenterKey === 0) {
      return
    }
    const position = latest.current.me
    if (position) {
      map.easeTo({ center: toLngLat(position), zoom: Math.max(map.getZoom(), 17.5), pitch: PITCH, duration: 700 })
    } else {
      map.fitBounds(frame, { padding: latest.current.framePadding, pitch: PITCH, bearing: view.current.bearing, duration: 700 })
    }
  }, [map, recenterKey, frame])

  return (
    <div
      className={cn(
        'bf-play-map h-full w-full',
        mini && 'bf-play-map-mini pointer-events-none',
        (placing || pointing) && 'bf-org-picking',
        drawing && 'bf-org-drawing',
      )}
      ref={container}
      style={{ background: playMapPalette.land }}
    >
      {!map && !mini && <MapLoading perimeter={festival.perimeter} zones={zones} />}
      {map && drawing && draftCorners && draftCorners.length > 0 && (
        <DraftOutline cursor={cursor} points={draftCorners.map((corner) => map.project([corner.lng, corner.lat]))} />
      )}
      {map && (
        <>
          {/* What stands in a zone, drawn at its middle: a stage, a partner's stand, the prize desk. Under everything else. */}
          {!mini &&
            zones.map((zone) => {
              const art = landmarkArt(zone)
              return art && zone.isActive ? <Landmark art={art} key={zone.id} map={map} polygon={zone.polygon} /> : null
            })}
          {/* Organizer: how many festival-goers are in each zone right now. */}
          {!mini &&
            crowd &&
            zones.map((zone) => {
              const count = crowd[zone.id]
              return count && zone.isActive ? <CrowdBadge count={count} key={`crowd-${zone.id}`} map={map} polygon={zone.polygon} /> : null
            })}
          {me && <MeMarker look={meLook ?? null} map={map} me={me} mini={mini} />}
          {/* The organizer's announcements stand under the resources, so a bubble never hides something to take.
              The corner map of the camera view does not show them. */}
          {!mini &&
            announcements.map((announcement) => (
              <MapMarker
                anchor="bottom"
                key={announcement.id}
                layer={announcement.id === openAnnouncementId || announcement.id === selectedAnnouncementId ? 6 : 1}
                map={map}
                position={announcement.position}
              >
                <AnnouncementPin
                  announcement={announcement}
                  // The organizer's tap goes to the parent, which shows the details; a participant's opens the text here.
                  onToggle={() => {
                    if (onAnnouncement) {
                      onAnnouncement(announcement.id)
                      return
                    }
                    if (announcement.id !== openAnnouncementId) {
                      // The open bubble is wide: the map brings it to the middle, so none of it is cut by the screen's edge.
                      map.easeTo({ center: toLngLat(announcement.position), offset: [0, 70], duration: 500 })
                    }
                    setOpenAnnouncementId((open) => (open === announcement.id ? null : announcement.id))
                  }}
                  open={announcement.id === openAnnouncementId}
                  selected={announcement.id === selectedAnnouncementId}
                />
              </MapMarker>
            ))}
          {/* Organizer: the corners of the outline being decided, each a handle wide enough for a finger. */}
          {!mini &&
            !drawing &&
            outline &&
            onOutlineChange &&
            outline.polygon.map((corner, index) => (
              <CornerHandle
                index={index}
                key={index}
                map={map}
                onMove={(moved, to) => onOutlineChange(outline.polygon.map((point, at) => (at === moved ? to : point)))}
                position={corner}
              />
            ))}
          {/* A ring lying on the ground under the selected resource, pulsing: where to go. */}
          {!mini && selected && (
            <MapMarker anchor="center" flat key={`ring-${selected.id}`} layer={2} map={map} position={selected.position}>
              <span aria-hidden className="bf-target-ring">
                <span />
                <span />
              </span>
            </MapMarker>
          )}
          {spawns.map((spawn) =>
            !mini && onSpawnMove ? (
              <MovableSpawn key={spawn.id} map={map} onMove={onSpawnMove} onSelect={onSelect} selected={spawn.id === selectedId} spawn={spawn} />
            ) : (
              <MapMarker anchor="bottom" key={spawn.id} layer={spawn.id === selectedId ? 4 : 3} map={map} position={spawn.position}>
                {mini ? (
                  <MiniPin spawn={spawn} />
                ) : (
                  <SpawnPin onSelect={onSelect} selected={spawn.id === selectedId} spawn={spawn} />
                )}
              </MapMarker>
            ),
          )}
        </>
      )}
    </div>
  )
}

type MapMarkerProps = {
  map: MapLibreMap
  position: LatLng
  anchor: PositionAnchor
  /** Stacking order among markers: the participant under the resources, under the selected one. */
  layer: number
  /** Lies on the ground and turns with the map, instead of facing the screen. */
  flat?: boolean
  /** Degrees clockwise from north; only meaningful when `flat`. */
  rotation?: number
  children: ReactNode
}

/** Puts React content at a place on the map, as an HTML marker. */
function MapMarker({ map, position, anchor, layer, flat = false, rotation = 0, children }: MapMarkerProps) {
  const [element] = useState(() => {
    const created = document.createElement('div')
    created.setAttribute(MARKER_ATTRIBUTE, '')
    return created
  })
  const marker = useRef<Marker | null>(null)
  const first = useRef(position)

  useEffect(() => {
    const alignment = flat ? 'map' : 'viewport'
    const created = new Marker({ element, anchor, pitchAlignment: alignment, rotationAlignment: alignment })
      .setLngLat(toLngLat(first.current))
      .addTo(map)
    marker.current = created
    return () => {
      marker.current = null
      created.remove()
    }
  }, [map, element, anchor, flat])

  const { lat, lng } = position
  useEffect(() => {
    first.current = { lat, lng }
    marker.current?.setLngLat(toLngLat({ lat, lng }))
  }, [lat, lng])

  useEffect(() => {
    marker.current?.setRotation(rotation)
  }, [rotation])

  useEffect(() => {
    const placed = marker.current?.getElement()
    if (placed) {
      placed.style.zIndex = String(layer)
    }
  }, [layer])

  return createPortal(children, element)
}

/**
 * Shown over the map while its first tiles come: the festival's own shape, softly breathing, and a
 * short line. Drawn from the festival's outline alone, so it needs nothing from the network.
 */
function MapLoading({ perimeter, zones }: { perimeter: LatLng[]; zones: Zone[] }) {
  const shape = useMemo(() => {
    const rings = [perimeter, ...zones.map((zone) => zone.polygon)].filter((ring) => ring.length >= 3)
    const all = rings.flat()
    if (all.length === 0) return null
    const lat0 = all.reduce((sum, point) => sum + point.lat, 0) / all.length
    const scale = Math.cos((lat0 * Math.PI) / 180)
    const xs = all.map((point) => point.lng * scale)
    const ys = all.map((point) => -point.lat)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1
    const toPoints = (ring: LatLng[]) =>
      ring.map((point) => `${(((point.lng * scale - minX) / size) * 100).toFixed(1)},${(((-point.lat - minY) / size) * 100).toFixed(1)}`).join(' ')
    return {
      perimeter: perimeter.length >= 3 ? toPoints(perimeter) : null,
      zones: zones.filter((zone) => zone.polygon.length >= 3).map((zone) => ({ id: zone.id, forbidden: zone.kind === 'Forbidden', points: toPoints(zone.polygon) })),
    }
  }, [perimeter, zones])
  return (
    <div className="bf-map-loading" role="status">
      {shape && (
        <svg aria-hidden className="bf-map-loading-shape" viewBox="-6 -6 112 112">
          {shape.zones.map((zone) => (
            <polygon className={zone.forbidden ? 'bf-map-loading-off' : undefined} key={zone.id} points={zone.points} />
          ))}
          {shape.perimeter && <polygon className="bf-map-loading-edge" points={shape.perimeter} />}
        </svg>
      )}
      <span>Se încarcă harta festivalului…</span>
    </div>
  )
}

/** Which picture marks a zone on the map, if any: every stage, and the partners' corner and the prize desk of the prepared festival. */
function landmarkArt(zone: Zone): 'stage' | 'sponsor_stand' | 'prize_stand' | null {
  if (zone.kind === 'Forbidden') return null
  if (zone.kind === 'Stage') return 'stage'
  if (zone.key === 'sponsor-corner') return 'sponsor_stand'
  if (zone.key === 'prize-point') return 'prize_stand'
  return null
}

/** The middle of an outline, weighted by the ground it covers, so a long zone's mark sits inside it. */
function outlineMiddle(polygon: LatLng[]): LatLng {
  let twice = 0
  let lat = 0
  let lng = 0
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const cross = polygon[j].lng * polygon[i].lat - polygon[i].lng * polygon[j].lat
    twice += cross
    lng += (polygon[j].lng + polygon[i].lng) * cross
    lat += (polygon[j].lat + polygon[i].lat) * cross
  }
  if (Math.abs(twice) < 1e-14) {
    return { lat: polygon.reduce((sum, point) => sum + point.lat, 0) / polygon.length, lng: polygon.reduce((sum, point) => sum + point.lng, 0) / polygon.length }
  }
  return { lat: lat / (3 * twice), lng: lng / (3 * twice) }
}

/**
 * A zone's landmark: a picture standing just above the zone's name, at its middle. Only a sign:
 * taps go through it to the map and to the name under it. Drawn once the picture has loaded.
 */
function Landmark({ map, polygon, art }: { map: MapLibreMap; polygon: LatLng[]; art: string }) {
  const ready = useMarkerArt(art)
  const key = JSON.stringify(polygon)
  // Halfway from the middle to the zone's northern corner: the middle is where the organizer usually
  // puts a resource, and the resource's picture would hide the landmark.
  const middle = useMemo(() => {
    const ring = JSON.parse(key) as LatLng[]
    const centre = outlineMiddle(ring)
    const north = ring.reduce((best, point) => (point.lat > best.lat ? point : best), ring[0])
    return { lat: centre.lat + (north.lat - centre.lat) * 0.5, lng: centre.lng + (north.lng - centre.lng) * 0.5 }
  }, [key])
  if (!ready) return null
  return (
    <MapMarker anchor="bottom" layer={0} map={map} position={middle}>
      <span aria-hidden className="bf-lm">
        <img alt="" draggable={false} src={markerArtUrl(art)} />
      </span>
    </MapMarker>
  )
}

/**
 * Organizer: one corner of the outline that is being decided. The dot is small; what a finger
 * takes hold of is 44 px wide. While it is dragged the map stays still.
 */
function CornerHandle({
  map,
  position,
  index,
  onMove,
}: {
  map: MapLibreMap
  position: LatLng
  index: number
  onMove: (index: number, to: LatLng) => void
}) {
  const latest = useRef({ index, onMove })
  useEffect(() => {
    latest.current = { index, onMove }
  })
  const marker = useRef<Marker | null>(null)
  const first = useRef(position)

  useEffect(() => {
    const element = document.createElement('div')
    element.setAttribute(MARKER_ATTRIBUTE, '')
    element.className = 'bf-corner'
    element.appendChild(document.createElement('span'))
    const created = new Marker({ element, anchor: 'center', draggable: true }).setLngLat(toLngLat(first.current)).addTo(map)
    created.getElement().style.zIndex = '8'
    created.on('drag', () => {
      const at = created.getLngLat()
      latest.current.onMove(latest.current.index, { lat: at.lat, lng: at.lng })
    })
    marker.current = created
    return () => {
      marker.current = null
      created.remove()
    }
  }, [map])

  // Also while it is dragged: the parent may hold a corner back (at the festival's edge), and the handle follows the corner.
  const { lat, lng } = position
  useEffect(() => {
    first.current = { lat, lng }
    marker.current?.setLngLat(toLngLat({ lat, lng }))
  }, [lat, lng])

  return null
}

/** How long a finger rests on a resource before it lifts off to be moved, and how far it may slip meanwhile. */
/**
 * Organizer: the live count of one zone, a little south of its middle (the landmark sits north of it):
 * a people sign and the number, warmer as the zone fills; "<N" when under the anonymity threshold.
 */
function CrowdBadge({ map, polygon, count }: { map: MapLibreMap; polygon: LatLng[]; count: { active: number | null; demo: number; level: number } }) {
  const key = JSON.stringify(polygon)
  const spot = useMemo(() => {
    const ring = JSON.parse(key) as LatLng[]
    const centre = outlineMiddle(ring)
    const south = ring.reduce((best, point) => (point.lat < best.lat ? point : best), ring[0])
    return { lat: centre.lat + (south.lat - centre.lat) * 0.55, lng: centre.lng + (south.lng - centre.lng) * 0.55 }
  }, [key])
  const hot = count.active !== null && count.level >= 0.6
  return (
    <MapMarker anchor="center" layer={1} map={map} position={spot}>
      <span aria-label={count.active === null ? 'Sub pragul de anonimat' : `${count.active} festivalieri`} className="bf-crowd" data-hot={hot} data-zero={count.active === 0}>
        <svg aria-hidden fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="14">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <span>{count.active === null ? 'puțini' : count.active}</span>
      </span>
    </MapMarker>
  )
}

/** A click this close to the first corner (in pixels) closes the outline being drawn. */
const CLOSE_ON_FIRST_PX = 16

/**
 * The outline being drawn: the sides placed so far, a dashed line from the last corner to the mouse
 * and back to the first (how it would close), and the corners, the first one larger (a click on it closes).
 */
function DraftOutline({ points, cursor }: { points: { x: number; y: number }[]; cursor: { x: number; y: number } | null }) {
  const path = points.map((point) => `${point.x},${point.y}`).join(' ')
  const last = points[points.length - 1]
  const first = points[0]
  const closing = cursor && points.length >= 2 ? `${last.x},${last.y} ${cursor.x},${cursor.y} ${first.x},${first.y}` : cursor ? `${last.x},${last.y} ${cursor.x},${cursor.y}` : null
  return (
    <svg aria-hidden className="bf-draw">
      {points.length >= 3 && <polygon className="bf-draw-fill" points={path} />}
      {points.length > 1 && <polyline className="bf-draw-casing" points={path} />}
      {points.length > 1 && <polyline className="bf-draw-line" points={path} />}
      {closing && <polyline className="bf-draw-next" points={closing} />}
      {points.map((point, index) => (
        <circle className={index === 0 ? 'bf-draw-first' : 'bf-draw-corner'} cx={point.x} cy={point.y} key={index} r={index === 0 ? 8 : 5} />
      ))}
    </svg>
  )
}

const HOLD_MS = 450
const HOLD_SLIP_PX = 10

type MovableSpawnProps = {
  map: MapLibreMap
  spawn: MapSpawn
  selected: boolean
  onSelect?: (spawnId: string) => void
  onMove: (spawnId: string, to: LatLng) => Promise<unknown> | void
}

/**
 * Organizer: a resource that a held finger (or mouse) lifts off the map and drags to another place.
 * A short tap still selects it, and a finger that slides at once still moves the map. While it is
 * dragged the map stays still. Where it is let go goes to the parent, and the resource waits there
 * until the server has answered: moved for good, or back where it was.
 */
function MovableSpawn({ map, spawn, selected, onSelect, onMove }: MovableSpawnProps) {
  const [dragAt, setDragAt] = useState<LatLng | null>(null)
  const [droppedAt, setDroppedAt] = useState<LatLng | null>(null)
  const hold = useRef<HTMLSpanElement>(null)
  // A lifted resource must not also count as a tap on it when the finger comes up.
  const swallowClick = useRef(false)
  const latest = useRef({ spawn, onMove })
  useEffect(() => {
    latest.current = { spawn, onMove }
  })

  useEffect(() => {
    const element = hold.current
    if (!element) return
    const container = map.getCanvasContainer()
    let timer: number | undefined
    let start: { x: number; y: number; id: number } | null = null
    let offset = { x: 0, y: 0 }
    let lifted = false
    let frozen: { move: { enable: () => void }; wasOn: boolean }[] = []

    const freeze = () => {
      const moves = [map.dragPan, map.dragRotate, map.touchPitch, map.touchZoomRotate, map.doubleClickZoom, map.boxZoom]
      frozen = moves.map((move) => ({ move, wasOn: move.isEnabled() }))
      moves.forEach((move) => move.disable())
    }
    const thaw = () => {
      frozen.forEach(({ move, wasOn }) => wasOn && move.enable())
      frozen = []
    }
    // The finger keeps the grip it took: the resource's foot follows it at the same distance.
    const toMap = (event: PointerEvent): LatLng => {
      const box = container.getBoundingClientRect()
      const at = map.unproject([event.clientX - box.left - offset.x, event.clientY - box.top - offset.y])
      return { lat: at.lat, lng: at.lng }
    }
    const reset = () => {
      window.clearTimeout(timer)
      timer = undefined
      start = null
    }
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
      // A lift that ended without a click leaves nothing to swallow for this new press.
      swallowClick.current = false
      start = { x: event.clientX, y: event.clientY, id: event.pointerId }
      timer = window.setTimeout(() => {
        if (!start) return
        lifted = true
        swallowClick.current = true
        freeze()
        const box = container.getBoundingClientRect()
        const foot = map.project(toLngLat(latest.current.spawn.position))
        offset = { x: start.x - box.left - foot.x, y: start.y - box.top - foot.y }
        try {
          element.setPointerCapture(start.id)
        } catch {
          // The finger already left: the up event ends it.
        }
        navigator.vibrate?.(25)
        setDragAt(latest.current.spawn.position)
      }, HOLD_MS)
    }
    const onPointerMove = (event: PointerEvent) => {
      if (lifted) {
        event.preventDefault()
        event.stopPropagation()
        setDragAt(toMap(event))
      } else if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > HOLD_SLIP_PX) {
        reset()
      }
    }
    const onUp = (event: PointerEvent) => {
      if (lifted) {
        event.preventDefault()
        event.stopPropagation()
        lifted = false
        const travelled = start ? Math.hypot(event.clientX - start.x, event.clientY - start.y) : 0
        const at = toMap(event)
        try {
          element.releasePointerCapture(event.pointerId)
        } catch {
          // Not captured any more: nothing to release.
        }
        thaw()
        setDragAt(null)
        // Held and let go on the spot: nothing to ask the server.
        if (travelled > HOLD_SLIP_PX) {
          setDroppedAt(at)
          Promise.resolve(latest.current.onMove(latest.current.spawn.id, at))
            .catch(() => undefined)
            .finally(() => setDroppedAt(null))
        }
      }
      reset()
    }
    const onCancel = () => {
      if (lifted) {
        lifted = false
        thaw()
        setDragAt(null)
      }
      reset()
    }
    const noMenu = (event: Event) => event.preventDefault()
    element.addEventListener('pointerdown', onDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onUp)
    element.addEventListener('pointercancel', onCancel)
    element.addEventListener('contextmenu', noMenu)
    return () => {
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onUp)
      element.removeEventListener('pointercancel', onCancel)
      element.removeEventListener('contextmenu', noMenu)
      window.clearTimeout(timer)
      if (lifted) thaw()
    }
  }, [map])

  const lifted = dragAt !== null
  return (
    <MapMarker anchor="bottom" layer={lifted || droppedAt ? 6 : selected ? 4 : 3} map={map} position={dragAt ?? droppedAt ?? spawn.position}>
      <span
        className={cn('bf-movable', lifted && 'bf-moving', droppedAt && 'bf-move-wait')}
        onClickCapture={(event) => {
          if (swallowClick.current) {
            swallowClick.current = false
            event.stopPropagation()
            event.preventDefault()
          }
        }}
        ref={hold}
      >
        <SpawnPin onSelect={onSelect} selected={selected} spawn={spawn} />
      </span>
    </MapMarker>
  )
}

type SpawnPinProps = {
  spawn: MapSpawn
  selected: boolean
  onSelect?: (spawnId: string) => void
}

/** A resource standing on the map: the object itself on a small plate, with its name when it matters. */
// Kept as it is while only the participant's heading changes: the map screen re-renders with the
// compass up to ten times a second, and the pictures need not.
const SpawnPin = memo(function SpawnPin({ spawn, selected, onSelect }: SpawnPinProps) {
  // Characters are tall and narrow: drawn a little larger, they weigh the same as a chest.
  const size = (spawn.kind === 'Npc' ? 68 : 60) + (selected ? 16 : 0)
  const greyed = spawn.claimed && !hasTakenArt(spawn.assetKey)
  return (
    <button
      aria-label={spawn.claimed ? `${spawn.name}, luat deja` : spawn.note ? `${spawn.name}, ${spawn.note}` : spawn.name}
      aria-pressed={selected}
      className={cn(
        'bf-pin',
        selected && 'bf-pin-selected',
        spawn.claimed && 'bf-pin-claimed',
        greyed && 'bf-pin-greyed',
        spawn.closed && 'bf-rule-closed',
        // Organizer only (participants receive published resources): not published yet, or taken off the map.
        spawn.status === 'Draft' && 'bf-org-draft',
        spawn.status === 'Disabled' && 'bf-org-off',
      )}
      onClick={() => onSelect?.(spawn.id)}
      style={{ '--bf-kind': kindColor[spawn.kind] } as CSSProperties}
      type="button"
    >
      <span className="bf-pin-body">
        <span aria-hidden className="bf-pin-plate" />
        <span className="bf-pin-art">
          <SpawnArt assetKey={spawn.assetKey} claimed={spawn.claimed} kind={spawn.kind} size={size} />
        </span>
        {spawn.claimed && (
          <span aria-hidden className="bf-pin-check">
            <svg fill="none" height="12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2" viewBox="0 0 24 24" width="12">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
      </span>
      {spawn.note && (
        <span className={cn('bf-rule-note', spawn.closed === 'exhausted' && 'bf-rule-note-out')}>
          {spawn.closed === 'notYet' && (
            <svg aria-hidden fill="none" height="12" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" viewBox="0 0 24 24" width="12">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5" />
            </svg>
          )}
          {spawn.note}
        </span>
      )}
      {(spawn.kind === 'Npc' || selected) && <span className="bf-pin-name">{spawn.name}</span>}
    </button>
  )
})

/**
 * One of the organizer's announcements: a speech bubble standing at its point. Folded, it is one
 * line; a tap opens the whole text with the hours it is shown between.
 */
function AnnouncementPin({
  announcement,
  open,
  selected = false,
  onToggle,
}: {
  announcement: MapAnnouncement
  open: boolean
  /** Organizer: its details are open next to the map. */
  selected?: boolean
  onToggle: () => void
}) {
  const art = useMarkerArt('announcement')
  // Organizer only: why participants do not see it right now.
  const tag = announcement.draft ? 'nesalvat' : announcement.hidden === 'later' ? 'mai târziu' : announcement.hidden === 'ended' ? 'încheiat' : null
  return (
    <button
      aria-expanded={open}
      aria-label={`Anunț de la organizator: ${announcement.text}${announcement.hours ? `, ${announcement.hours}` : ''}${tag ? `, ${tag}` : ''}`}
      className={cn(
        'bf-ann',
        open && 'bf-ann-open',
        selected && 'bf-ann-selected',
        announcement.hidden && 'bf-ann-dim',
        announcement.draft && 'bf-ann-draft',
      )}
      onClick={onToggle}
      type="button"
    >
      <span className="bf-ann-bubble">
        {art ? (
          <img alt="" className="bf-ann-art" draggable={false} src={markerArtUrl('announcement')} />
        ) : (
          <svg aria-hidden className="bf-ann-icon" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24">
            <path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z" />
            <path d="M16.5 9a4 4 0 0 1 0 6" />
            <path d="M19.5 6.5a8 8 0 0 1 0 11" />
          </svg>
        )}
        <span className="bf-ann-body">
          {open && <span className="bf-ann-from">Anunț de la organizator</span>}
          <span className="bf-ann-text">{announcement.text}</span>
          {open && announcement.hours && <span className="bf-ann-hours">Se vede {announcement.hours}</span>}
        </span>
        {tag && <span className="bf-ann-tag">{tag}</span>}
      </span>
      <span aria-hidden className="bf-ann-tail" />
    </button>
  )
}

/** The same object, small and still, for the corner map. */
function MiniPin({ spawn }: { spawn: MapSpawn }) {
  const greyed = (spawn.claimed && !hasTakenArt(spawn.assetKey)) || Boolean(spawn.closed)
  return (
    <span aria-hidden className={cn('bf-mini-pin', greyed && 'bf-mini-pin-greyed')}>
      <SpawnArt assetKey={spawn.assetKey} claimed={spawn.claimed} kind={spawn.kind} size={spawn.kind === 'Npc' ? 30 : 26} />
    </span>
  )
}

/** The participant: a puck lying on the ground, with a wedge showing where the phone points. */
/**
 * Where the participant is. On the big map: their avatar standing on the spot and, when the phone
 * gives a direction, a navigation arrow lying on the ground. On the corner map, and until the
 * avatar's picture is ready, a plain dot with a light wedge.
 */
function MeMarker({ map, me, mini, look }: { map: MapLibreMap; me: PlayerPosition; mini: boolean; look: AvatarLook | null }) {
  const heading = typeof me.heading === 'number' ? me.heading : null
  const [figureReady, setFigureReady] = useState(false)
  const onReady = useCallback((ready: boolean) => setFigureReady(ready), [])
  const asFigure = !mini && figureReady

  return (
    <>
      {asFigure ? (
        heading !== null && (
          <MapMarker anchor="center" flat layer={5} map={map} position={me} rotation={heading}>
            <MeArrow />
          </MapMarker>
        )
      ) : (
        <MapMarker anchor="center" flat layer={mini ? 5 : 2} map={map} position={me} rotation={heading ?? 0}>
          <span aria-label="Poziția ta" className={cn('bf-me', mini && 'bf-me-mini')} role="img">
            {heading !== null && <span aria-hidden className="bf-me-wedge" />}
            <span aria-hidden className="bf-me-dot" />
          </span>
        </MapMarker>
      )}
      {!mini && (
        // Above every pin, as in a navigation app; it lets taps through to the resources under it.
        <MapMarker anchor="center" layer={6} map={map} position={me}>
          <MeFigure look={look} onReady={onReady} />
        </MapMarker>
      )}
      {me.isDemo && !mini && (
        <MapMarker anchor="top" layer={6} map={map} position={me}>
          <span className="bf-me-tag">demo</span>
        </MapMarker>
      )}
    </>
  )
}
