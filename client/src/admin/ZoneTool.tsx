import { Move, PenLine, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import type { components } from '@/api/schema'
import type { Zone } from '@/shared/zones'

export type ZoneKind = components['schemas']['ZoneKind']

const zoneKinds: ZoneKind[] = ['Authorized', 'Stage', 'Forbidden']

export const zoneKindLabel: Record<ZoneKind, string> = { Authorized: 'Autorizată', Stage: 'Scenă', Forbidden: 'Interzisă' }

/** What each kind means for the organizer, in one line. */
const zoneKindLine: Record<ZoneKind, string> = {
  Authorized: 'Aici poți pune cufere, obiecte și personaje.',
  Stage: 'O zonă de scenă. Poți pune resurse, iar misiunile pot aduce publicul aici.',
  Forbidden: 'Aici nu se pune nimic, nici de mână, nici printr-o misiune. De exemplu: backstage.',
}

/** The square of colour a zone is drawn with on the map. */
export function ZoneSwatch({ kind, active = true }: { kind: ZoneKind; active?: boolean }) {
  const tone = kind === 'Forbidden' ? 'border-[#c92a2a] bg-[#f87171]/50' : 'border-[#0a7f5e] bg-[#2fd6a3]/50'
  return <span aria-hidden className={`block size-4 shrink-0 rounded border-2 ${tone} ${active ? '' : 'opacity-40'}`} />
}

function KindPicker({ value, busy, onChange }: { value: ZoneKind; busy: boolean; onChange: (kind: ZoneKind) => void }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm text-muted-foreground">Ce fel de zonă e</legend>
      {zoneKinds.map((kind) => (
        <button
          aria-pressed={kind === value}
          className={
            kind === value
              ? 'flex items-start gap-3 rounded-xl border border-primary bg-primary/10 p-3 text-left'
              : 'flex items-start gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-input disabled:opacity-60'
          }
          disabled={busy}
          key={kind}
          onClick={() => kind !== value && onChange(kind)}
          type="button"
        >
          <span className="mt-0.5">
            <ZoneSwatch kind={kind} />
          </span>
          <span className="min-w-0">
            <span className="block font-bold">{zoneKindLabel[kind]}</span>
            <span className="block text-[13px] leading-snug text-muted-foreground">{zoneKindLine[kind]}</span>
          </span>
        </button>
      ))}
    </fieldset>
  )
}

type DrawBarProps = {
  /** The name of the zone being redrawn, or null for a new one. */
  zoneName: string | null
  /** True once an outline was closed and waits to be saved. */
  drawn: boolean
  /** How many corners were clicked so far. */
  corners: number
  /** Closes the outline (three corners at least). */
  onClose: () => void
  /** Takes back the last corner. */
  onUndo: () => void
  /** A phone's main button once the outline is drawn: the name and the kind of a new zone, or saving a redrawn one. */
  onDetails: () => void
  busy: boolean
  onAgain: () => void
  onCancel: () => void
}

/** What sits over the map while a zone is drawn: what to do next, and the buttons for it. */
export function DrawBar({ zoneName, drawn, corners, busy, onClose, onUndo, onDetails, onAgain, onCancel }: DrawBarProps) {
  const which = zoneName ? `nou pentru ${zoneName}` : 'zonei'
  return (
    <div className="bf-we-placing absolute inset-x-3 bottom-3 z-[1000] flex flex-col gap-2.5 rounded-2xl border border-border bg-popover/95 p-3 shadow-2xl lg:inset-x-auto lg:bottom-8 lg:left-1/2 lg:w-max lg:max-w-[min(92%,52rem)] lg:-translate-x-1/2 lg:flex-row lg:items-center lg:gap-3 lg:rounded-xl lg:px-4 lg:py-2">
      <p className="flex items-start gap-2 text-sm font-semibold lg:items-center" role="status">
        <PenLine aria-hidden className="mt-0.5 size-4 shrink-0 text-primary lg:mt-0" />
        <span>
          {drawn ? (
            <>
              {zoneName ? `Contur nou pentru ${zoneName}` : 'Zonă nouă'}: așa va arăta.
              <span className="font-normal text-muted-foreground"> Trage de colțuri ca s-o potrivești.</span>
            </>
          ) : corners === 0 ? (
            <>
              Dă click pe hartă în primul colț al {which}.
              <span className="font-normal text-muted-foreground"> Între clicuri poți muta și apropia harta.</span>
            </>
          ) : corners < 3 ? (
            <>
              {corners === 1 ? 'Primul colț e pus.' : '2 colțuri.'} Dă click în următorul colț.
              <span className="font-normal text-muted-foreground"> Fiecare click prelungește conturul.</span>
            </>
          ) : (
            <>
              {corners} colțuri. Mai pune unul sau închide zona.
              <span className="font-normal text-muted-foreground"> Click pe primul colț, dublu-click sau Enter o închide.</span>
            </>
          )}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
        {drawn ? (
          <>
            <button
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-50 lg:hidden"
              disabled={busy}
              onClick={onDetails}
              type="button"
            >
              {!zoneName && <SlidersHorizontal aria-hidden className="size-4 shrink-0" />}
              <span className="truncate">{zoneName ? (busy ? 'Se salvează…' : 'Salvează') : 'Nume și fel'}</span>
            </button>
            <button className="h-11 shrink-0 rounded-xl border border-input px-3 text-sm font-bold hover:bg-secondary lg:h-9" onClick={onAgain} type="button">
              <span className="lg:hidden">Din nou</span>
              <span className="hidden lg:inline">Desenează din nou</span>
            </button>
          </>
        ) : (
          <>
            <button
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-40 lg:h-9 lg:flex-none"
              disabled={corners < 3}
              onClick={onClose}
              type="button"
            >
              Închide zona
            </button>
            <button
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-input px-3 text-sm font-bold hover:bg-secondary disabled:opacity-40 lg:h-9"
              disabled={corners === 0}
              onClick={onUndo}
              type="button"
            >
              <Undo2 aria-hidden className="size-4" />
              Șterge ultimul colț
            </button>
          </>
        )}
        <button
          aria-label="Renunță la zonă"
          className="flex h-11 shrink-0 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground lg:h-9"
          onClick={onCancel}
          type="button"
        >
          <X aria-hidden className="size-4" />
          Renunță
        </button>
      </div>
    </div>
  )
}

type ZoneFormProps = {
  /** The zone being redrawn, or null for a new one. */
  zone: Zone | null
  name: string
  kind: ZoneKind
  areaSquareMeters: number
  maxNameLength: number
  busy: boolean
  /** The server's refusal, as it came. */
  error: string | null
  onChange: (next: { name: string; kind: ZoneKind }) => void
  onSave: () => void
  onAgain: () => void
  onCancel: () => void
}

/** After the outline is drawn: a new zone gets its name and kind; a redrawn one only asks to be saved. */
export function ZoneForm({ zone, name, kind, areaSquareMeters, maxNameLength, busy, error, onChange, onSave, onAgain, onCancel }: ZoneFormProps) {
  const length = name.trim().length
  const ready = zone !== null || (length > 0 && length <= maxNameLength)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (ready && !busy) onSave()
      }}
    >
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#e9edf3]">
          <ZoneSwatch kind={kind} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-lg font-extrabold">{zone ? `Contur nou: ${zone.name}` : 'Zonă nouă'}</span>
          <span className="block text-sm text-muted-foreground">
            Cam {Math.round(areaSquareMeters).toLocaleString('ro-RO')} m² · conturul e cel cu verde-lime pe hartă
          </span>
        </span>
      </div>

      {!zone && (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between text-sm text-muted-foreground">
              Numele zonei
              <span className="font-mono text-[12px] tabular-nums">
                {length}/{maxNameLength}
              </span>
            </span>
            <input
              className="h-11 w-full rounded-xl border border-input bg-background px-3 text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary"
              enterKeyHint="done"
              maxLength={maxNameLength}
              onChange={(event) => onChange({ name: event.target.value, kind })}
              placeholder="Food court"
              value={name}
            />
          </label>
          <KindPicker busy={busy} onChange={(next) => onChange({ name, kind: next })} value={kind} />
        </>
      )}
      {zone && (
        <p className="text-sm text-muted-foreground">
          Numele și felul zonei rămân. Ce e deja pus în zonă trebuie să rămână în interiorul noului contur.
        </p>
      )}

      {error && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error}
        </p>
      )}

      <p className="text-sm text-muted-foreground">Zona se vede și se aplică imediat, fără „Publică”.</p>
      <button className="h-12 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50" disabled={!ready || busy} type="submit">
        {busy ? 'Se salvează…' : zone ? 'Salvează conturul' : 'Salvează zona'}
      </button>
      <button className="h-11 rounded-xl border border-input text-sm font-bold hover:bg-secondary" onClick={onAgain} type="button">
        Desenează din nou
      </button>
      <button className="h-11 rounded-xl text-sm font-semibold text-muted-foreground hover:bg-secondary" onClick={onCancel} type="button">
        Renunță
      </button>
    </form>
  )
}

type ZoneDetailsProps = {
  zone: Zone
  /** Resources placed in it that are a draft or published. */
  resources: number
  maxNameLength: number
  /** False on the simple map: an outline can only be drawn on the festival's own map. */
  canDraw: boolean
  busy: boolean
  /** The server's refusal, as it came. */
  error: string | null
  onRename: (name: string) => void
  onKind: (kind: ZoneKind) => void
  onActive: (isActive: boolean) => void
  onRedraw: () => void
  /** Opens the zone's outline with its corners as handles. */
  onAdjust: () => void
  onRemove: () => void
}

/** A zone of the festival: its name, what it is for, whether it is on, and the ways to redraw or remove it. */
export function ZoneDetails({
  zone,
  resources,
  maxNameLength,
  canDraw,
  busy,
  error,
  onRename,
  onKind,
  onActive,
  onRedraw,
  onAdjust,
  onRemove,
}: ZoneDetailsProps) {
  const [name, setName] = useState(zone.name)
  const [confirming, setConfirming] = useState(false)
  const renamed = name.trim() !== zone.name && name.trim().length > 0
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#e9edf3]">
          <ZoneSwatch active={zone.isActive} kind={zone.kind} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold">{zone.name}</span>
          <span className="block text-sm text-muted-foreground">
            Zonă · {zoneKindLabel[zone.kind].toLowerCase()} · {resources === 0 ? 'nimic pus în ea' : resources === 1 ? 'o resursă' : `${resources} resurse`}
          </span>
        </span>
      </div>

      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (renamed && !busy) onRename(name.trim())
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm text-muted-foreground">Nume</span>
          <input
            className="h-11 w-full rounded-xl border border-input bg-background px-3 text-[15px] font-semibold outline-none focus:border-primary"
            enterKeyHint="done"
            maxLength={maxNameLength}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </label>
        <button
          className="h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground"
          disabled={!renamed || busy}
          type="submit"
        >
          Salvează
        </button>
      </form>

      <KindPicker busy={busy} onChange={onKind} value={zone.kind} />

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-background p-3">
        <span className="min-w-0">
          <span className="block font-bold">{zone.isActive ? 'Zona e pornită' : 'Zona e oprită'}</span>
          <span className="block text-[13px] leading-snug text-muted-foreground">
            {zone.isActive ? 'Participanții o văd pe hartă.' : 'Participanții nu o văd și nu se poate pune nimic în ea.'}
          </span>
        </span>
        <input
          checked={zone.isActive}
          className="peer sr-only"
          disabled={busy}
          onChange={(event) => onActive(event.target.checked)}
          role="switch"
          type="checkbox"
        />
        <span
          aria-hidden
          className="relative h-7 w-12 shrink-0 rounded-full bg-secondary transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-foreground after:transition-transform peer-checked:after:translate-x-5 peer-checked:after:bg-primary-foreground"
        />
      </label>

      {error && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          className="flex h-11 items-center justify-center gap-2 rounded-xl border border-input text-sm font-bold hover:bg-secondary disabled:opacity-50"
          disabled={busy || !canDraw}
          onClick={onAdjust}
          type="button"
        >
          <Move aria-hidden className="size-4" />
          Mută colțurile
        </button>
        <button
          className="flex h-11 items-center justify-center gap-2 rounded-xl border border-input text-sm font-bold hover:bg-secondary disabled:opacity-50"
          disabled={busy || !canDraw}
          onClick={onRedraw}
          type="button"
        >
          <PenLine aria-hidden className="size-4" />
          Redesenează
        </button>
      </div>
      {!canDraw && <p className="text-[13px] text-muted-foreground">Conturul se desenează doar pe harta înclinată, care nu a putut porni pe acest dispozitiv.</p>}

      {zone.prepared ? (
        <p className="mt-auto rounded-xl bg-background p-3 text-[13px] leading-snug text-muted-foreground">
          Zonă a festivalului pregătit, deci nu se poate șterge. O poți redenumi sau redesena; ce ar strica scenariile demo S1–S3 refuză serverul.
        </p>
      ) : confirming ? (
        <div className="mt-auto flex flex-col gap-2 rounded-xl border border-destructive/50 p-3">
          <p className="text-sm font-semibold">Ștergi zona „{zone.name}”? Nu se poate anula.</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              className="h-11 rounded-xl bg-destructive text-sm font-bold text-white disabled:opacity-50"
              disabled={busy}
              onClick={() => {
                setConfirming(false)
                onRemove()
              }}
              type="button"
            >
              Șterge zona
            </button>
            <button className="h-11 rounded-xl border border-input text-sm font-bold hover:bg-secondary" onClick={() => setConfirming(false)} type="button">
              Păstrează
            </button>
          </div>
        </div>
      ) : (
        <button
          className="mt-auto flex h-11 items-center justify-center gap-2 rounded-xl border border-destructive/50 text-sm font-bold text-destructive hover:bg-destructive/10 disabled:opacity-40"
          disabled={busy}
          onClick={() => setConfirming(true)}
          type="button"
        >
          <Trash2 aria-hidden className="size-4" />
          Șterge zona
        </button>
      )}
    </>
  )
}

type ZoneListProps = {
  zones: Zone[]
  selectedId: string | null
  onSelect: (zoneId: string) => void
}

/** Every zone of the festival, also the ones switched off. A tap opens the zone. */
export function ZoneList({ zones, selectedId, onSelect }: ZoneListProps) {
  return (
    <>
      <div className="flex items-center justify-between border-t border-border pt-4">
        <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Zone</h2>
        <span className="font-mono text-sm text-muted-foreground tabular-nums">{zones.length}</span>
      </div>
      <ul className="flex flex-col gap-1">
        {zones.map((zone) => (
          <li key={zone.id}>
            <button
              className={
                zone.id === selectedId
                  ? 'flex w-full items-center gap-2.5 rounded-lg bg-secondary px-2 py-1.5 text-left'
                  : 'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60'
              }
              onClick={() => onSelect(zone.id)}
              type="button"
            >
              <ZoneSwatch active={zone.isActive} kind={zone.kind} />
              <span className={zone.isActive ? 'min-w-0 flex-1 truncate font-semibold' : 'min-w-0 flex-1 truncate font-semibold text-muted-foreground'}>
                {zone.name}
              </span>
              <span className="shrink-0 text-[12px] text-muted-foreground">{zone.isActive ? zoneKindLabel[zone.kind] : 'oprită'}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
