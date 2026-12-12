import type { components } from '@/api/schema'
import type { Zone } from '@/shared/zones'

export type LatLng = components['schemas']['LatLng']
export type Festival = components['schemas']['FestivalView']
export type ResourceKind = components['schemas']['ResourceKind']
export type SpawnStatus = components['schemas']['SpawnStatus']
export type AdminSpawn = components['schemas']['SpawnView']
export type CatalogEntry = components['schemas']['CatalogEntryView']
export type AdminWorld = components['schemas']['AdminWorldResponse']
export type Announcement = components['schemas']['AnnouncementView']

/** What a map needs to draw one of the organizer's announcements: a short text standing at a point. */
export type MapAnnouncement = {
  id: string
  text: string
  position: LatLng
  /** "până la 23:00", "de la 21:30 până la 23:00"…, or null when it is shown without hours. */
  hours: string | null
  /** Organizer only: participants do not see it at this moment (it starts later, or it has ended). */
  hidden?: 'later' | 'ended'
  /** Organizer only: still being written, not saved yet. */
  draft?: boolean
}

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
  /**
   * The hour a chest appears at. A participant gets it only while the hour has not come yet;
   * the organizer gets it whenever the chest has one.
   */
  availableFromUtc?: string | null
  /** Why this participant cannot take it right now: its hour has not come, or its openings are used up. */
  closed?: 'notYet' | 'exhausted'
  /** A short line written under the marker: its hour, how many opened it. Never text typed by a person. */
  note?: string | null
}

/**
 * Where the participant is, for drawing only. `isDemo` marks a position chosen on the map instead
 * of read from the GPS; `heading` is in degrees clockwise from north, when the phone knows it.
 */
export type PlayerPosition = components['schemas']['PositionSample'] & { heading?: number | null }

/**
 * The same props for both map implementations: the festival's map (`play/map/PlayMap`, shown to the
 * participant and to the organizer alike) and the simple one that takes over when it cannot start.
 */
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
  /** The participant's avatar, drawn as a figure on their position on the big map; null: the default figure. */
  meLook?: components['schemas']['AvatarLook'] | null
  /** The organizer's announcements. The participant's map opens one when it is tapped. */
  announcements?: MapAnnouncement[]
  /** Organizer: the announcement whose details are open. */
  selectedAnnouncementId?: string | null
  /** Organizer: an announcement was clicked. */
  onAnnouncement?: (announcementId: string) => void
  /** Organizer: a place is being picked on the map (for an announcement), so the cursor says so. */
  pointing?: boolean
  /**
   * Organizer: a zone's outline is being drawn corner by corner: each click (or tap) on the map adds
   * a corner, the map still moves between clicks, and a click on the first corner (or a double click)
   * closes it. Only the festival's own map can do this, not the simple one.
   */
  drawing?: boolean
  /**
   * Organizer: the live crowd per zone id: how many festival-goers with the app open are there (null:
   * some, under the anonymity threshold), how many on a demo location, and how warm the zone's tint is (0–1).
   */
  crowd?: Record<string, { active: number | null; demo: number; level: number }>
  /** Organizer, while drawing: the corners placed so far, in order. */
  draftCorners?: LatLng[]
  /** Organizer, while drawing: a click on the map adds a corner here. */
  onCornerAdd?: (at: LatLng) => void
  /** Organizer, while drawing: a click on the first corner, a double click or Enter closes the outline. */
  onDraftClose?: () => void
  /** Organizer, while drawing: Backspace takes back the last corner. */
  onCornerUndo?: () => void
  /** Organizer: an outline shown over the zones with a thick lime edge: a zone not saved yet, or the one being looked at. */
  outline?: { polygon: LatLng[]; forbidden?: boolean } | null
  /**
   * Organizer: when given, every corner of `outline` is a handle a finger can take and move, and
   * this is called with the outline as it is while a corner moves.
   */
  onOutlineChange?: (polygon: LatLng[]) => void
  /** Organizer: a zone's name was tapped on the map. */
  onZone?: (zoneId: string) => void
  /**
   * Organizer: when given, a resource held under the finger (or the mouse) for a moment can be dragged
   * to another place; this is called once, where it was let go. The parent asks the server, which decides;
   * the resource waits where it was let go until the returned promise settles. Only the festival's own
   * map can do this, not the simple one.
   */
  onSpawnMove?: (spawnId: string, to: LatLng) => Promise<unknown> | void
  /**
   * Room kept free around the festival when it is framed, in pixels, for whatever the screen lays
   * over the map. The default suits the participant's screen (a top bar and a bottom sheet).
   */
  framePadding?: { top: number; bottom: number; left: number; right: number }
  /** Change it to bring the camera back to the participant, or to the whole festival. */
  recenterKey?: number
  /**
   * Participant: how the camera moves. `follow` keeps the participant in view, turned to where the
   * phone faces (north up without a compass) and tilted like a navigation app; `overview` frames
   * the whole festival; `free` leaves the camera where the finger put it. Changing `key` repeats
   * the move (the same button pressed again). Left out, the map frames the festival once, as before.
   */
  camera?: { mode: 'follow' | 'overview' | 'free'; key: number }
  /** Participant: the finger moved the map while it was following, so it no longer follows. */
  onCameraFree?: () => void
  /** Participant: the straight line drawn from the participant to the target they are guided to. */
  route?: { from: LatLng; to: LatLng } | null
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
  Npc: 'Personaj',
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

function inFestivalZone(timeZoneId: string, locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: timeZoneId })
  } catch {
    // A browser that does not know the zone still shows a time: its own.
    return new Intl.DateTimeFormat(locale, options)
  }
}

/** "22:00": an hour as people at the festival read it, in the festival's own time zone. */
export function festivalHour(utc: string | Date, timeZoneId: string): string {
  return inFestivalZone(timeZoneId, 'ro-RO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(utc))
}

/** The festival's calendar day of a moment, as "2026-12-12". */
export function festivalDay(utc: string | Date, timeZoneId: string): string {
  // The Canadian format is year-month-day, the same as a date input's value.
  return inFestivalZone(timeZoneId, 'en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(utc))
}

/** "sâmbătă, 12 dec.": a day of the festival, named. `short` writes the weekday as "sâm.". */
export function festivalDayName(utc: string | Date, timeZoneId: string, weekday: 'long' | 'short' = 'long'): string {
  return inFestivalZone(timeZoneId, 'ro-RO', { weekday, day: 'numeric', month: 'short' }).format(new Date(utc))
}

/**
 * "la 22:00" when it is the same festival day as `nowUtc`, otherwise "duminică, la 22:00".
 * `nowUtc` is the server's clock (the snapshot's `serverUtc`), not the device's.
 */
export function festivalAt(utc: string, timeZoneId: string, nowUtc: string): string {
  const hour = festivalHour(utc, timeZoneId)
  if (festivalDay(utc, timeZoneId) === festivalDay(nowUtc, timeZoneId)) return `la ${hour}`
  return `${inFestivalZone(timeZoneId, 'ro-RO', { weekday: 'long' }).format(new Date(utc))}, la ${hour}`
}

/**
 * Between which hours an announcement is shown, as people say it: "de la 21:30 până la 23:00",
 * "până la 23:00", or null when it has no hours. `nowUtc` is the server's clock.
 */
export function announcementHours(
  announcement: Pick<Announcement, 'visibleFromUtc' | 'visibleUntilUtc'>,
  timeZoneId: string,
  nowUtc: string,
): string | null {
  const from = announcement.visibleFromUtc ? `de ${festivalAt(announcement.visibleFromUtc, timeZoneId, nowUtc)}` : null
  const until = announcement.visibleUntilUtc ? `până ${festivalAt(announcement.visibleUntilUtc, timeZoneId, nowUtc)}` : null
  return from && until ? `${from} ${until}` : (from ?? until)
}

/** Announcements as the maps draw them. Participants only ever receive the ones shown right now. */
export function toMapAnnouncements(announcements: Announcement[], timeZoneId: string, nowUtc: string): MapAnnouncement[] {
  const now = Date.parse(nowUtc)
  return announcements.map((announcement) => ({
    id: announcement.id,
    text: announcement.text,
    position: announcement.position,
    hours: announcementHours(announcement, timeZoneId, nowUtc),
    hidden:
      announcement.visibleUntilUtc && Date.parse(announcement.visibleUntilUtc) <= now
        ? 'ended'
        : announcement.visibleFromUtc && Date.parse(announcement.visibleFromUtc) > now
          ? 'later'
          : undefined,
  }))
}

/** The calendar days the festival runs on, in its own time zone: "2026-12-12", "2026-12-13"… */
export function festivalDays(festival: Festival): string[] {
  const days: string[] = []
  const end = new Date(festival.endsUtc).getTime()
  // Stepping by less than a day, so no day is jumped over where the clocks change.
  for (let at = new Date(festival.startsUtc).getTime(); ; at += 6 * 3_600_000) {
    const day = festivalDay(new Date(Math.min(at, end)), festival.timeZoneId)
    if (days[days.length - 1] !== day) days.push(day)
    if (at >= end || days.length > 60) break
  }
  return days
}

/**
 * The UTC moment (ISO 8601) of a day ("2026-12-12") and an hour ("22:00") read on the festival's
 * own clocks. The browser may be in another time zone, so its clock is not used. Null when the
 * day or the hour is not complete.
 */
export function festivalTimeToUtc(day: string, hour: string, timeZoneId: string): string | null {
  const [year, month, date] = day.split('-').map(Number)
  const [hours, minutes] = hour.split(':').map(Number)
  if (![year, month, date, hours, minutes].every(Number.isFinite)) return null

  const wanted = Date.UTC(year, month - 1, date, hours, minutes)
  const clock = inFestivalZone(timeZoneId, 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  // What the festival's clocks show at a UTC moment, read as if it were UTC: the gap is the zone's offset.
  const shown = (utc: number) => {
    const parts: Record<string, number> = {}
    for (const part of clock.formatToParts(new Date(utc))) parts[part.type] = Number(part.value)
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute)
  }
  let utc = wanted
  // Twice: the second pass settles the hours around a clock change.
  for (let pass = 0; pass < 2; pass++) utc -= shown(utc) - wanted
  return new Date(utc).toISOString()
}

/** "3 din 10 deschideri", "1 din 1 deschidere". */
export function formatOpenings(opened: number, limit: number): string {
  const last = limit % 100
  const noun = limit === 1 ? 'deschidere' : last >= 1 && last <= 19 ? 'deschideri' : 'de deschideri'
  return `${opened.toLocaleString('ro-RO')} din ${limit.toLocaleString('ro-RO')} ${noun}`
}

/** What the organizer's map writes under a chest with rules: "22:00 · 3/10" (its hour, how many opened it of how many may). */
export function organizerNote(spawn: AdminSpawn, timeZoneId: string): string | null {
  const parts: string[] = []
  if (spawn.availableFromUtc) parts.push(festivalHour(spawn.availableFromUtc, timeZoneId))
  if (spawn.maxClaims != null) parts.push(`${spawn.claimCount}/${spawn.maxClaims}`)
  return parts.length > 0 ? parts.join(' · ') : null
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

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)
}

/**
 * The marker of a placed resource, as an HTML string so every map library draws the same thing.
 * A glowing disc with a soft pulse is published, a dashed ring is a draft, grey is disabled.
 * `note` is a short line written under it (a chest's hour, how many opened it). Everything else
 * is built from constants. The pulse is the `bf-marker-pulse` class in index.css.
 */
export function markerHtml(kind: ResourceKind, status: SpawnStatus, selected: boolean, note?: string | null): string {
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
  const chip = note
    ? `<span style="position:absolute;left:50%;top:${MARKER_SIZE + 4}px;transform:translateX(-50%);white-space:nowrap;` +
      `padding:0 7px;border-radius:999px;background:rgb(21 23 29 / 92%);border:1px solid ${color}99;color:#edeff3;` +
      `font:700 11px/17px Inter,system-ui,sans-serif;box-shadow:0 2px 6px rgb(0 0 0 / 50%)">${escapeHtml(note)}</span>`
    : ''

  return `<span style="position:relative;display:inline-flex;width:${MARKER_SIZE}px;height:${MARKER_SIZE}px">${pulse}${disc}${chip}</span>`
}

const megaphoneIcon =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#14150f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex:none">' +
  '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16.5 9a4 4 0 0 1 0 6"/><path d="M19.5 6.5a8 8 0 0 1 0 11"/></svg>'

/**
 * An announcement on the organizer's maps, as an HTML string so both map libraries draw the same
 * thing: a speech bubble whose tail ends at the announcement's point. The text is typed by a
 * person, so it is escaped. `art` is true when the megaphone picture exists (see markerArt.ts).
 */
export function announcementHtml(announcement: MapAnnouncement, selected: boolean, art: boolean): string {
  const edge = selected ? mapColors.selection : '#14150f'
  const faded = announcement.hidden ? 'opacity:0.66;' : ''
  const note = announcement.hidden === 'later' ? 'mai târziu' : announcement.hidden === 'ended' ? 'încheiat' : announcement.draft ? 'nesalvat' : null
  const icon = art
    ? // Sized in the style: a map library's own stylesheet resets the width of pictures inside markers.
      '<img src="/models/markers/announcement.png" alt="" style="flex:none;width:28px;height:28px;margin:-6px -2px -6px -4px">'
    : megaphoneIcon
  return (
    `<span style="position:absolute;left:0;bottom:9px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;` +
    `box-sizing:border-box;max-width:220px;padding:5px 10px 5px 7px;border-radius:13px;background:#f6f7f9;color:#14150f;` +
    `border:2px ${announcement.draft ? 'dashed' : 'solid'} ${edge};${faded}cursor:pointer;` +
    `font:700 12px/15px Inter,system-ui,sans-serif;white-space:nowrap;` +
    `box-shadow:${selected ? `0 0 0 3px ${mapColors.surface},` : ''}0 4px 12px rgb(0 0 0 / 55%)">` +
    icon +
    `<span style="overflow:hidden;text-overflow:ellipsis">${escapeHtml(announcement.text)}</span>` +
    (note
      ? `<span style="flex:none;padding:0 6px;border-radius:999px;background:#14150f;color:#f6f7f9;font-size:10px;line-height:15px">${note}</span>`
      : '') +
    `</span>` +
    `<span style="position:absolute;left:0;bottom:3px;width:10px;height:10px;margin-left:-5px;transform:rotate(45deg);${faded}` +
    `background:#f6f7f9;border-right:2px solid ${edge};border-bottom:2px solid ${edge};border-radius:0 0 3px 0"></span>` +
    `<span style="position:absolute;left:0;bottom:0;width:6px;height:6px;margin:0 0 -3px -3px;border-radius:50%;background:${edge};` +
    `box-shadow:0 0 0 1.5px #f6f7f9"></span>`
  )
}
