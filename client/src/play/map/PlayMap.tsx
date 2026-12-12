import 'maplibre-gl/dist/maplibre-gl.css'
import '@/play/map/mapExtras.css'
import { LngLatBounds, MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource, type PositionAnchor } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import {
  accuracyData,
  HATCH_IMAGE,
  hatchImage,
  overlaySources,
  perimeterData,
  playMapPalette,
  playMapStyle,
  reachData,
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

// The bundler does not see the library's own worker file, so it is named here.
setWorkerUrl(workerUrl)

/** If the map has not drawn itself by then, the parent shows the simple map instead. */
const LOAD_TIMEOUT_MS = 5000
/** Room kept free for the top bar and the bottom sheet when the festival is framed. */
const FRAME_PADDING = { top: 104, bottom: 128, left: 18, right: 18 }
const PITCH = 48
/** A slight turn, so the map reads as a place seen from somewhere and not as a diagram. */
const SKEW = -14
const MARKER_ATTRIBUTE = 'data-bf-marker'
/** How close the small corner map looks at the participant. */
const MINI_ZOOM = 17

function festivalBounds(perimeter: LatLng[]): LngLatBounds {
  return perimeter.reduce((bounds, point) => bounds.extend(toLngLat(point)), new LngLatBounds())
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
 * `pointing`), and an announcement tells the parent it was tapped (`onAnnouncement`) instead of
 * opening on the map.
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
  me,
  meLook,
  recenterKey,
  onMapClick,
  onSelect,
  onAnnouncement,
  onUnavailable,
  variant = 'full',
}: WorldMapProps) {
  const mini = variant === 'mini'
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  // The announcement whose whole text is open. A tap anywhere else on the map, or on a resource, folds it back.
  const [openAnnouncementId, setOpenAnnouncementId] = useState<string | null>(null)
  const selected = spawns.find((spawn) => spawn.id === selectedId)

  // Built from plain numbers, so a parent that re-renders does not redraw the map for nothing.
  const reachLat = selected?.position.lat
  const reachLng = selected?.position.lng
  const reachRadius = selected?.radiusMeters
  const meLat = me?.lat
  const meLng = me?.lng
  const meAccuracy = me?.accuracyMeters
  const overlay: OverlayData = useMemo(
    () => ({
      veil: veilData(festival),
      perimeter: perimeterData(festival),
      zones: zonesData(zones),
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
    }),
    [festival, zones, reachLat, reachLng, reachRadius, meLat, meLng, meAccuracy],
  )

  // The map is created once per festival; what changes later reaches it through these.
  const latest = useRef({ overlay, me, onMapClick, onUnavailable, framePadding })
  useEffect(() => {
    latest.current = { overlay, me, onMapClick, onUnavailable, framePadding }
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

    // The corner map is flat and north-up: at that size a tilt only costs legibility.
    const bearing = mini ? 0 : framingBearing(frame, element)
    const pitch = mini ? 0 : PITCH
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
    const timer = window.setTimeout(() => giveUp(`no first frame after ${LOAD_TIMEOUT_MS} ms`), LOAD_TIMEOUT_MS)
    created.on('error', (event) => giveUp(event.error))
    created.on('styleimagemissing', (event) => {
      const image = event.id === HATCH_IMAGE ? hatchImage() : null
      if (image && !created.hasImage(HATCH_IMAGE)) {
        created.addImage(HATCH_IMAGE, image, { pixelRatio: 2 })
      }
    })
    created.on('click', (event) => {
      // A tap on a marker is the marker's own business.
      const target = event.originalEvent.target
      if (target instanceof Element && target.closest(`[${MARKER_ATTRIBUTE}]`)) {
        return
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

  // The camera follows what the participant picks.
  useEffect(() => {
    if (map && reachLat !== undefined && reachLng !== undefined) {
      map.easeTo({ center: toLngLat({ lat: reachLat, lng: reachLng }), zoom: Math.max(map.getZoom(), 17), offset: [0, -40], duration: 600 })
    }
  }, [map, reachLat, reachLng])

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
      className={cn('bf-play-map h-full w-full', mini && 'bf-play-map-mini pointer-events-none', (placing || pointing) && 'bf-org-picking')}
      ref={container}
      style={{ background: playMapPalette.land }}
    >
      {map && (
        <>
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
          {spawns.map((spawn) => (
            <MapMarker anchor="bottom" key={spawn.id} layer={spawn.id === selectedId ? 4 : 3} map={map} position={spawn.position}>
              {mini ? (
                <MiniPin spawn={spawn} />
              ) : (
                <SpawnPin onSelect={onSelect} selected={spawn.id === selectedId} spawn={spawn} />
              )}
            </MapMarker>
          ))}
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

type SpawnPinProps = {
  spawn: MapSpawn
  selected: boolean
  onSelect?: (spawnId: string) => void
}

/** A resource standing on the map: the object itself on a small plate, with its name when it matters. */
function SpawnPin({ spawn, selected, onSelect }: SpawnPinProps) {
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
}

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
