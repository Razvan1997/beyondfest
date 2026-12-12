import type { components } from '@/api/schema'
import type { Zone } from '@/shared/zones'

export type LatLng = components['schemas']['LatLng']
export type Festival = components['schemas']['FestivalView']
export type ResourceKind = components['schemas']['ResourceKind']
export type SpawnStatus = components['schemas']['SpawnStatus']
export type AdminSpawn = components['schemas']['SpawnView']
export type CatalogEntry = components['schemas']['CatalogEntryView']
export type AdminWorld = components['schemas']['AdminWorldResponse']

/** What a map needs to draw one placed resource. Participants only ever receive published ones. */
export type MapSpawn = {
  id: string
  kind: ResourceKind
  name: string
  position: LatLng
  radiusMeters: number
  status: SpawnStatus
  /** Catalog asset key: the participant's map draws the object itself from it. */
  assetKey?: string
  /** True when this participant has already taken it. */
  claimed?: boolean
}

/**
 * Where the participant is, for drawing only. `isDemo` marks a position chosen on the map instead
 * of read from the GPS; `heading` is in degrees clockwise from north, when the phone knows it.
 */
export type PlayerPosition = components['schemas']['PositionSample'] & { heading?: number | null }

/** The same props for every map implementation (Google for the organizer, Leaflet elsewhere). */
export type WorldMapProps = {
  festival: Festival
  zones: Zone[]
  spawns: MapSpawn[]
  /** Set while the organizer is placing a resource: the map shows its reach under the cursor. */
  placing?: { kind: ResourceKind; radiusMeters: number } | null
  selectedId?: string | null
  onMapClick?: (position: LatLng) => void
  onSelect?: (spawnId: string) => void
  /** The participant's own position. Only the participant's map draws it. */
  me?: PlayerPosition | null
  /** Change it to bring the camera back to the participant, or to the whole festival. */
  recenterKey?: number
  /** Called once when this map cannot be shown, so the parent switches to the simple one. */
  onUnavailable?: () => void
  /**
   * `mini` is the small, still map in the corner of the camera view: no labels, no gestures,
   * centred on the participant. Only the participant's map knows it; the default is `full`.
   */
  variant?: 'mini' | 'full'
}

export const resourceKindLabel: Record<ResourceKind, string> = {
  Chest: 'Cufăr',
  Collectible: 'Colecționabil',
  Npc: 'NPC',
}

export const spawnStatusLabel: Record<SpawnStatus, string> = {
  Draft: 'Ciornă',
  Published: 'Publicat',
  Disabled: 'Dezactivat',
}

/** Map overlays are drawn by the map library, outside CSS. These mirror the theme tokens in index.css. */
export const mapColors = {
  chest: '#ffd43b',
  npc: '#b197fc',
  collectible: '#4dabf7',
  zone: '#38d9a9',
  forbidden: '#f87171',
  perimeter: '#edeff3',
  surface: '#15171d',
  selection: '#cdf551',
  disabled: '#8b8e98',
} as const

export const kindColor: Record<ResourceKind, string> = {
  Chest: mapColors.chest,
  Npc: mapColors.npc,
  Collectible: mapColors.collectible,
}

export function zoneColor(zone: Zone): string {
  return zone.kind === 'Forbidden' ? mapColors.forbidden : mapColors.zone
}

/** Values in G, written the Romanian way: 1.500 G. */
export function formatG(value: number): string {
  return `${new Intl.NumberFormat('ro-RO').format(value)} G`
}

/** "1 jeton", "5 jetoane", "20 de jetoane": the festival's tokens, what chests give and wealth is counted in. */
export function formatTokens(count: number): string {
  if (count === 1) return '1 jeton'
  const last = count % 100
  const number = count.toLocaleString('ro-RO')
  return count === 0 || (last >= 1 && last <= 19) ? `${number} jetoane` : `${number} de jetoane`
}

/** The corner where a zone's name is written: the north-west corner of its bounding box. */
export function zoneLabelPosition(zone: Zone): LatLng {
  return {
    lat: Math.max(...zone.polygon.map((point) => point.lat)),
    lng: Math.min(...zone.polygon.map((point) => point.lng)),
  }
}

/**
 * Everything around the festival, as a ring with the perimeter cut out of it: maps fill it with a
 * dark veil so the festival stands out. The hole is wound against the outer ring, as Google Maps needs.
 */
export function outsideVeil(festival: Festival): { outer: LatLng[]; hole: LatLng[] } {
  const { lat, lng } = festival.center
  const reach = 0.4 // degrees: far beyond anything the organizer scrolls to
  const outer = [
    { lat: lat - reach, lng: lng - reach },
    { lat: lat - reach, lng: lng + reach },
    { lat: lat + reach, lng: lng + reach },
    { lat: lat + reach, lng: lng - reach },
  ] // counter-clockwise
  const ring = festival.perimeter
  const signedArea = ring.reduce((sum, point, index) => {
    const next = ring[(index + 1) % ring.length]
    return sum + (point.lng * next.lat - next.lng * point.lat)
  }, 0)
  return { outer, hole: signedArea > 0 ? [...ring].reverse() : ring }
}

export const MARKER_SIZE = 36

const markerIcons: Record<ResourceKind, string> = {
  Chest: '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8H4z"/><path d="M4 12h16"/><path d="M12 11v3"/>',
  Collectible: '<path d="M7 4h10l4 5-9 11L3 9z"/><path d="M3 9h18"/><path d="M9.5 4 8 9l4 11 4-11-1.5-5"/>',
  Npc: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4.5"/><circle cx="12" cy="3.5" r="1"/><path d="M9.5 13v1.5M14.5 13v1.5"/>',
}

/**
 * The marker of a placed resource, as an HTML string so every map library draws the same thing.
 * A glowing disc with a soft pulse is published, a dashed ring is a draft, grey is disabled.
 * Built from constants only. The pulse is the `bf-marker-pulse` class in index.css.
 */
export function markerHtml(kind: ResourceKind, status: SpawnStatus, selected: boolean): string {
  const color = status === 'Disabled' ? mapColors.disabled : kindColor[kind]
  const filled = status === 'Published'
  const ink = filled ? '#14150f' : color
  const shadow = [
    selected ? `0 0 0 3px ${mapColors.surface},0 0 0 5px ${mapColors.selection}` : `0 0 0 1px ${mapColors.surface}`,
    '0 4px 12px rgb(0 0 0 / 60%)',
    filled ? `0 0 16px ${color}99` : '',
  ]
    .filter(Boolean)
    .join(',')
  const disc =
    `<span style="position:relative;display:flex;align-items:center;justify-content:center;box-sizing:border-box;` +
    `width:${MARKER_SIZE}px;height:${MARKER_SIZE}px;border-radius:50%;` +
    `background:${filled ? `radial-gradient(circle at 32% 26%,rgb(255 255 255 / 55%) 0,transparent 46%),${color}` : 'rgb(21 23 29 / 92%)'};` +
    `border:2px ${status === 'Draft' ? 'dashed' : 'solid'} ${filled ? mapColors.surface : color};` +
    `opacity:${status === 'Disabled' ? 0.7 : 1};box-shadow:${shadow}">` +
    `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${markerIcons[kind]}</svg>` +
    `</span>`
  const pulse = filled ? `<span class="bf-marker-pulse" style="background:${color}"></span>` : ''

  return `<span style="position:relative;display:inline-flex;width:${MARKER_SIZE}px;height:${MARKER_SIZE}px">${pulse}${disc}</span>`
}
