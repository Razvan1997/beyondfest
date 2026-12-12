import {
  AdvancedMarker,
  APIProvider,
  Circle,
  Map as GoogleMap,
  Polygon,
  Polyline,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps'
import { useEffect, useMemo, useState } from 'react'
import { useMarkerArt } from '@/shared/markerArt'
import {
  announcementHtml,
  kindColor,
  mapColors,
  MARKER_SIZE,
  markerHtml,
  outsideVeil,
  zoneColor,
  zoneLabelPosition,
  type LatLng,
  type WorldMapProps,
} from '@/shared/world'

type Props = WorldMapProps & {
  apiKey: string
  /** Called when Google Maps cannot be loaded or refuses the key, so the caller can show another map. */
  onUnavailable: () => void
}

type MapStyle = 'satellite' | 'roadmap'

/** The organizer's map on Google Maps: satellite imagery under the festival's zones and resources. */
export default function GoogleWorldMap({ apiKey, onUnavailable, ...map }: Props) {
  return (
    <APIProvider apiKey={apiKey} onError={onUnavailable}>
      <LoadWatcher onUnavailable={onUnavailable} />
      <Canvas {...map} />
    </APIProvider>
  )
}

function LoadWatcher({ onUnavailable }: { onUnavailable: () => void }) {
  const status = useApiLoadingStatus()
  useEffect(() => {
    if (status === 'FAILED' || status === 'AUTH_FAILURE') onUnavailable()
  }, [status, onUnavailable])
  return null
}

function Canvas({
  festival,
  zones,
  spawns,
  placing,
  pointing,
  selectedId,
  announcements = [],
  selectedAnnouncementId,
  onAnnouncement,
  onMapClick,
  onSelect,
}: WorldMapProps) {
  const megaphone = useMarkerArt('announcement')
  const [cursor, setCursor] = useState<LatLng | null>(null)
  const [style, setStyle] = useState<MapStyle>('satellite')
  const selected = spawns.find((spawn) => spawn.id === selectedId)

  const perimeter = useMemo(() => [...festival.perimeter, festival.perimeter[0]], [festival.perimeter])
  const veil = useMemo(() => {
    const { outer, hole } = outsideVeil(festival)
    return [outer, hole]
  }, [festival])
  const bounds = useMemo(() => {
    const lats = festival.perimeter.map((point) => point.lat)
    const lngs = festival.perimeter.map((point) => point.lng)
    return { north: Math.max(...lats), south: Math.min(...lats), east: Math.max(...lngs), west: Math.min(...lngs), padding: 56 }
  }, [festival.perimeter])

  return (
    <GoogleMap
      className="h-full w-full"
      clickableIcons={false}
      colorScheme="DARK"
      defaultBounds={bounds}
      disableDefaultUI
      draggableCursor={placing || pointing ? 'crosshair' : undefined}
      gestureHandling="greedy"
      // Advanced (HTML) markers need a map id; this is Google's documented id for development and demos.
      mapId="DEMO_MAP_ID"
      mapTypeId={style}
      onClick={(event) => event.detail.latLng && onMapClick?.(event.detail.latLng)}
      onMousemove={(event) => placing && setCursor(event.detail.latLng)}
      tilt={0}
    >
      <Controls onStyle={setStyle} style={style} />

      {/* Everything outside the festival is dimmed, so the eye goes to where things can be placed. */}
      <Polygon clickable={false} fillColor="#07080b" fillOpacity={style === 'satellite' ? 0.62 : 0.5} paths={veil} strokeOpacity={0} />
      <Polyline clickable={false} path={perimeter} strokeColor={mapColors.perimeter} strokeOpacity={0.9} strokeWeight={2} />

      {zones.map((zone) => (
        <Polygon
          clickable={false}
          fillColor={zoneColor(zone)}
          fillOpacity={!zone.isActive ? 0.05 : zone.kind === 'Forbidden' ? 0.42 : 0.24}
          key={zone.id}
          paths={zone.polygon}
          strokeColor={zoneColor(zone)}
          strokeOpacity={zone.isActive ? 1 : 0.45}
          strokeWeight={zone.kind === 'Forbidden' ? 3 : 2.5}
        />
      ))}

      {zones.map((zone) => (
        <AdvancedMarker anchorLeft="0%" anchorTop="0%" key={zone.id} position={zoneLabelPosition(zone)} zIndex={1}>
          <div
            className="pointer-events-none mt-2 ml-2 flex items-center gap-1.5 rounded-full border bg-background/85 px-2.5 py-1 text-[12px] font-bold whitespace-nowrap shadow-lg"
            style={{ color: zoneColor(zone), borderColor: `${zoneColor(zone)}66` }}
          >
            <span className="size-1.5 rounded-full" style={{ background: zoneColor(zone) }} />
            {zone.name}
            {!zone.isActive && ' · oprită'}
          </div>
        </AdvancedMarker>
      ))}

      {selected && (
        <Circle
          center={selected.position}
          clickable={false}
          fillColor={kindColor[selected.kind]}
          fillOpacity={0.16}
          radius={selected.radiusMeters}
          strokeColor={kindColor[selected.kind]}
          strokeOpacity={0.95}
          strokeWeight={1.5}
        />
      )}

      {placing && cursor && (
        <Circle
          center={cursor}
          clickable={false}
          fillColor={kindColor[placing.kind]}
          fillOpacity={0.12}
          radius={placing.radiusMeters}
          strokeColor={kindColor[placing.kind]}
          strokeOpacity={0.85}
          strokeWeight={1.5}
        />
      )}

      {/* Announcements stand under the resources, so a bubble never hides something that can be taken. */}
      {announcements.map((announcement) => (
        <AdvancedMarker
          key={announcement.id}
          onClick={() => onAnnouncement?.(announcement.id)}
          position={announcement.position}
          title={announcement.text}
          zIndex={announcement.id === selectedAnnouncementId ? 40 : 5}
        >
          {/* A box without a size at the point itself; the bubble is drawn above it. */}
          <div
            className="relative size-0"
            dangerouslySetInnerHTML={{ __html: announcementHtml(announcement, announcement.id === selectedAnnouncementId, megaphone) }}
          />
        </AdvancedMarker>
      ))}

      {spawns.map((spawn) => (
        <AdvancedMarker
          anchorLeft="-50%"
          anchorTop={`-${MARKER_SIZE / 2}px`}
          key={spawn.id}
          onClick={() => onSelect?.(spawn.id)}
          position={spawn.position}
          title={spawn.name}
          zIndex={spawn.id === selectedId ? 30 : 10}
        >
          <div className="flex flex-col items-center">
            {/* bf-we-hit: on a phone the area that answers a tap is wider than the disc (worldEditor.css). */}
            <span className="bf-we-hit relative inline-flex" dangerouslySetInnerHTML={{ __html: markerHtml(spawn.kind, spawn.status, spawn.id === selectedId) }} />
            {spawn.note && (
              <span className="mt-1 rounded-full border border-border bg-background/90 px-2 font-mono text-[11px] leading-[17px] font-bold whitespace-nowrap text-foreground tabular-nums shadow-lg">
                {spawn.note}
              </span>
            )}
            {(spawn.kind === 'Npc' || spawn.id === selectedId) && (
              <span className="mt-1.5 rounded-full bg-background/85 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-foreground shadow-lg">
                {spawn.name}
              </span>
            )}
          </div>
        </AdvancedMarker>
      ))}
    </GoogleMap>
  )
}

/** Map style and zoom, drawn in the app's own look instead of Google's default buttons. */
function Controls({ style, onStyle }: { style: MapStyle; onStyle: (style: MapStyle) => void }) {
  const map = useMap()
  const zoomBy = (delta: number) => map?.setZoom((map.getZoom() ?? 18) + delta)
  const option = (value: MapStyle, label: string) => (
    <button
      aria-pressed={style === value}
      className={
        style === value
          ? 'h-10 rounded-lg bg-primary px-3 text-[13px] font-bold text-primary-foreground lg:h-8'
          : 'h-10 rounded-lg px-3 text-[13px] font-semibold text-muted-foreground hover:text-foreground lg:h-8'
      }
      onClick={() => onStyle(value)}
      type="button"
    >
      {label}
    </button>
  )

  return (
    <>
      {/* On a phone the organizer's counters run along the top edge: the switch sits under them. */}
      <div className="absolute top-14 left-3 flex gap-1 rounded-xl border border-border bg-background/90 p-1 shadow-lg lg:top-3">
        {option('satellite', 'Satelit')}
        {option('roadmap', 'Hartă')}
      </div>
      {/* Two fingers zoom on a phone; the buttons are for a mouse. */}
      <div className="absolute right-3 bottom-7 hidden flex-col overflow-hidden rounded-xl border border-border bg-background/90 shadow-lg lg:flex">
        <button aria-label="Apropie" className="size-10 text-xl font-bold hover:bg-secondary" onClick={() => zoomBy(1)} type="button">
          +
        </button>
        <button aria-label="Depărtează" className="size-10 border-t border-border text-xl font-bold hover:bg-secondary" onClick={() => zoomBy(-1)} type="button">
          −
        </button>
      </div>
    </>
  )
}
