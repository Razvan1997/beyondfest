import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import type { Zone } from '@/shared/zones'
import { outsideVeil, type Festival, type LatLng, type PlayerPosition } from '@/shared/world'

/**
 * The festival's map style, written here: the city at night, dark and calm, so the festival glows
 * in the theme's lime and violet and what is placed in it stands out. Only the tiles and the label fonts come from the network (OpenFreeMap's
 * public instance: OpenMapTiles schema, OpenStreetMap data).
 */
const TILES = 'https://tiles.openfreemap.org/planet'
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'

export const playMapPalette = {
  // A festival at night: a deep graphite city, the festival lit in the theme's lime and violet.
  land: '#14161d',
  green: '#16241e',
  sport: '#1a2a22',
  sand: '#211f19',
  water: '#0e2134',
  plaza: '#1a1d26',
  building: '#1f222c',
  buildingEdge: '#2a2e3a',
  building3d: '#272b38',
  road: '#2b2f3c',
  roadMain: '#363a4a',
  roadMotorway: '#41395e',
  casing: '#191b23',
  casingMain: '#26233a',
  path: '#3b4050',
  rail: '#2e3240',
  roadLabel: '#8a90a2',
  placeLabel: '#a6abbd',
  halo: '#0e0f13',
  veil: '#05060a',
  perimeter: '#edeff3',
  perimeterGlow: '#8b5cf6',
  zone: '#38d9a9',
  zoneEdge: '#5ff0c4',
  zoneInk: '#c4ffec',
  forbidden: '#f87171',
  forbiddenInk: '#ffb4b4',
  reach: '#cdf551',
  me: '#cdf551',
  route: '#cdf551',
  routeCasing: '#0e0f13',
  routeLabel: '#e8ffa8',
  routeLabelHalo: '#0e0f13',
} as const

/** Names of the sources this style declares for the festival; the map component feeds them. */
export const overlaySources = {
  veil: 'bf-veil',
  perimeter: 'bf-perimeter',
  zones: 'bf-zones',
  reach: 'bf-reach',
  me: 'bf-me',
  outline: 'bf-outline',
  route: 'bf-route',
} as const

/** The image the forbidden zones are hatched with; the map component draws it on demand. */
export const HATCH_IMAGE = 'bf-hatch'

type Collection = GeoJSON.FeatureCollection

/** The one place where our `lat`/`lng` objects become the `[lng, lat]` pairs of GeoJSON and MapLibre. */
export function toLngLat(point: LatLng): [number, number] {
  return [point.lng, point.lat]
}

function closedRing(points: LatLng[]): [number, number][] {
  const ring = points.map(toLngLat)
  return ring.length > 0 ? [...ring, ring[0]] : ring
}

function collection(features: GeoJSON.Feature[]): Collection {
  return { type: 'FeatureCollection', features }
}

/** A circle of `radiusMeters` around a point, as a polygon lying on the ground. */
function groundCircle(center: LatLng, radiusMeters: number, properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature {
  const steps = 64
  const latDegrees = radiusMeters / 111_320
  const lngDegrees = radiusMeters / (111_320 * Math.cos((center.lat * Math.PI) / 180))
  const ring = Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * 2 * Math.PI
    return [center.lng + lngDegrees * Math.cos(angle), center.lat + latDegrees * Math.sin(angle)]
  })
  return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } }
}

export function veilData(festival: Festival): Collection {
  const { outer, hole } = outsideVeil(festival)
  return collection([
    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [closedRing(outer), closedRing(hole)] } },
  ])
}

export function perimeterData(festival: Festival): Collection {
  return collection([
    { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: closedRing(festival.perimeter) } },
  ])
}

export function zonesData(zones: Zone[], heat?: Record<string, number>): Collection {
  return collection(
    zones.map((zone) => ({
      type: 'Feature',
      // `heat`: the organizer's live crowd, 0–1; -1 where there is none to show (every participant's map).
      properties: { id: zone.id, name: zone.name, forbidden: zone.kind === 'Forbidden', active: zone.isActive, heat: heat?.[zone.id] ?? -1 },
      geometry: { type: 'Polygon', coordinates: [closedRing(zone.polygon)] },
    })),
  )
}

/** The organizer's outline over the zones: a zone not saved yet, or the one being looked at. Empty for participants. */
export function outlineData(outline: { polygon: LatLng[]; forbidden?: boolean } | null | undefined): Collection {
  return collection(
    outline && outline.polygon.length >= 3
      ? [
          {
            type: 'Feature',
            properties: { forbidden: outline.forbidden === true },
            geometry: { type: 'Polygon', coordinates: [closedRing(outline.polygon)] },
          },
        ]
      : [],
  )
}

/** How far the selected resource reaches. */
export function reachData(selected: { position: LatLng; radiusMeters: number } | undefined): Collection {
  return collection(selected ? [groundCircle(selected.position, selected.radiusMeters, {})] : [])
}

/** How sure the phone is of the participant's position. */
export function accuracyData(me: PlayerPosition | null | undefined): Collection {
  return collection(me && me.accuracyMeters > 0 ? [groundCircle(me, me.accuracyMeters, {})] : [])
}

/**
 * The way from the participant to the target they are guided to: a straight line, because the
 * festival has no path network (the map says so on the line itself). Empty when nobody is guided.
 */
export function routeData(route: { from: LatLng; to: LatLng } | null | undefined): Collection {
  return collection(
    route
      ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [toLngLat(route.from), toLngLat(route.to)] } }]
      : [],
  )
}

/** The steps the route's dashes go through, so the line seems to flow towards the target. */
export const ROUTE_DASH_STEPS: number[][] = [
  [0, 4, 3],
  [0.5, 4, 2.5],
  [1, 4, 2],
  [1.5, 4, 1.5],
  [2, 4, 1],
  [2.5, 4, 0.5],
  [3, 4, 0],
  [0, 0.5, 3, 3.5],
  [0, 1, 3, 3],
  [0, 1.5, 3, 2.5],
  [0, 2, 3, 2],
  [0, 2.5, 3, 1.5],
  [0, 3, 3, 1],
  [0, 3.5, 3, 0.5],
]

export type OverlayData = Record<keyof typeof overlaySources, Collection>

const roadClasses = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track']
const isLine = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false]
const isPolygon = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false]
const isRoad = ['all', isLine, ['match', ['get', 'class'], roadClasses, true, false]]
const byClass = (motorway: unknown, main: unknown, middle: unknown, minor: unknown, service: unknown) => [
  'match',
  ['get', 'class'],
  'motorway',
  motorway,
  ['trunk', 'primary'],
  main,
  ['secondary', 'tertiary'],
  middle,
  ['service', 'track'],
  service,
  minor,
]
const name = ['coalesce', ['get', 'name:latin'], ['get', 'name']]
const forbidden = ['==', ['get', 'forbidden'], true]
const active = ['==', ['get', 'active'], true]

/**
 * The layers, bottom to top: ground, streets, the festival, buildings, names. The festival sits
 * under the buildings so they still stand up through a zone's tint.
 */
function layers(): unknown[] {
  const p = playMapPalette
  return [
    { id: 'land', type: 'background', paint: { 'background-color': p.land } },
    {
      id: 'green',
      type: 'fill',
      source: 'streets',
      'source-layer': 'landcover',
      filter: ['match', ['get', 'class'], ['wood', 'grass', 'farmland'], true, false],
      paint: { 'fill-color': p.green, 'fill-opacity': 0.75 },
    },
    {
      id: 'sand',
      type: 'fill',
      source: 'streets',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'sand'],
      paint: { 'fill-color': p.sand },
    },
    { id: 'park', type: 'fill', source: 'streets', 'source-layer': 'park', filter: isPolygon, paint: { 'fill-color': p.green } },
    {
      id: 'sport',
      type: 'fill',
      source: 'streets',
      'source-layer': 'landuse',
      filter: ['match', ['get', 'class'], ['pitch', 'track', 'stadium', 'playground'], true, false],
      paint: { 'fill-color': p.sport },
    },
    { id: 'water', type: 'fill', source: 'streets', 'source-layer': 'water', paint: { 'fill-color': p.water } },
    {
      id: 'waterway',
      type: 'line',
      source: 'streets',
      'source-layer': 'waterway',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.water, 'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 12, 1, 20, 10] },
    },
    {
      id: 'plaza',
      type: 'fill',
      source: 'streets',
      'source-layer': 'transportation',
      filter: ['all', isPolygon, ['match', ['get', 'class'], ['pedestrian', 'path'], true, false]],
      paint: { 'fill-color': p.plaza },
    },
    {
      id: 'building',
      type: 'fill',
      source: 'streets',
      'source-layer': 'building',
      minzoom: 13,
      maxzoom: 15,
      paint: { 'fill-color': p.building, 'fill-outline-color': p.buildingEdge },
    },
    {
      id: 'path',
      type: 'line',
      source: 'streets',
      'source-layer': 'transportation',
      minzoom: 14,
      filter: ['all', isLine, ['match', ['get', 'class'], ['path', 'pedestrian'], true, false]],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': p.path,
        'line-dasharray': [2, 1.4],
        'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 14, 0.8, 20, 5],
      },
    },
    {
      id: 'rail',
      type: 'line',
      source: 'streets',
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['match', ['get', 'class'], ['rail', 'transit'], true, false],
      paint: { 'line-color': p.rail, 'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 13, 0.6, 20, 3] },
    },
    {
      id: 'road-casing',
      type: 'line',
      source: 'streets',
      'source-layer': 'transportation',
      filter: isRoad,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': byClass(p.casingMain, p.casingMain, p.casing, p.casing, p.casing),
        'line-width': [
          'interpolate',
          ['exponential', 1.35],
          ['zoom'],
          11,
          byClass(2.4, 1.8, 1.2, 0.4, 0),
          15,
          byClass(13, 11, 9, 6.5, 3.5),
          20,
          byClass(64, 58, 50, 40, 22),
        ],
      },
    },
    {
      id: 'road',
      type: 'line',
      source: 'streets',
      'source-layer': 'transportation',
      filter: isRoad,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
        // Bigger streets are drawn last, so a side street never cuts across an avenue.
        'line-sort-key': byClass(5, 4, 3, 2, 1),
      },
      paint: {
        'line-color': byClass(p.roadMotorway, p.roadMain, p.road, p.road, p.road),
        'line-width': [
          'interpolate',
          ['exponential', 1.35],
          ['zoom'],
          11,
          byClass(1.4, 1, 0.6, 0, 0),
          15,
          byClass(10.5, 8.5, 6.5, 4.5, 2),
          20,
          byClass(58, 52, 44, 34, 18),
        ],
      },
    },

    // The festival.
    { id: 'veil', type: 'fill', source: overlaySources.veil, paint: { 'fill-color': p.veil, 'fill-opacity': 0.42 } },
    {
      id: 'zone-fill',
      type: 'fill',
      source: overlaySources.zones,
      paint: {
        // On the organizer's map a zone warms up with the crowd in it: lime when quiet, amber, then orange when full.
        'fill-color': [
          'case',
          forbidden,
          p.forbidden,
          ['>=', ['get', 'heat'], 0],
          ['interpolate', ['linear'], ['get', 'heat'], 0, p.zone, 0.5, '#f5c451', 1, '#ff6a3d'],
          p.zone,
        ],
        'fill-opacity': ['case', ['!', active], 0.06, forbidden, 0.22, ['>', ['get', 'heat'], 0], ['+', 0.22, ['*', 0.38, ['get', 'heat']]], 0.17],
      },
    },
    {
      id: 'zone-hatch',
      type: 'fill',
      source: overlaySources.zones,
      filter: forbidden,
      paint: { 'fill-pattern': HATCH_IMAGE, 'fill-opacity': 0.85 },
    },
    // A soft light along each zone's edge, then the edge itself.
    {
      id: 'zone-glow',
      type: 'line',
      source: overlaySources.zones,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': ['case', forbidden, p.forbidden, p.zone],
        'line-opacity': ['case', active, 0.45, 0.12],
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 5, 19, 16],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 14, 4, 19, 12],
      },
    },
    {
      id: 'zone-edge',
      type: 'line',
      source: overlaySources.zones,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': ['case', forbidden, p.forbidden, p.zoneEdge],
        'line-opacity': ['case', active, 0.95, 0.35],
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.5, 19, 3],
      },
    },
    // The organizer's outline: its tint here, its edge further down, over the raised buildings.
    {
      id: 'outline-fill',
      type: 'fill',
      source: overlaySources.outline,
      paint: { 'fill-color': ['case', forbidden, p.forbidden, '#cdf551'], 'fill-opacity': 0.3 },
    },
    {
      id: 'perimeter-glow',
      type: 'line',
      source: overlaySources.perimeter,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.perimeterGlow, 'line-width': 12, 'line-blur': 8, 'line-opacity': 0.75 },
    },
    {
      id: 'perimeter',
      type: 'line',
      source: overlaySources.perimeter,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.perimeter, 'line-width': 2, 'line-dasharray': [3, 2], 'line-opacity': 0.9 },
    },
    { id: 'reach-fill', type: 'fill', source: overlaySources.reach, paint: { 'fill-color': p.reach, 'fill-opacity': 0.12 } },
    {
      id: 'reach-edge',
      type: 'line',
      source: overlaySources.reach,
      paint: { 'line-color': p.reach, 'line-width': 2, 'line-opacity': 0.85, 'line-dasharray': [2, 1.5] },
    },
    { id: 'me-accuracy', type: 'fill', source: overlaySources.me, paint: { 'fill-color': p.me, 'fill-opacity': 0.08 } },
    {
      id: 'me-accuracy-edge',
      type: 'line',
      source: overlaySources.me,
      paint: { 'line-color': p.me, 'line-width': 1, 'line-opacity': 0.4 },
    },

    {
      id: 'building-3d',
      type: 'fill-extrusion',
      source: 'streets',
      'source-layer': 'building',
      minzoom: 15,
      filter: ['!', ['has', 'hide_3d']],
      paint: {
        // Taller blocks catch a little violet, like a city lit by the stages.
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 4, p.building3d, 40, '#332f4a'],
        // Kept low on purpose: the city is a backdrop, it must not hide the festival.
        'fill-extrusion-height': ['*', 0.45, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['*', 0.45, ['coalesce', ['get', 'render_min_height'], 0]],
        'fill-extrusion-opacity': 0.88,
      },
    },

    // The edge of the organizer's outline: thick and lime, with a dark casing so it reads on the bright
    // map, and drawn over the raised buildings so none of it is hidden while a zone is being decided.
    {
      id: 'outline-casing',
      type: 'line',
      source: overlaySources.outline,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#14150f', 'line-width': 7.5 },
    },
    {
      id: 'outline-edge',
      type: 'line',
      source: overlaySources.outline,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#cdf551', 'line-width': 4.5 },
    },

    // The way to the target, over the raised buildings so none of it hides behind them.
    {
      id: 'route-glow',
      type: 'line',
      source: overlaySources.route,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.route,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 10, 19, 24],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 14, 6, 19, 14],
        'line-opacity': 0.35,
      },
    },
    {
      id: 'route-casing',
      type: 'line',
      source: overlaySources.route,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.routeCasing, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 6, 19, 13], 'line-opacity': 0.8 },
    },
    {
      id: 'route-line',
      type: 'line',
      source: overlaySources.route,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.route,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3.5, 19, 8],
        'line-dasharray': ROUTE_DASH_STEPS[0],
      },
    },
    {
      id: 'route-label',
      type: 'symbol',
      source: overlaySources.route,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 220,
        'text-field': 'în linie dreaptă',
        'text-font': ['Noto Sans Bold'],
        'text-size': 11,
        'text-offset': [0, -1.1],
        'text-keep-upright': true,
      },
      paint: { 'text-color': p.routeLabel, 'text-halo-color': p.routeLabelHalo, 'text-halo-width': 1.8 },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: 'streets',
      'source-layer': 'transportation_name',
      minzoom: 14,
      filter: isLine,
      layout: {
        'symbol-placement': 'line',
        'text-field': name,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 18, 14],
        'text-rotation-alignment': 'map',
      },
      paint: { 'text-color': p.roadLabel, 'text-halo-color': p.halo, 'text-halo-width': 1.6 },
    },
    {
      // Written on the ground inside each zone, so whatever stands in the zone stays readable above it.
      id: 'zone-name',
      type: 'symbol',
      source: overlaySources.zones,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 15, 10, 17, 13, 19, 17],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
        'text-max-width': 7,
        'text-anchor': 'top',
        'text-offset': [0, 1.1],
        'text-pitch-alignment': 'map',
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': ['case', forbidden, p.forbiddenInk, p.zoneInk],
        'text-opacity': ['case', active, 1, 0.5],
        'text-halo-color': 'rgb(9 12 14 / 88%)',
        'text-halo-width': 1.8,
        'text-halo-blur': 0.6,
      },
    },
    {
      id: 'place-name',
      type: 'symbol',
      source: 'streets',
      'source-layer': 'place',
      minzoom: 10,
      filter: ['match', ['get', 'class'], ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood'], true, false],
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 12, 16, 15],
        'text-max-width': 8,
        'text-letter-spacing': 0.04,
      },
      paint: { 'text-color': p.placeLabel, 'text-halo-color': p.halo, 'text-halo-width': 1.8 },
    },
  ]
}

/** What the small corner map leaves out: everything written, and everything that only matters up close. */
const fullOnly = new Set([
  'building-3d',
  'road-name',
  'place-name',
  'zone-name',
  'path',
  'rail',
  'reach-fill',
  'reach-edge',
  'route-label',
  'route-glow',
  'zone-glow',
])

/**
 * The whole style, with the festival already in it so it is there from the first frame.
 * `mini` drops the names (so no fonts are downloaded), the raised buildings and the fine detail.
 */
export function playMapStyle(overlay: OverlayData, mini = false): StyleSpecification {
  const sources: StyleSpecification['sources'] = { streets: { type: 'vector', url: TILES } }
  for (const key of Object.keys(overlaySources) as (keyof typeof overlaySources)[]) {
    sources[overlaySources[key]] = { type: 'geojson', data: overlay[key] }
  }

  return {
    version: 8,
    name: 'BeyondFest play map',
    ...(mini ? {} : { glyphs: GLYPHS }),
    // A cool, slightly violet night light on the raised buildings, and a night sky past the horizon.
    light: { anchor: 'viewport', color: '#d9d0ff', intensity: 0.42 },
    sky: {
      'sky-color': '#1b1235',
      'horizon-color': '#3a2a6e',
      'fog-color': '#14161d',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.85,
      'atmosphere-blend': 0,
    },
    sources,
    // Written as plain data above; the style specification's own types are too narrow for shared expressions.
    layers: (layers() as LayerSpecification[]).filter((layer) => !mini || !fullOnly.has(layer.id)),
  }
}

/** A see-through tile of diagonal red lines, for the zones where nothing may be placed. */
export function hatchImage(): ImageData | null {
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) {
    return null
  }

  context.strokeStyle = 'rgb(248 113 113 / 55%)'
  context.lineWidth = 3
  for (let offset = -size; offset <= size * 2; offset += size / 2) {
    context.beginPath()
    context.moveTo(offset, size)
    context.lineTo(offset + size, 0)
    context.stroke()
  }
  return context.getImageData(0, 0, size, size)
}
