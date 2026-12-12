import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useMemo } from 'react'
import { Circle, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMapEvents } from 'react-leaflet'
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

const toTuple = (point: LatLng): [number, number] => [point.lat, point.lng]

function ClickLayer({ onMapClick }: { onMapClick: (position: LatLng) => void }) {
  useMapEvents({ click: (event) => onMapClick({ lat: event.latlng.lat, lng: event.latlng.lng }) })
  return null
}

/**
 * The festival on OpenStreetMap tiles: the participant's map, and the organizer's map when
 * the festival's own map cannot start (no WebGL, no tiles). Read-only unless click handlers are given.
 */
export default function LeafletWorldMap({
  festival,
  zones,
  spawns,
  selectedId,
  announcements = [],
  selectedAnnouncementId,
  onAnnouncement,
  onMapClick,
  onSelect,
}: WorldMapProps) {
  const megaphone = useMarkerArt('announcement')
  const bounds = useMemo(() => L.latLngBounds(festival.perimeter.map(toTuple)), [festival.perimeter])
  const veil = useMemo(() => outsideVeil(festival), [festival])
  const selected = spawns.find((spawn) => spawn.id === selectedId)

  return (
    <MapContainer bounds={bounds} boundsOptions={{ padding: [12, 12] }} className="bf-map h-full w-full" maxZoom={21} zoomSnap={0.5}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxNativeZoom={19}
        maxZoom={21}
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {onMapClick && <ClickLayer onMapClick={onMapClick} />}

      {/* Everything outside the festival is dimmed, so the festival stands out. */}
      <Polygon
        interactive={false}
        pathOptions={{ stroke: false, fillColor: '#07080b', fillOpacity: 0.55 }}
        positions={[veil.outer.map(toTuple), veil.hole.map(toTuple)]}
      />
      <Polyline
        interactive={false}
        pathOptions={{ color: mapColors.perimeter, weight: 2, opacity: 0.8 }}
        positions={[...festival.perimeter, festival.perimeter[0]].map(toTuple)}
      />

      {zones.map((zone) => (
        <Polygon
          interactive={false}
          key={zone.id}
          pathOptions={{
            color: zoneColor(zone),
            weight: 2.5,
            opacity: zone.isActive ? 1 : 0.45,
            fillOpacity: !zone.isActive ? 0.05 : zone.kind === 'Forbidden' ? 0.38 : 0.22,
            dashArray: zone.isActive ? undefined : '6 6',
          }}
          positions={zone.polygon.map(toTuple)}
        >
          {/* Written in the corner, so it does not cover what is placed inside the zone. */}
          <Tooltip className="bf-zone-label" direction="right" offset={[3, 11]} permanent position={toTuple(zoneLabelPosition(zone))}>
            <span style={{ color: zoneColor(zone) }}>{zone.name}</span>
          </Tooltip>
        </Polygon>
      ))}

      {selected && (
        <Circle
          center={toTuple(selected.position)}
          interactive={false}
          pathOptions={{ color: kindColor[selected.kind], weight: 1, fillOpacity: 0.12 }}
          radius={selected.radiusMeters}
        />
      )}

      {/* Announcements stand under the resources, so a bubble never hides something that can be taken. */}
      {announcements.map((announcement) => (
        <Marker
          eventHandlers={onAnnouncement ? { click: () => onAnnouncement(announcement.id) } : undefined}
          icon={L.divIcon({
            className: '',
            html: announcementHtml(announcement, announcement.id === selectedAnnouncementId, megaphone),
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          })}
          key={announcement.id}
          position={toTuple(announcement.position)}
          zIndexOffset={announcement.id === selectedAnnouncementId ? 2000 : -2000}
        >
          {/* Without a click handler (a participant on the simple map) a tap opens the whole text. */}
          {!onAnnouncement && (
            <Popup>
              <strong>{announcement.text}</strong>
              {announcement.hours && <div>{announcement.hours}</div>}
            </Popup>
          )}
        </Marker>
      ))}

      {spawns.map((spawn) => (
        <Marker
          eventHandlers={onSelect ? { click: () => onSelect(spawn.id) } : undefined}
          icon={L.divIcon({
            // The organizer's "Mărime" control scales this through a CSS variable (index.css).
            className: 'bf-leaf-spawn',
            // A chest a participant cannot take right now is drawn like one that is switched off.
            html: markerHtml(spawn.kind, spawn.closed ? 'Disabled' : spawn.status, spawn.id === selectedId, spawn.note),
            iconSize: [MARKER_SIZE, MARKER_SIZE],
            iconAnchor: [MARKER_SIZE / 2, MARKER_SIZE / 2],
          })}
          interactive={Boolean(onSelect)}
          key={spawn.id}
          position={toTuple(spawn.position)}
          title={spawn.name}
        />
      ))}
    </MapContainer>
  )
}
