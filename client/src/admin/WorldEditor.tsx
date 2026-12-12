import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ellipsis, LocateFixed, Plus, SlidersHorizontal, X } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { apiGet, apiPost, describeError } from '@/api/client'
import { useGameHub, type LiveState } from '@/api/hub'
import {
  AnnouncementArt,
  AnnouncementDetails,
  AnnouncementForm,
  AnnouncementList,
  emptyAnnouncement,
  type AnnouncementDraft,
} from '@/admin/AnnouncementTool'
import { ChestRulesEditor, type ChestRules } from '@/admin/ChestRulesEditor'
import { MarkerSizeControl } from '@/admin/MarkerSizeControl'
import { readMarkerScale } from '@/admin/markerScale'
import { MoveFestival } from '@/admin/MoveFestival'
import { accuracyLabel, LOOSE_ACCURACY_METERS, PhonePositionError, readPhonePosition } from '@/admin/phonePosition'
import '@/admin/worldEditor.css'
import { keepInside, outlineArea, outlineHolds, shapeFromCorners } from '@/admin/zoneShape'
import { DrawBar, ZoneDetails, ZoneForm, ZoneList, ZoneSwatch, type ZoneKind } from '@/admin/ZoneTool'
import { SpawnArt } from '@/play/map/SpawnArt'
import LeafletWorldMap from '@/shared/LeafletWorldMap'
import { clearSession, withSession } from '@/shared/session'
import { Wordmark } from '@/shared/ui'
import {
  festivalAt,
  formatOpenings,
  festivalHour,
  formatTokens,
  organizerNote,
  resourceKindLabel,
  spawnStatusLabel,
  toMapAnnouncements,
  type AdminSpawn,
  type AdminWorld,
  type CatalogEntry,
  type Festival,
  type LatLng,
  type PlayerPosition,
  type ResourceKind,
  type SpawnStatus,
} from '@/shared/world'
import { NpcMission } from './gamemaster/NpcMissionSheet'
import CrowdPanel from './crowd/CrowdPanel'
import { heatByZone, useCrowd } from './crowd/crowd'

// The participant's map, the very same component: the organizer sees the festival as the public does.
// The map library is heavy, so it loads when the map is shown.
const PlayMap = lazy(() => import('@/play/map/PlayMap'))

const WORLD_KEY = ['admin', 'world'] as const
/** Room kept free around the festival when the map frames it: the counters above, the hint below. */
const FRAME_PADDING = { top: 72, bottom: 64, left: 28, right: 28 }
const kinds: ResourceKind[] = ['Chest', 'Collectible', 'Npc']

type Notice = { tone: 'error' | 'ok'; text: string }

/** On a phone the side panels are bottom sheets; this is the one that is open. */
type Sheet = 'catalog' | 'more' | 'properties'

/** "Pune aici": reading the phone's position, or why it or the server said no. Never the position itself. */
type Here = { state: 'idle' } | { state: 'reading' } | { state: 'refused'; text: string; accuracyMeters: number | null }

const IDLE: Here = { state: 'idle' }
/** A zone being drawn. `zoneId`: the existing zone that gets a new outline, or null for a new zone. */
type Zoning = { zoneId: string | null; polygon: LatLng[] | null; areaSquareMeters: number; name: string; kind: ZoneKind; corners: LatLng[] }
/** The id the map knows the announcement being written by, until the server gives it a real one. */
const DRAFT_ANNOUNCEMENT = 'draft'

function unpublishedLabel(count: number): string {
  if (count === 0) return 'Totul e publicat'
  return count === 1 ? '1 schimbare nepublicată' : `${count} schimbări nepublicate`
}

function clock(isoUtc: string): string {
  return new Date(isoUtc).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
}

type Prize = AdminWorld['prizes'][number]
type ChestContent = { tokens: number; prizeKey: string | null } & ChestRules

/** What the catalog proposes for a resource. A chest's content is then chosen by the organizer. */
function gives(entry: CatalogEntry): string {
  if (entry.kind === 'Npc') return 'Personaj'
  return entry.kind === 'Chest' ? `${formatTokens(entry.defaultTokens)} · conținut la alegere` : formatTokens(entry.defaultTokens)
}

/** What the chest being placed holds, in one line: "20 de jetoane · Tricou · apare la 22:00 · primii 3". */
function contentSummary(content: ChestContent, prize: Prize | null, festival: Festival): string {
  return [
    formatTokens(content.tokens),
    prize?.name,
    content.availableFromUtc && `apare la ${festivalHour(content.availableFromUtc, festival.timeZoneId)}`,
    content.maxClaims != null && (content.maxClaims === 1 ? 'doar primul' : `primii ${content.maxClaims.toLocaleString('ro-RO')}`),
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * The organizer's world editor. From 1024 px up: catalog on the left, the map in the middle,
 * properties on the right. On a phone: the map fills the screen, a bar at the bottom opens the
 * same two panels as bottom sheets.
 */
export default function WorldEditor() {
  const queryClient = useQueryClient()
  const world = useQuery({
    queryKey: WORLD_KEY,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/world', token)),
  })
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: WORLD_KEY }), [queryClient])
  // The same snapshot carries the counters, so a saved claim refreshes it too.
  const live = useGameHub('admin', { worldChanged: refresh, leaderboardChanged: refresh })
  // How many festival-goers are in each zone right now, and the waves sent ("Trimite publicul aici").
  const crowd = useCrowd()
  const [crowdOnPhone, setCrowdOnPhone] = useState(false)

  const [tab, setTab] = useState<ResourceKind>('Chest')
  const [placingKey, setPlacingKey] = useState<string | null>(null)
  const [content, setContent] = useState<ChestContent>({ tokens: 5, prizeKey: null, availableFromUtc: null, maxClaims: null })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  // The tilted map needs WebGL and its tiles; when it cannot start, the simple map takes over, as on the participant's screen.
  const [simpleMap, setSimpleMap] = useState(false)
  const useSimpleMap = useCallback(() => setSimpleMap(true), [])
  // Where the organizer's phone was at its last reading, for drawing it on this map only. It lives in
  // this page's memory until the page is left: never stored, never sent anywhere but in the request it was read for.
  const [phone, setPhone] = useState<PlayerPosition | null>(null)
  const [recenterKey, setRecenterKey] = useState(0)
  const [locating, setLocating] = useState(false)
  // How big the objects are drawn on this map ("Mărime"): set once here, then changed in place by the control.
  const mapArea = useRef<HTMLDivElement>(null)
  const [initialMarkerScale] = useState(readMarkerScale)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  // What the left panel shows as a sheet. Kept while it slides away, so it does not change on the way down.
  const [leftView, setLeftView] = useState<'catalog' | 'more'>('catalog')
  const [here, setHere] = useState<Here>(IDLE)
  const placingNow = useRef<string | null>(null)
  // The announcement being written. Its place is null until it is picked on the map.
  const [announcing, setAnnouncing] = useState<AnnouncementDraft | null>(null)
  const [announceError, setAnnounceError] = useState<string | null>(null)
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<string | null>(null)
  const announcingNow = useRef(false)
  const isAnnouncing = announcing !== null
  // A zone being drawn: a new one, or a new outline for an existing one. The outline is null until the finger has drawn it.
  const [zoning, setZoning] = useState<Zoning | null>(null)
  // While drawing, one finger can be switched to moving the map instead.
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const isZoning = zoning !== null

  useEffect(() => {
    placingNow.current = placingKey
    announcingNow.current = isAnnouncing
    setHere(IDLE)
  }, [placingKey, isAnnouncing])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!placingKey && !sheet && !isAnnouncing && !isZoning) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // An open sheet closes first; the next press gives up placing.
      if (sheet && window.matchMedia('(max-width: 1023.98px)').matches) setSheet(null)
      else {
        setPlacingKey(null)
        setAnnouncing(null)
        setZoning(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [placingKey, sheet, isAnnouncing, isZoning])

  const setWorld = (next: AdminWorld) => queryClient.setQueryData(WORLD_KEY, next)
  /** The festival was set down at the organizer's phone (from the panel or from the map's button). */
  const festivalHere = (next: AdminWorld, accuracyMeters: number) => {
    setWorld(next)
    // The festival's new centre is where the phone was read.
    setPhone({ ...next.festival.center, accuracyMeters, isDemo: false })
    setSheet(null)
    setSelectedId(null)
    setPlacingKey(null)
    setNotice({
      tone: 'ok',
      text: `Festivalul demo e acum la poziția telefonului tău (${accuracyLabel(accuracyMeters)}). Participanții îl văd acolo.`,
    })
  }
  const fail = (error: unknown) => setNotice({ tone: 'error', text: describeError(error) })
  const zoneNameNow = (zoneId: string) =>
    queryClient.getQueryData<AdminWorld>(WORLD_KEY)?.zones.find((zone) => zone.id === zoneId)?.name ?? 'zonă'

  const place = useMutation({
    mutationFn: (input: { resourceKey: string; position: LatLng; content?: ChestContent }) =>
      withSession('admin', (token) => apiPost('/api/admin/spawns', input, token)),
    onSuccess: (spawn) => {
      // Shown at once; the count of unpublished changes comes from the server's next snapshot.
      queryClient.setQueryData<AdminWorld>(WORLD_KEY, (old) => (old ? { ...old, spawns: [...old.spawns, spawn] } : old))
      refresh()
      setPlacingKey(null)
      setSelectedId(spawn.id)
      setSheet(null)
      setNotice({ tone: 'ok', text: `${spawn.name}: ciornă în ${zoneNameNow(spawn.zoneId)}. Apasă „Publică” ca s-o vadă participanții.` })
    },
    onError: fail,
  })

  const publish = useMutation({
    mutationFn: () => withSession('admin', (token) => apiPost('/api/admin/world/publish', undefined, token)),
    onSuccess: (next) => {
      setWorld(next)
      setNotice({ tone: 'ok', text: 'Publicat. Participanții văd schimbările acum.' })
    },
    onError: fail,
  })

  // A resource held on the map and dragged: the server checks the new place like a new placement.
  const move = useMutation({
    mutationFn: (input: { spawnId: string; position: LatLng }) =>
      withSession('admin', (token) => apiPost('/api/admin/spawns/move', input, token)),
    onSuccess: (spawn) => {
      queryClient.setQueryData<AdminWorld>(WORLD_KEY, (old) =>
        old ? { ...old, spawns: old.spawns.map((each) => (each.id === spawn.id ? spawn : each)) } : old,
      )
      setNotice({
        tone: 'ok',
        text:
          spawn.status === 'Published'
            ? `${spawn.name}: mutat în ${zoneNameNow(spawn.zoneId)}. Participanții îl văd acolo acum.`
            : `${spawn.name}: mutat în ${zoneNameNow(spawn.zoneId)}. E încă ciornă: apasă „Publică”.`,
      })
    },
    onError: fail,
  })

  const remove = useMutation({
    mutationFn: (spawnId: string) => withSession('admin', (token) => apiPost('/api/admin/spawns/remove', { spawnId }, token)),
    onSuccess: (next) => {
      setWorld(next)
      setSheet(null)
    },
    onError: fail,
  })

  // An announcement is live as soon as it is saved: there is nothing to publish.
  const announce = useMutation({
    mutationFn: (input: { text: string; position: LatLng; visibleFromUtc: string | null; visibleUntilUtc: string | null }) =>
      withSession('admin', (token) => apiPost('/api/admin/announcements', input, token)),
    onSuccess: (next, input) => {
      setWorld(next)
      setAnnouncing(null)
      setSheet(null)
      setSelectedId(null)
      setSelectedAnnouncementId(next.announcements[next.announcements.length - 1]?.id ?? null)
      const later = input.visibleFromUtc !== null && Date.parse(input.visibleFromUtc) > Date.parse(next.serverUtc)
      setNotice({
        tone: 'ok',
        text: later
          ? `Anunțul e pus. Participanții îl văd ${festivalAt(input.visibleFromUtc!, next.festival.timeZoneId, next.serverUtc)}.`
          : 'Anunțul e pe hartă. Participanții îl văd acum.',
      })
    },
    onError: (error) => setAnnounceError(describeError(error)),
  })

  const unannounce = useMutation({
    mutationFn: (announcementId: string) =>
      withSession('admin', (token) => apiPost('/api/admin/announcements/remove', { announcementId }, token)),
    onSuccess: (next) => {
      setWorld(next)
      setSelectedAnnouncementId(null)
      setSheet(null)
      setNotice({ tone: 'ok', text: 'Anunțul a fost scos de pe hartă.' })
    },
    onError: fail,
  })

  // Zones take effect as soon as they are saved: where a resource may be placed is decided from them.
  const zoneSave = useMutation({
    mutationFn: (input: { zoneId: string | null; name: string; kind: ZoneKind; polygon: LatLng[] }) =>
      withSession('admin', (token) =>
        input.zoneId
          ? apiPost('/api/admin/zones/update', { zoneId: input.zoneId, polygon: input.polygon }, token)
          : apiPost('/api/admin/zones', { name: input.name, kind: input.kind, polygon: input.polygon }, token),
      ),
    onSuccess: (next, input) => {
      setWorld(next)
      setZoning(null)
      setSheet(null)
      // A new zone is the last one of the list.
      const saved = input.zoneId ? next.zones.find((zone) => zone.id === input.zoneId) : next.zones[next.zones.length - 1]
      setSelectedZoneId(saved?.id ?? null)
      setNotice({
        tone: 'ok',
        text: input.zoneId
          ? `${saved?.name ?? 'Zona'} are conturul nou. Participanții îl văd acum.`
          : `Zona „${saved?.name ?? input.name}” e pe hartă. Participanții o văd acum.`,
      })
    },
    // The refusal is written in the zone's form; on a phone that form is a sheet, so it opens.
    onError: (error) => {
      setZoneError(describeError(error))
      setSheet('properties')
    },
  })

  const zoneChange = useMutation({
    mutationFn: (input: { zoneId: string; name?: string; kind?: ZoneKind; isActive?: boolean }) =>
      withSession('admin', (token) => apiPost('/api/admin/zones/update', input, token)),
    onSuccess: (next) => {
      setWorld(next)
      setZoneError(null)
    },
    onError: (error) => setZoneError(describeError(error)),
  })

  const zoneRemove = useMutation({
    mutationFn: (zoneId: string) => withSession('admin', (token) => apiPost('/api/admin/zones/remove', { zoneId }, token)),
    onSuccess: (next) => {
      setWorld(next)
      setSelectedZoneId(null)
      setSheet(null)
      setNotice({ tone: 'ok', text: 'Zona a fost ștearsă.' })
    },
    onError: (error) => setZoneError(describeError(error)),
  })

  if (world.isPending) return <p className="p-6 text-muted-foreground">Se încarcă festivalul…</p>
  if (world.isError) {
    return (
      <p className="p-6 text-sm text-destructive" role="alert">
        {describeError(world.error)}
      </p>
    )
  }

  const {
    festival,
    zones,
    spawns,
    catalog,
    prizes,
    rules,
    claimLimits,
    unpublishedChanges,
    stats,
    serverUtc,
    announcements,
    announcementRules,
    zoneRules,
  } = world.data
  const selectedZone = zones.find((zone) => zone.id === selectedZoneId) ?? null
  const zoningZone = zoning?.zoneId ? (zones.find((zone) => zone.id === zoning.zoneId) ?? null) : null
  const selectedAnnouncement = announcements.find((announcement) => announcement.id === selectedAnnouncementId) ?? null
  const findPrize = (key: string | null | undefined): Prize | null => (key ? (prizes.find((prize) => prize.key === key) ?? null) : null)
  const placing = catalog.find((entry) => entry.key === placingKey) ?? null
  const selected = spawns.find((spawn) => spawn.id === selectedId) ?? null
  const zoneName = (zoneId: string) => zones.find((zone) => zone.id === zoneId)?.name ?? '—'
  const leftOpen = sheet === 'catalog' || sheet === 'more'
  // A map frames the festival once, when it is created. When the festival is moved, the map is made again around it.
  const placeKey = `${festival.center.lat.toFixed(6)},${festival.center.lng.toFixed(6)}`

  const openLeft = (view: 'catalog' | 'more') => {
    setLeftView(view)
    setSheet(view)
  }
  const select = (spawnId: string) => {
    setPlacingKey(null)
    setAnnouncing(null)
    setZoning(null)
    setSelectedZoneId(null)
    setSelectedAnnouncementId(null)
    setSelectedId(spawnId)
    setSheet('properties')
  }
  const selectAnnouncement = (announcementId: string) => {
    setPlacingKey(null)
    setAnnouncing(null)
    setZoning(null)
    setSelectedZoneId(null)
    setSelectedId(null)
    setSelectedAnnouncementId(announcementId)
    setSheet('properties')
  }
  /** The "Anunț" tool: first a place on the map, then the text. */
  const startAnnouncing = () => {
    setPlacingKey(null)
    setZoning(null)
    setSelectedZoneId(null)
    setSelectedId(null)
    setSelectedAnnouncementId(null)
    setAnnounceError(null)
    setAnnouncing(announcing ? null : emptyAnnouncement)
    setSheet(null)
  }
  const announceAt = (position: LatLng) => {
    setAnnouncing((draft) => (draft ? { ...draft, position } : draft))
    setSheet('properties')
  }
  /** The announcement's place is where the organizer's phone is: one reading, used for this and kept nowhere else. */
  const announceHere = async () => {
    if (!announcing || here.state === 'reading') return
    setHere({ state: 'reading' })
    try {
      const fix = await readPhonePosition()
      if (!announcingNow.current) return
      setHere(IDLE)
      setPhone({ ...fix.position, accuracyMeters: fix.accuracyMeters, isDemo: false })
      announceAt(fix.position)
    } catch (error) {
      if (!announcingNow.current) return
      setHere({
        state: 'refused',
        text: error instanceof PhonePositionError ? error.message : 'Poziția telefonului nu a putut fi citită. Încearcă din nou.',
        accuracyMeters: null,
      })
    }
  }
  /** "Unde sunt": one reading of the phone's position, drawn on the map and brought to the middle. */
  const locate = async () => {
    if (locating) return
    setLocating(true)
    try {
      const fix = await readPhonePosition()
      setPhone({ ...fix.position, accuracyMeters: fix.accuracyMeters, isDemo: false })
      setRecenterKey((key) => key + 1)
      const away = metersBetween(fix.position, festival.center)
      if (away > 1500) {
        setNotice({
          tone: 'error',
          text: `Ești la ${(away / 1000).toFixed(1).replace('.', ',')} km de festivalul demo. Îl poți aduce la tine: „Adu festivalul la locația mea”.`,
        })
      }
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof PhonePositionError ? error.message : 'Poziția telefonului nu a putut fi citită. Încearcă din nou.',
      })
    } finally {
      setLocating(false)
    }
  }
  const selectZone = (zoneId: string) => {
    setPlacingKey(null)
    setAnnouncing(null)
    setZoning(null)
    setSelectedId(null)
    setSelectedAnnouncementId(null)
    setZoneError(null)
    setSelectedZoneId(zoneId)
    setSheet('properties')
  }
  /** "Desenează o zonă", or "Redesenează" for an existing one: the next stroke of the finger is its outline. */
  const startZone = (zoneId: string | null) => {
    const zone = zones.find((candidate) => candidate.id === zoneId)
    setPlacingKey(null)
    setAnnouncing(null)
    setSelectedId(null)
    setSelectedAnnouncementId(null)
    setSelectedZoneId(zone?.id ?? null)
    setZoneError(null)
    setZoning({ zoneId: zone?.id ?? null, polygon: null, areaSquareMeters: 0, name: '', kind: zone?.kind ?? 'Authorized', corners: [] })
    setSheet(null)
  }
  /** A click on the map while drawing: one more corner, held inside the festival so the zone stays valid. */
  const addCorner = (at: LatLng) => {
    if (!zoning || zoning.polygon) return
    const kept = keepInside(at, festival.perimeter)
    const last = zoning.corners[zoning.corners.length - 1]
    // The two clicks of a double click (which closes) land on the same spot: one corner.
    if (last && Math.abs(last.lat - kept.lat) < 2e-6 && Math.abs(last.lng - kept.lng) < 2e-6) return
    if (zoning.corners.length >= zoneRules.maxPoints) {
      setNotice({ tone: 'error', text: `O zonă are cel mult ${zoneRules.maxPoints} de colțuri. Închide zona.` })
      return
    }
    if (kept.lat !== at.lat || kept.lng !== at.lng) setNotice({ tone: 'ok', text: 'Colțul era în afara festivalului: l-am pus pe marginea lui.' })
    setZoning({ ...zoning, corners: [...zoning.corners, kept] })
  }
  const undoCorner = () => {
    if (!zoning || zoning.polygon || zoning.corners.length === 0) return
    setZoning({ ...zoning, corners: zoning.corners.slice(0, -1) })
  }
  /** The outline closed: the corners become the zone it will be, or a sentence saying why it cannot. */
  const closeDraft = () => {
    if (!zoning || zoning.polygon) return
    const shape = shapeFromCorners(zoning.corners, festival.perimeter, zoneRules)
    if (!shape.ok) {
      setNotice({ tone: 'error', text: shape.problem })
      return
    }
    // The outline stays in view, as the zone it will be; its name and kind are asked for from the bar under it.
    setZoning({ ...zoning, polygon: shape.polygon, areaSquareMeters: shape.areaSquareMeters })
    setZoneError(null)
  }
  const saveZone = () => {
    if (!zoning?.polygon) return
    setZoneError(null)
    zoneSave.mutate({ zoneId: zoning.zoneId, name: zoning.name.trim(), kind: zoning.kind, polygon: zoning.polygon })
  }
  /** "Mută colțurile": the zone's own outline, with its corners as handles. */
  const adjustZone = (zoneId: string) => {
    const zone = zones.find((candidate) => candidate.id === zoneId)
    if (!zone) return
    startZone(zoneId)
    setZoning({ zoneId, polygon: zone.polygon, areaSquareMeters: outlineArea(zone.polygon), name: '', kind: zone.kind, corners: zone.polygon })
  }
  const drawAgain = () => {
    if (!zoning) return
    setZoning({ ...zoning, polygon: null, areaSquareMeters: 0, corners: [] })
    setZoneError(null)
    setSheet(null)
  }
  const cancelZone = () => {
    setZoning(null)
    setSheet(null)
  }
  const pick = (entry: CatalogEntry) => {
    setSelectedId(null)
    setAnnouncing(null)
    setZoning(null)
    setSelectedZoneId(null)
    setSelectedAnnouncementId(null)
    setPlacingKey(entry.key === placingKey ? null : entry.key)
    setContent({ tokens: entry.defaultTokens, prizeKey: entry.defaultPrizeKey ?? null, availableFromUtc: null, maxClaims: null })
    setSheet(null)
  }

  /** Puts the resource being placed where the organizer's phone is: one reading, sent in this one request, kept nowhere. */
  const placeHere = async () => {
    if (!placing || place.isPending || here.state === 'reading') return
    const target = placing
    setHere({ state: 'reading' })
    try {
      const fix = await readPhonePosition()
      if (placingNow.current !== target.key) return
      setHere(IDLE)
      setPhone({ ...fix.position, accuracyMeters: fix.accuracyMeters, isDemo: false })
      place.mutate(
        { resourceKey: target.key, position: fix.position, content: target.kind === 'Chest' ? content : undefined },
        {
          onSuccess: (spawn) =>
            setNotice({
              tone: 'ok',
              text:
                `${spawn.name}: ciornă în ${zoneNameNow(spawn.zoneId)}, la poziția telefonului (${accuracyLabel(fix.accuracyMeters)}).` +
                (fix.accuracyMeters > LOOSE_ACCURACY_METERS ? ' Precizie slabă: verifică pe hartă unde a ajuns.' : ' Apasă „Publică”.'),
            }),
          // The server's reason, as it came, next to how precise the reading was.
          onError: (error) => setHere({ state: 'refused', text: describeError(error), accuracyMeters: fix.accuracyMeters }),
        },
      )
    } catch (error) {
      if (placingNow.current !== target.key) return
      setHere({
        state: 'refused',
        text: error instanceof PhonePositionError ? error.message : 'Poziția telefonului nu a putut fi citită. Încearcă din nou.',
        accuracyMeters: null,
      })
    }
  }

  const mapProps = {
    festival,
    zones,
    // The live crowd, as a tint and a count on each zone; not while an outline is being drawn.
    crowd: zoning ? undefined : heatByZone(crowd.data),
    // Under a chest with rules the map writes its hour and how many opened it.
    spawns: spawns.map((spawn) => ({ ...spawn, note: organizerNote(spawn, festival.timeZoneId) })),
    selectedId,
    placing: placing ? { kind: placing.kind, radiusMeters: placing.defaultRadiusMeters } : null,
    onSelect: select,
    // Hold a resource and drag it; not while a place is being picked, a zone drawn or an announcement written.
    onSpawnMove:
      placing || announcing || zoning ? undefined : (spawnId: string, to: LatLng) => move.mutateAsync({ spawnId, position: to }),
    onMapClick: (position: LatLng) => {
      if (zoning) {
        // A zone is made by drawing, not by a tap.
      } else if (announcing) {
        announceAt(position)
      } else if (placing) {
        // Only a chest's content is the organizer's choice; the server checks it against its limits.
        if (!place.isPending) place.mutate({ resourceKey: placing.key, position, content: placing.kind === 'Chest' ? content : undefined })
      } else {
        setSelectedId(null)
        setSelectedAnnouncementId(null)
        setSelectedZoneId(null)
      }
    },
    // Every announcement, also the ones participants do not see right now, plus the one being written.
    announcements: [
      ...toMapAnnouncements(announcements, festival.timeZoneId, serverUtc),
      ...(announcing?.position
        ? [{ id: DRAFT_ANNOUNCEMENT, text: announcing.text.trim() || 'Anunț nou', position: announcing.position, hours: null, draft: true }]
        : []),
    ],
    selectedAnnouncementId: announcing?.position ? DRAFT_ANNOUNCEMENT : selectedAnnouncementId,
    onAnnouncement: (announcementId: string) => {
      if (announcementId !== DRAFT_ANNOUNCEMENT) selectAnnouncement(announcementId)
    },
    pointing: isAnnouncing,
    // Clicks put the outline's corners one by one; the map still moves between them.
    drawing: zoning !== null && zoning.polygon === null,
    draftCorners: zoning && !zoning.polygon ? zoning.corners : undefined,
    onCornerAdd: addCorner,
    onDraftClose: closeDraft,
    onCornerUndo: undoCorner,
    // The outline drawn and not saved yet; otherwise the zone being redrawn or looked at.
    outline: zoning?.polygon
      ? { polygon: zoning.polygon, forbidden: zoning.kind === 'Forbidden' }
      : (zoningZone ?? selectedZone)
        ? { polygon: (zoningZone ?? selectedZone)!.polygon, forbidden: (zoningZone ?? selectedZone)!.kind === 'Forbidden' }
        : null,
    // Once drawn, each corner is a handle. A corner taken past the festival's edge is held just inside it.
    onOutlineChange: zoning?.polygon
      ? (polygon: LatLng[]) => {
          const kept = polygon.map((corner) => keepInside(corner, festival.perimeter))
          setZoning((current) => (current?.polygon ? { ...current, polygon: kept, areaSquareMeters: outlineArea(kept) } : current))
        }
      : undefined,
    onZone: zoning || placing || announcing ? undefined : selectZone,
  }

  return (
    <main className="bf-we relative flex h-full flex-col overflow-hidden">
      <header className="hidden h-[54px] shrink-0 items-center gap-4 border-b border-border bg-card px-5 lg:flex">
        <Wordmark className="text-lg" />
        <span className="border-l border-border pl-4 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {festival.name}
        </span>
        <span className="rounded-lg bg-secondary px-3 py-1.5 text-sm font-semibold">Lume</span>
        <dl className="flex items-center gap-5 border-l border-border pl-4">
          <Stat label="Jucători" value={stats.players} />
          <Stat
            label="Colectări"
            note={stats.demoLocationClaims > 0 ? `${stats.demoLocationClaims} cu locație demo` : undefined}
            value={stats.claims}
          />
          <Stat label="Premii acordate" value={stats.prizesGranted} />
        </dl>

        <div className="ml-auto flex items-center gap-3">
          <LiveBadge state={live} />
          <span className="rounded-full border border-dashed border-input px-3 py-1 text-sm font-semibold">
            {unpublishedLabel(unpublishedChanges)}
          </span>
          <button
            className="h-9 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40"
            disabled={unpublishedChanges === 0 || publish.isPending}
            onClick={() => publish.mutate()}
            type="button"
          >
            {publish.isPending ? 'Se publică…' : 'Publică'}
          </button>
          <button className="text-sm font-semibold text-muted-foreground hover:text-foreground" onClick={() => clearSession('admin')} type="button">
            Ieși
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          className="bf-we-sheet flex w-[292px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-border bg-card p-4"
          data-open={leftOpen}
        >
          <SheetHeader onClose={() => setSheet(null)} title={leftView === 'catalog' ? 'Adaugă pe hartă' : festival.name} />

          <div className={leftView === 'catalog' ? 'flex flex-col gap-3' : 'flex flex-col gap-3 max-lg:hidden'}>
            <h2 className="hidden text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase lg:block">Catalog</h2>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background p-1">
              {kinds.map((kind) => (
                <button
                  className={
                    kind === tab
                      ? 'h-9 rounded-lg bg-primary text-sm font-bold text-primary-foreground'
                      : 'h-9 rounded-lg text-sm font-semibold text-muted-foreground hover:text-foreground'
                  }
                  key={kind}
                  onClick={() => setTab(kind)}
                  type="button"
                >
                  {resourceKindLabel[kind]}
                </button>
              ))}
            </div>

            {catalog
              .filter((entry) => entry.kind === tab)
              .map((entry) => {
                const active = entry.key === placingKey
                return (
                  <button
                    aria-pressed={active}
                    className={
                      active
                        ? 'relative flex items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3 text-left'
                        : 'relative flex items-center gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-input'
                    }
                    key={entry.key}
                    onClick={() => pick(entry)}
                    type="button"
                  >
                    <ResourceArt assetKey={entry.assetKey} kind={entry.kind} status="Published" />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{entry.name}</span>
                      <span className="block text-sm text-muted-foreground">{gives(entry)}</span>
                      <PrizeLine prize={findPrize(entry.defaultPrizeKey)} />
                    </span>
                    {active && (
                      <span className="absolute -top-2 right-3 rounded-full bg-primary px-2 text-[11px] font-bold text-primary-foreground">
                        se plasează
                      </span>
                    )}
                  </button>
                )
              })}
            <p className="text-sm text-muted-foreground">
              <span className="lg:hidden">Alege o resursă, apoi atinge harta într-o zonă sau pune-o unde ești tu.</span>
              <span className="hidden lg:inline">Alege o resursă, apoi dă click pe hartă.</span>
            </p>

            <h2 className="mt-1 border-t border-border pt-4 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Anunț</h2>
            <button
              aria-pressed={isAnnouncing}
              className={
                isAnnouncing
                  ? 'relative flex items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3 text-left'
                  : 'relative flex items-center gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-input'
              }
              onClick={startAnnouncing}
              type="button"
            >
              <AnnouncementArt />
              <span className="min-w-0">
                <span className="block truncate font-bold">Anunț pe hartă</span>
                <span className="block text-sm text-muted-foreground">Un mesaj scurt, la un loc: „Fii aici la 22:00”</span>
              </span>
              {isAnnouncing && (
                <span className="absolute -top-2 right-3 rounded-full bg-primary px-2 text-[11px] font-bold text-primary-foreground">se pune</span>
              )}
            </button>

            <h2 className="mt-1 border-t border-border pt-4 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Zonă</h2>
            <button
              aria-pressed={isZoning && !zoning.zoneId}
              className={
                isZoning && !zoning.zoneId
                  ? 'relative flex items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3 text-left'
                  : 'relative flex items-center gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-input disabled:opacity-50'
              }
              disabled={simpleMap}
              onClick={() => (isZoning && !zoning.zoneId ? cancelZone() : startZone(null))}
              type="button"
            >
              <span className="flex size-[52px] shrink-0 items-center justify-center rounded-[14px] bg-[#e9edf3]">
                <ZoneSwatch kind="Authorized" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-bold">Desenează o zonă</span>
                <span className="block text-sm text-muted-foreground">
                  {simpleMap ? 'Doar pe harta înclinată, care nu a pornit pe acest dispozitiv.' : 'Îi tragi conturul cu degetul, direct pe hartă'}
                </span>
              </span>
              {isZoning && !zoning.zoneId && (
                <span className="absolute -top-2 right-3 rounded-full bg-primary px-2 text-[11px] font-bold text-primary-foreground">se desenează</span>
              )}
            </button>
          </div>

          <div className={leftView === 'more' ? 'flex flex-col gap-3' : 'flex flex-col gap-3 max-lg:hidden'}>
            <div className="flex flex-col gap-2 rounded-xl bg-background p-3 lg:hidden">
              <span className="text-sm font-bold text-warn">Festival demo: amplasament și zone fictive</span>
              <span className="text-[13px] leading-snug text-muted-foreground">
                Festivalul și zonele sunt date de test, așezate peste un loc ales pentru demo.
                {' '}Harta e aceeași pe care o văd participanții.
              </span>
              <LiveBadge state={live} />
            </div>

            {/* On a phone right under the label, two taps from the map; on a desktop at the end of the column. */}
            <div className="lg:order-last lg:mt-2 lg:border-t lg:border-border lg:pt-4">
              <MoveFestival onMoved={festivalHere} />
            </div>

            <div className="flex items-center justify-between lg:mt-2 lg:border-t lg:border-border lg:pt-4">
              <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Pe hartă</h2>
              <span className="font-mono text-sm text-muted-foreground tabular-nums">{spawns.length}</span>
            </div>
            {spawns.length === 0 && <p className="text-sm text-muted-foreground">Nimic plasat încă.</p>}
            <ul className="flex flex-col gap-1">
              {spawns.map((spawn) => (
                <li key={spawn.id}>
                  <button
                    className={
                      spawn.id === selectedId
                        ? 'flex w-full items-center gap-1 rounded-lg bg-secondary px-2 py-1.5 text-left'
                        : 'flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60'
                    }
                    onClick={() => select(spawn.id)}
                    type="button"
                  >
                    <ResourceArt assetKey={spawn.assetKey} kind={spawn.kind} small status={spawn.status} />
                    <span className={spawn.status === 'Disabled' ? 'min-w-0 flex-1 truncate font-semibold text-muted-foreground' : 'min-w-0 flex-1 truncate font-semibold'}>
                      {spawn.name}
                    </span>
                    {spawn.maxClaims != null ? (
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground tabular-nums" title="Câți l-au deschis, din câți pot">
                        {spawn.claimCount}/{spawn.maxClaims}
                      </span>
                    ) : (
                      spawn.claimCount > 0 && (
                        <span className="shrink-0 font-mono text-[12px] text-muted-foreground tabular-nums" title="Participanți care l-au colectat">
                          ×{spawn.claimCount}
                        </span>
                      )
                    )}
                    <StatusBadge status={spawn.status} />
                  </button>
                </li>
              ))}
            </ul>

            <AnnouncementList announcements={announcements} nowUtc={serverUtc} onSelect={selectAnnouncement} selectedId={selectedAnnouncementId} />

            <ZoneList onSelect={selectZone} selectedId={selectedZoneId} zones={zones} />

            <div className="flex flex-col gap-3 border-t border-border pt-3 lg:hidden">
              <Legend catalog={catalog} />
              <button
                className="h-11 rounded-xl border border-input text-sm font-bold text-muted-foreground"
                onClick={() => clearSession('admin')}
                type="button"
              >
                Ieși din consolă
              </button>
            </div>
          </div>
        </aside>

        <section className="relative min-w-0 flex-1 bg-map">
          <div className="absolute inset-0" ref={mapArea} style={{ '--bf-marker-scale': initialMarkerScale } as CSSProperties}>
            {simpleMap ? (
              <LeafletWorldMap key={placeKey} {...mapProps} />
            ) : (
              <MapGuard onError={useSimpleMap}>
                <Suspense fallback={<p className="flex h-full items-center justify-center text-sm font-semibold text-slate-500">Se încarcă harta…</p>}>
                  <PlayMap {...mapProps} framePadding={FRAME_PADDING} me={phone} onUnavailable={useSimpleMap} recenterKey={recenterKey} />
                </Suspense>
              </MapGuard>
            )}
          </div>

          {/* The map's credit and "where am I", out of the way while a place is being picked. */}
          {!simpleMap && (
            <div
              className={
                placing || announcing || zoning
                  ? 'pointer-events-none absolute top-14 left-3 z-[900] lg:top-auto lg:bottom-2 lg:left-3'
                  : 'pointer-events-none absolute bottom-2 left-3 z-[900]'
              }
            >
              <MapCredit />
            </div>
          )}
          {!placing && !announcing && !zoning && (
            <MarkerSizeControl
              area={mapArea}
              className={simpleMap ? 'absolute right-3 bottom-3 z-[1000]' : 'absolute right-3 bottom-[4.25rem] z-[1000]'}
              initial={initialMarkerScale}
            />
          )}
          {!simpleMap && !placing && !announcing && !zoning && (
            <button
              aria-label={phone ? 'Arată unde sunt' : 'Arată-mă pe hartă'}
              className="absolute right-3 bottom-3 z-[1000] flex size-12 items-center justify-center rounded-full border border-border bg-background/95 text-foreground shadow-lg disabled:opacity-60"
              disabled={locating}
              onClick={() => void locate()}
              title="Unde sunt"
              type="button"
            >
              <LocateFixed aria-hidden className={locating ? 'size-5 animate-pulse' : 'size-5'} />
            </button>
          )}

          {/* "Mulțimea acum": on a computer always at the map's top left; on a phone opened from its chip. */}
          {!placing && !announcing && !zoning && (
            <div className="pointer-events-none absolute top-3 bottom-44 left-3 z-[1000] hidden lg:flex lg:flex-col">
              <CrowdPanel crowd={crowd.data} failed={crowd.isError} onNotice={setNotice} timeZoneId={festival.timeZoneId} zones={zones} />
            </div>
          )}
          {crowdOnPhone && !placing && !announcing && !zoning && (
            <div className="pointer-events-none absolute inset-x-3 top-12 bottom-20 z-[1001] flex flex-col lg:hidden">
              <CrowdPanel crowd={crowd.data} failed={crowd.isError} onNotice={setNotice} timeZoneId={festival.timeZoneId} zones={zones} />
            </div>
          )}

          {/* Phone: the counters, in one row that scrolls sideways over the map. */}
          <div className="bf-we-chips absolute inset-x-0 top-0 z-[1000] flex gap-2 overflow-x-auto px-3 py-2 lg:hidden">
            <Chip onClick={() => setCrowdOnPhone((open) => !open)}>
              Mulțimea <Count value={crowd.data?.total ?? 0} />
            </Chip>
            <Chip onClick={() => openLeft('more')} tone="warn">
              Locație demo
            </Chip>
            <Chip>
              <span className={`size-2 rounded-full ${liveDot[live]}`} />
              {liveText[live]}
            </Chip>
            <Chip>
              Jucători <Count value={stats.players} />
            </Chip>
            <Chip>
              Colectări <Count value={stats.claims} />
              {stats.demoLocationClaims > 0 && <span className="text-muted-foreground">({stats.demoLocationClaims} cu locație demo)</span>}
            </Chip>
            <Chip>
              Premii acordate <Count value={stats.prizesGranted} />
            </Chip>
            {simpleMap && <Chip>Hartă simplă</Chip>}
          </div>

          <div className="pointer-events-none absolute top-3 right-3 z-[1000] hidden flex-col items-end gap-2 lg:flex">
            <span
              className="rounded-full border border-warn/60 bg-background/85 px-3 py-1 text-[12px] font-bold text-warn"
              title="Festivalul și zonele sunt date de test, așezate peste un loc ales pentru demo."
            >
              Locație demo · zone fictive
            </span>
            {simpleMap && (
              <span
                className="rounded-full bg-background/85 px-3 py-1 text-[12px] font-semibold text-muted-foreground"
                title="Harta înclinată nu a putut porni pe acest dispozitiv; aceasta e harta simplă."
              >
                Hartă simplă
              </span>
            )}
          </div>
          {/* Not while placing: the hint with its button takes that strip of the map. */}
          {!placing && !announcing && !zoning && (
            <div className="pointer-events-none absolute bottom-9 left-3 z-[1000] hidden lg:block">
              <Legend catalog={catalog} />
            </div>
          )}
          {/* "Creează festivalul la locația mea": the prepared festival set down where the organizer is, from the map's bottom edge.
              Above the map's credit on a phone; on a computer beside the round "Unde sunt" button, clear of the legend. */}
          {!placing && !announcing && !zoning && !crowdOnPhone && (
            <div className="pointer-events-none absolute inset-x-16 bottom-14 z-[1000] mx-auto max-w-[26rem] lg:inset-x-auto lg:right-[4.5rem] lg:bottom-3 lg:mx-0 lg:w-[26rem]">
              <MoveFestival onMoved={festivalHere} variant="map" />
            </div>
          )}

          {placing && (
            <PlacingBar
              art={<ResourceArt assetKey={placing.assetKey} kind={placing.kind} status="Draft" />}
              busy={place.isPending}
              contentLabel="Conținut"
              desktopHint="Click pe hartă pentru a plasa"
              here={here}
              hint="Atinge harta într-o zonă"
              name={placing.name}
              onCancel={() => setPlacingKey(null)}
              onContent={placing.kind === 'Chest' ? () => setSheet('properties') : undefined}
              onHere={() => void placeHere()}
              summary={placing.kind === 'Chest' ? contentSummary(content, findPrize(content.prizeKey), festival) : gives(placing)}
            />
          )}
          {announcing && (
            <PlacingBar
              art={<AnnouncementArt />}
              busy={announce.isPending}
              contentLabel="Text"
              desktopHint={announcing.position ? 'Click pe hartă ca să muți locul anunțului' : 'Click pe hartă acolo unde vrei anunțul'}
              here={here}
              hint={announcing.position ? 'Atinge harta ca să muți locul anunțului' : 'Atinge harta acolo unde vrei anunțul'}
              name="Anunț"
              onCancel={() => setAnnouncing(null)}
              onContent={announcing.position ? () => setSheet('properties') : undefined}
              onHere={() => void announceHere()}
              summary={announcing.text.trim() || 'Un mesaj scurt, la un loc de pe hartă'}
            />
          )}
          {zoning && (
            <DrawBar
              corners={zoning.corners.length}
              drawn={zoning.polygon !== null}
              onAgain={drawAgain}
              onClose={closeDraft}
              onUndo={undoCorner}
              onCancel={cancelZone}
              busy={zoneSave.isPending}
              // A redrawn zone has nothing more to ask: its main button saves. A new one opens its name and kind.
              onDetails={() => (zoning.zoneId ? saveZone() : setSheet('properties'))}
              zoneName={zoningZone?.name ?? null}
            />
          )}
        </section>

        <aside
          className="bf-we-sheet flex w-[320px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-border bg-card p-4"
          data-open={sheet === 'properties'}
        >
          <SheetHeader
            onClose={() => setSheet(null)}
            title={zoning ? (zoning.zoneId ? 'Contur nou' : 'Zonă nouă') : announcing ? 'Anunț nou' : placing ? 'Ce pui pe hartă' : selectedZone ? 'Zonă' : 'Proprietăți'}
          />
          <h2 className="hidden border-b border-border pb-3 font-bold lg:block">Proprietăți</h2>

          {zoning &&
            (zoning.polygon ? (
              <ZoneForm
                areaSquareMeters={zoning.areaSquareMeters}
                busy={zoneSave.isPending}
                error={zoneError}
                kind={zoning.kind}
                maxNameLength={zoneRules.maxNameLength}
                name={zoning.name}
                onAgain={drawAgain}
                onCancel={cancelZone}
                onChange={(next) => {
                  setZoning({ ...zoning, ...next })
                  setZoneError(null)
                }}
                onSave={saveZone}
                zone={zoningZone}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Desenează pe hartă conturul {zoningZone ? `nou pentru ${zoningZone.name}` : 'zonei'}: dă click pe rând în fiecare colț, apoi pe primul colț ca s-o închizi. Apoi îi dai
                {zoningZone ? ' doar „Salvează”.' : ' un nume și alegi ce fel de zonă e.'}
              </p>
            ))}

          {announcing &&
            (announcing.position ? (
              <AnnouncementForm
                busy={announce.isPending}
                draft={announcing}
                error={announceError}
                festival={festival}
                maxLength={announcementRules.maxTextLength}
                nowUtc={serverUtc}
                onCancel={() => {
                  setAnnouncing(null)
                  setSheet(null)
                }}
                onChange={(next) => {
                  setAnnouncing(next)
                  setAnnounceError(null)
                }}
                onSubmit={() => {
                  if (!announcing.position) return
                  setAnnounceError(null)
                  announce.mutate({
                    text: announcing.text.trim(),
                    position: announcing.position,
                    visibleFromUtc: announcing.visibleFromUtc,
                    visibleUntilUtc: announcing.visibleUntilUtc,
                  })
                }}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Alege pe hartă locul anunțului. Apoi îi scrii textul aici.</p>
            ))}

          {placing && (
            <>
              <p className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Plasezi</p>
              <div className="flex items-center gap-3">
                <ResourceArt assetKey={placing.assetKey} kind={placing.kind} status="Draft" />
                <span>
                  <span className="block text-lg font-extrabold">{placing.name}</span>
                  <span className="block text-sm text-muted-foreground">{resourceKindLabel[placing.kind]}</span>
                </span>
              </div>
              {placing.kind === 'Chest' && (
                <ChestContentEditor
                  content={content}
                  festival={festival}
                  limits={claimLimits}
                  nowUtc={serverUtc}
                  onChange={setContent}
                  prizes={prizes}
                  rules={rules}
                />
              )}
              {placing.kind === 'Collectible' && (
                <p className="rounded-xl bg-background p-3 text-sm">
                  Dă <span className="font-semibold">{formatTokens(placing.defaultTokens)}</span> fiecărui participant care îl ia.
                </p>
              )}
              <dl className="grid grid-cols-2 gap-y-2 rounded-xl bg-background p-3 text-sm">
                <dt className="text-muted-foreground">Raza implicită</dt>
                <dd className="font-mono tabular-nums">{placing.defaultRadiusMeters} m</dd>
                <dt className="text-muted-foreground">Se creează ca</dt>
                <dd>Ciornă</dd>
              </dl>
              <p className="text-sm text-muted-foreground">
                Poți plasa doar în zonele festivalului. Serverul verifică poziția: în zonele neautorizate și în afara zonelor refuză.
              </p>
              <button
                className="h-12 rounded-xl bg-primary text-sm font-bold text-primary-foreground lg:hidden"
                onClick={() => setSheet(null)}
                type="button"
              >
                Gata · alege locul pe hartă
              </button>
              <button
                className="mt-auto h-11 rounded-xl border border-input text-sm font-bold hover:bg-secondary"
                onClick={() => {
                  setPlacingKey(null)
                  setSheet(null)
                }}
                type="button"
              >
                Anulează plasarea<span className="hidden lg:inline"> · Esc</span>
              </button>
            </>
          )}

          {!placing && !announcing && !zoning && selected && (
            <SelectedSpawn
              busy={remove.isPending}
              festival={festival}
              nowUtc={serverUtc}
              onRemove={() => remove.mutate(selected.id)}
              prize={findPrize(selected.prizeKey)}
              spawn={selected}
              zoneName={zoneName(selected.zoneId)}
            />
          )}

          {!placing && !announcing && !zoning && !selected && selectedAnnouncement && (
            <AnnouncementDetails
              announcement={selectedAnnouncement}
              busy={unannounce.isPending}
              festival={festival}
              nowUtc={serverUtc}
              onRemove={() => unannounce.mutate(selectedAnnouncement.id)}
              zoneName={selectedAnnouncement.zoneId ? zoneName(selectedAnnouncement.zoneId) : null}
            />
          )}

          {!placing && !announcing && !zoning && !selected && !selectedAnnouncement && selectedZone && (
            <ZoneDetails
              busy={zoneChange.isPending || zoneRemove.isPending}
              canDraw={!simpleMap}
              error={zoneError}
              // A zone renamed from elsewhere starts the form again from its saved name.
              key={`${selectedZone.id}:${selectedZone.name}`}
              maxNameLength={zoneRules.maxNameLength}
              onActive={(isActive) => zoneChange.mutate({ zoneId: selectedZone.id, isActive })}
              onKind={(kind) => zoneChange.mutate({ zoneId: selectedZone.id, kind })}
              onAdjust={() => adjustZone(selectedZone.id)}
              onRedraw={() => startZone(selectedZone.id)}
              onRemove={() => zoneRemove.mutate(selectedZone.id)}
              onRename={(name) => zoneChange.mutate({ zoneId: selectedZone.id, name })}
              // What stands on its ground, also where another zone of the festival lies over it.
              resources={
                spawns.filter(
                  (spawn) => spawn.status !== 'Disabled' && (spawn.zoneId === selectedZone.id || outlineHolds(selectedZone.polygon, spawn.position)),
                ).length
              }
              zone={selectedZone}
            />
          )}

          {!placing && !announcing && !zoning && !selected && !selectedAnnouncement && !selectedZone && (
            <p className="text-sm text-muted-foreground">
              Alege o resursă din catalog ca s-o plasezi, sau un marcaj, un anunț ori numele unei zone de pe hartă ca să-i vezi detaliile.
            </p>
          )}
        </aside>
      </div>

      {/* Phone: what the organizer does most, under the thumb. */}
      <nav aria-label="Acțiuni pe hartă" className="bf-we-bar flex shrink-0 items-stretch gap-2 border-t border-border bg-card px-3 pt-2 lg:hidden">
        <button
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-input text-[15px] font-bold"
          onClick={() => openLeft('catalog')}
          type="button"
        >
          <Plus aria-hidden className="size-5" />
          Adaugă
        </button>
        <button
          className={
            unpublishedChanges > 0
              ? 'h-12 flex-[1.35] rounded-xl bg-primary text-[15px] font-bold text-primary-foreground disabled:opacity-60'
              : 'h-12 flex-[1.35] rounded-xl border border-border text-sm font-semibold text-muted-foreground'
          }
          disabled={unpublishedChanges === 0 || publish.isPending}
          onClick={() => publish.mutate()}
          type="button"
        >
          {publish.isPending ? 'Se publică…' : unpublishedChanges > 0 ? `Publică (${unpublishedChanges})` : 'Totul e publicat'}
        </button>
        <button
          aria-label="Mai mult: ce e pe hartă, legendă, ieșire"
          className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl border border-input"
          onClick={() => openLeft('more')}
          type="button"
        >
          <Ellipsis aria-hidden className="size-6" />
        </button>
      </nav>

      <button
        aria-label="Închide panoul"
        className="bf-we-scrim lg:hidden"
        data-open={sheet !== null}
        onClick={() => setSheet(null)}
        tabIndex={sheet === null ? -1 : 0}
        type="button"
      />

      {notice && (
        <p
          className={
            notice.tone === 'error'
              ? 'bf-we-notice absolute top-3 left-1/2 z-[1300] w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-xl border border-destructive bg-background/95 px-4 py-2 text-sm font-semibold text-destructive shadow-2xl lg:top-[66px] lg:max-w-xl'
              : 'bf-we-notice absolute top-3 left-1/2 z-[1300] w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-xl border border-ok/60 bg-background/95 px-4 py-2 text-sm font-semibold text-ok shadow-2xl lg:top-[66px] lg:max-w-xl'
          }
          key={notice.text}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}
    </main>
  )
}

/** Catches a map that breaks while loading or drawing (its code not arriving, for one), so the page shows the simple map instead of nothing. */
class MapGuard extends Component<{ onError: () => void; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.broken ? null : this.props.children
  }
}

/** The top of a bottom sheet on a phone: a grip, what the sheet is, and a way out. Not drawn from 1024 px up. */
function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sticky -top-4 z-10 -mx-4 -mt-4 flex flex-col gap-1 bg-card px-4 pt-2 pb-2 lg:hidden">
      <span aria-hidden className="mx-auto h-1 w-10 rounded-full bg-input" />
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate text-lg font-extrabold">{title}</h2>
        <button aria-label="Închide" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary" onClick={onClose} type="button">
          <X aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}

/** One counter or label in the phone's top row. With `onClick` it is a button (taller to the touch than it looks). */
function Chip({ children, tone, onClick }: { children: ReactNode; tone?: 'warn'; onClick?: () => void }) {
  const look =
    tone === 'warn'
      ? 'flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-warn/60 bg-background/90 px-3 text-[13px] font-bold whitespace-nowrap text-warn shadow-lg'
      : 'flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/90 px-3 text-[13px] font-semibold whitespace-nowrap shadow-lg'
  if (!onClick) return <span className={look}>{children}</span>
  return (
    <button className={`${look} relative after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']`} onClick={onClick} type="button">
      {children}
      <span aria-hidden>›</span>
    </button>
  )
}

function Count({ value }: { value: number }) {
  return <span className="font-mono font-bold tabular-nums">{value.toLocaleString('ro-RO')}</span>
}

/**
 * Shown while a resource is being placed. On a phone it is a card over the bottom of the map: what
 * is being placed, the hint, "put it where I stand" and a way out. From 1024 px up it is the small
 * hint under the map, with the same button next to it.
 */
function PlacingBar({
  name,
  art,
  summary,
  hint,
  desktopHint,
  contentLabel,
  busy,
  here,
  onHere,
  onContent,
  onCancel,
}: {
  name: string
  art: ReactNode
  summary: string
  /** What to do next, said for a finger and for a mouse. */
  hint: string
  desktopHint: string
  contentLabel: string
  busy: boolean
  here: Here
  onHere: () => void
  /** Opens what is being placed (a chest's content, an announcement's text), when there is something to choose. */
  onContent?: () => void
  onCancel: () => void
}) {
  const reading = here.state === 'reading'
  return (
    <div className="bf-we-placing absolute inset-x-3 bottom-3 z-[1000] flex flex-col gap-2.5 rounded-2xl border border-border bg-popover/95 p-3 shadow-2xl lg:inset-x-auto lg:bottom-8 lg:left-1/2 lg:w-max lg:max-w-[min(92%,46rem)] lg:-translate-x-1/2 lg:flex-row lg:flex-wrap lg:items-center lg:gap-3 lg:rounded-xl lg:px-4 lg:py-2">
      <div className="flex items-center gap-3 lg:hidden">
        {art}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-extrabold">{name}</span>
          <span className="block truncate text-[13px] text-muted-foreground">{summary}</span>
        </span>
        {onContent && (
          <button
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-input px-3 text-sm font-bold"
            onClick={onContent}
            type="button"
          >
            <SlidersHorizontal aria-hidden className="size-4" />
            {contentLabel}
          </button>
        )}
      </div>

      <p className="text-sm font-semibold" role="status">
        {busy ? (
          'Se verifică pe server…'
        ) : reading ? (
          'Se citește poziția telefonului…'
        ) : (
          <>
            <span className="lg:hidden">{hint}</span>
            <span className="hidden lg:inline">
              {desktopHint}
              <span className="text-muted-foreground"> · </span>
              <kbd className="rounded border border-input px-1.5 py-0.5 font-mono text-[11px]">Esc</kbd> anulează
            </span>
          </>
        )}
      </p>

      <div className="flex gap-2">
        <button
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-primary bg-primary/10 px-3 text-sm font-bold text-primary disabled:opacity-50 lg:h-9 lg:flex-none lg:rounded-lg"
          disabled={busy || reading}
          onClick={onHere}
          type="button"
        >
          {reading ? (
            <span aria-hidden className="bf-we-seek size-4 rounded-full border-2 border-primary/30 border-t-primary" />
          ) : (
            <LocateFixed aria-hidden className="size-4" />
          )}
          Pune aici · poziția mea
        </button>
        <button className="h-11 rounded-xl border border-input px-4 text-sm font-bold lg:hidden" onClick={onCancel} type="button">
          Anulează
        </button>
      </div>

      {here.state === 'refused' && (
        <p className="basis-full text-[13px] leading-snug font-semibold text-destructive" role="alert">
          {here.accuracyMeters !== null && (
            <span className="font-mono font-bold text-foreground tabular-nums">poziția telefonului, {accuracyLabel(here.accuracyMeters)} · </span>
          )}
          {here.text}
        </p>
      )}
    </div>
  )
}

function SelectedSpawn({
  spawn,
  zoneName,
  prize,
  festival,
  nowUtc,
  busy,
  onRemove,
}: {
  spawn: AdminSpawn
  zoneName: string
  prize: Prize | null
  festival: Festival
  /** The server's clock when the world was read. */
  nowUtc: string
  busy: boolean
  onRemove: () => void
}) {
  const notYet = spawn.availableFromUtc != null && Date.parse(spawn.availableFromUtc) > Date.parse(nowUtc)
  const usedUp = spawn.maxClaims != null && spawn.claimCount >= spawn.maxClaims
  return (
    <>
      <div className="flex items-center gap-3">
        <ResourceArt assetKey={spawn.assetKey} kind={spawn.kind} status={spawn.status} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold">{spawn.name}</span>
          <span className="block text-sm text-muted-foreground">{resourceKindLabel[spawn.kind]}</span>
        </span>
        <StatusBadge status={spawn.status} />
      </div>
      <dl className="grid grid-cols-2 gap-y-2 rounded-xl bg-background p-3 text-sm">
        {spawn.kind !== 'Npc' && (
          <>
            <dt className="text-muted-foreground">Conține</dt>
            <dd>
              <span className="font-semibold">{formatTokens(spawn.tokens)}</span>
              {prize && (
                <span className="block">
                  + {prize.name}
                  <span className="block text-[12px] font-semibold text-warn">premiu</span>
                </span>
              )}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">Zonă</dt>
        <dd>{zoneName}</dd>
        <dt className="text-muted-foreground">Rază</dt>
        <dd className="font-mono tabular-nums">{spawn.radiusMeters} m</dd>
        <dt className="text-muted-foreground">Poziție</dt>
        <dd className="font-mono text-[12px] tabular-nums">
          {spawn.position.lat.toFixed(5)}, {spawn.position.lng.toFixed(5)}
        </dd>
        <dt className="text-muted-foreground">Plasat la</dt>
        <dd className="font-mono tabular-nums">{clock(spawn.createdUtc)}</dd>
        {spawn.publishedUtc && (
          <>
            <dt className="text-muted-foreground">Publicat la</dt>
            <dd className="font-mono tabular-nums">{clock(spawn.publishedUtc)}</dd>
          </>
        )}
        {spawn.availableFromUtc && (
          <>
            <dt className="text-muted-foreground">{notYet ? 'Apare' : 'A apărut'}</dt>
            <dd>
              <span className="font-semibold">{festivalAt(spawn.availableFromUtc, festival.timeZoneId, nowUtc)}</span>
              {notYet && <span className="block text-[12px] font-semibold text-warn">încă nu poate fi deschis</span>}
            </dd>
          </>
        )}
        {spawn.maxClaims != null && (
          <>
            <dt className="text-muted-foreground">Limită</dt>
            <dd>
              <span className="font-semibold">{formatOpenings(spawn.claimCount, spawn.maxClaims)}</span>
              {usedUp && <span className="block text-[12px] font-semibold text-warn">epuizat</span>}
            </dd>
          </>
        )}
        {spawn.kind !== 'Npc' && spawn.status !== 'Draft' && spawn.maxClaims == null && (
          <>
            <dt className="text-muted-foreground">Colectat de</dt>
            <dd className="font-mono tabular-nums">
              {spawn.claimCount} {spawn.claimCount === 1 ? 'participant' : 'participanți'}
            </dd>
          </>
        )}
      </dl>
      {spawn.kind === 'Npc' && <NpcMission spawn={spawn} />}
      {spawn.status === 'Draft' && <p className="text-sm text-muted-foreground">Participanții nu văd ciorna până nu apeși „Publică”.</p>}
      {spawn.status === 'Disabled' && <p className="text-sm text-muted-foreground">Scos de pe hartă. Participanții nu îl mai văd.</p>}
      {spawn.status !== 'Disabled' && (
        <button
          className="mt-auto h-11 rounded-xl border border-destructive/50 text-sm font-bold text-destructive hover:bg-destructive/10 disabled:opacity-40"
          disabled={busy}
          onClick={onRemove}
          type="button"
        >
          {spawn.status === 'Draft' ? 'Șterge ciorna' : 'Scoate de pe hartă'}
        </button>
      )}
    </>
  )
}

/** One live counter in the top bar. The numbers are counted by the server from saved rows. */
function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">{label}</dt>
      <dd className="font-mono text-base font-bold tabular-nums">{value}</dd>
      {note && <span className="text-[11px] text-muted-foreground">({note})</span>}
    </div>
  )
}

/** The real-world prize a resource also gives. Demo prizes are fictional and say so. */
function PrizeLine({ prize }: { prize: Prize | null }) {
  if (!prize) return null
  return (
    <span className="mt-1 block text-[12px] leading-snug text-muted-foreground">
      <span className="font-semibold text-foreground">+ {prize.name}</span> · {prize.sponsor}
      <span className="block">
        Premiu ·{' '}
        <span className="font-mono tabular-nums">
          {prize.granted}/{prize.stock}
        </span>{' '}
        acordate
      </span>
    </span>
  )
}

const TOKEN_PRESETS = [5, 10, 20, 50]

/** What the organizer puts in the chest being placed. The server enforces the same limits. */
function ChestContentEditor({
  content,
  prizes,
  rules,
  festival,
  nowUtc,
  limits,
  onChange,
}: {
  content: ChestContent
  prizes: Prize[]
  rules: AdminWorld['rules']
  festival: Festival
  nowUtc: string
  limits: AdminWorld['claimLimits']
  onChange: (next: ChestContent) => void
}) {
  const clamp = (value: number) =>
    Math.min(rules.maxChestTokens, Math.max(rules.minChestTokens, Number.isFinite(value) ? Math.round(value) : rules.minChestTokens))
  const prize = prizes.find((candidate) => candidate.key === content.prizeKey) ?? null
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl bg-background p-3">
      <legend className="float-left mb-1 w-full text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Conținutul cufărului</legend>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm text-muted-foreground">Jetoane</span>
        <div className="grid grid-cols-4 gap-1.5">
          {TOKEN_PRESETS.filter((preset) => preset >= rules.minChestTokens && preset <= rules.maxChestTokens).map((preset) => (
            <button
              aria-pressed={content.tokens === preset}
              className={
                content.tokens === preset
                  ? 'h-9 min-w-0 rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground tabular-nums'
                  : 'h-9 min-w-0 rounded-lg border border-input font-mono text-sm font-semibold tabular-nums hover:bg-secondary'
              }
              key={preset}
              onClick={() => onChange({ ...content, tokens: preset })}
              type="button"
            >
              {preset}
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
          <span>
            sau alt număr ({rules.minChestTokens}–{rules.maxChestTokens})
          </span>
          <input
            className="h-9 w-20 min-w-0 rounded-lg border border-input bg-card px-2 text-right font-mono text-sm text-foreground tabular-nums"
            max={rules.maxChestTokens}
            min={rules.minChestTokens}
            onChange={(event) => onChange({ ...content, tokens: clamp(event.target.valueAsNumber) })}
            type="number"
            value={content.tokens}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Premiu (opțional)</span>
        <select
          className="h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm"
          onChange={(event) => onChange({ ...content, prizeKey: event.target.value || null })}
          value={content.prizeKey ?? ''}
        >
          <option value="">Fără premiu</option>
          {prizes.map((candidate) => (
            <option key={candidate.key} value={candidate.key}>
              {candidate.name} · {candidate.sponsor} ({Math.max(0, candidate.stock - candidate.granted)} rămase)
            </option>
          ))}
        </select>
      </label>
      {prize && (
        <p className="text-[12px] leading-snug text-muted-foreground">
          
          Se dă în limita stocului și se ridică de la {prize.pickupZoneName}.
        </p>
      )}
      <ChestRulesEditor
        festival={festival}
        limits={limits}
        nowUtc={nowUtc}
        onChange={(next) => onChange({ ...content, ...next })}
        rules={{ availableFromUtc: content.availableFromUtc, maxClaims: content.maxClaims }}
      />
    </fieldset>
  )
}

/**
 * A resource as the map draws it: the object's own picture (the same one participants see), on a
 * light tile. A draft has a dashed edge; one taken off the map is greyed.
 */
function ResourceArt({ assetKey, kind, status, small = false }: { assetKey?: string; kind: ResourceKind; status: SpawnStatus; small?: boolean }) {
  const state = status === 'Draft' ? ' bf-we-art-draft' : status === 'Disabled' ? ' bf-we-art-off' : ''
  return (
    <span aria-hidden className={`bf-we-art${small ? ' bf-we-art-small' : ''}${state}`}>
      <SpawnArt assetKey={assetKey} kind={kind} size={small ? 26 : 42} />
    </span>
  )
}

/** Metres between two points, near enough for "how far is the phone from the festival". */
function metersBetween(a: LatLng, b: LatLng): number {
  const metresPerDegree = 111_320
  const north = (a.lat - b.lat) * metresPerDegree
  const east = (a.lng - b.lng) * metresPerDegree * Math.cos((b.lat * Math.PI) / 180)
  return Math.hypot(north, east)
}

/** Who made the map underneath. Always on screen: the map data's licence asks for it. (The simple map writes its own.) */
function MapCredit() {
  const link = 'pointer-events-auto underline-offset-2 hover:underline'
  return (
    <p className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] leading-4 whitespace-nowrap text-slate-600">
      <a className={link} href="https://openfreemap.org" rel="noreferrer" target="_blank">
        OpenFreeMap
      </a>{' '}
      ©{' '}
      <a className={link} href="https://www.openmaptiles.org/" rel="noreferrer" target="_blank">
        OpenMapTiles
      </a>{' '}
      · ©{' '}
      <a className={link} href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">
        OpenStreetMap
      </a>
    </p>
  )
}

function StatusBadge({ status }: { status: SpawnStatus }) {
  const tone =
    status === 'Published'
      ? 'border-ok/50 bg-ok/10 text-ok'
      : status === 'Draft'
        ? 'border-dashed border-input text-foreground'
        : 'border-border bg-secondary text-muted-foreground'
  return <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${tone}`}>{spawnStatusLabel[status]}</span>
}

const liveDot: Record<LiveState, string> = { live: 'bg-ok', connecting: 'bg-warn', offline: 'bg-destructive' }
const liveText: Record<LiveState, string> = { live: 'Live', connecting: 'Se conectează…', offline: 'Fără legătură live' }

function LiveBadge({ state }: { state: LiveState }) {
  return (
    <span className="flex items-center gap-2 text-sm font-semibold" role="status">
      <span className={`size-2.5 rounded-full ${liveDot[state]}`} />
      {liveText[state]}
    </span>
  )
}

function Legend({ catalog }: { catalog: CatalogEntry[] }) {
  const sample = (kind: ResourceKind) => catalog.find((entry) => entry.kind === kind)?.assetKey
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-border bg-background/90 px-3 py-2 text-[12px] font-semibold">
      {kinds.map((kind) => (
        <span className="flex items-center" key={kind}>
          <ResourceArt assetKey={sample(kind)} kind={kind} small status="Published" />
          {resourceKindLabel[kind]}
        </span>
      ))}
      <span className="flex items-center">
        <ResourceArt assetKey={sample('Chest')} kind="Chest" small status="Draft" />
        Ciornă
      </span>
      <span className="flex items-center gap-2">
        <span className="mx-2.5 size-3 rounded-sm border-2 border-[#0a7f5e] bg-[#2fd6a3]/50" />
        Zonă
      </span>
      <span className="flex items-center gap-2">
        <span className="mx-2.5 size-3 rounded-sm border-2 border-[#c92a2a] bg-[#f87171]/50" />
        Neautorizată
      </span>
    </div>
  )
}
