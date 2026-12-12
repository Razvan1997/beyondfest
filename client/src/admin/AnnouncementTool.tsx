import { Megaphone } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { FestivalTimePicker, nextFullHour } from '@/admin/FestivalTimePicker'
import { useMarkerArt, markerArtUrl } from '@/shared/markerArt'
import { announcementHours, festivalAt, festivalHour, type Announcement, type Festival, type LatLng } from '@/shared/world'

/** An announcement being written: where it stands (once picked on the map), what it says and between which hours it shows. */
export type AnnouncementDraft = {
  position: LatLng | null
  text: string
  visibleFromUtc: string | null
  visibleUntilUtc: string | null
}

export const emptyAnnouncement: AnnouncementDraft = { position: null, text: '', visibleFromUtc: null, visibleUntilUtc: null }

/** What stops the draft from being sent, as a sentence; null when it can go. The server checks the same things again. */
export function announcementProblem(draft: AnnouncementDraft, maxLength: number, nowUtc: string): string | null {
  const text = draft.text.trim()
  if (text.length === 0) return 'Scrie textul anunțului.'
  if (text.length > maxLength) return `Cel mult ${maxLength} de caractere.`
  if (draft.visibleFromUtc && draft.visibleUntilUtc && Date.parse(draft.visibleUntilUtc) <= Date.parse(draft.visibleFromUtc)) {
    return 'Ora până la care se vede trebuie să fie după ora de la care se vede.'
  }
  if (draft.visibleUntilUtc && Date.parse(draft.visibleUntilUtc) <= Date.parse(nowUtc)) return 'Ora până la care se vede a trecut deja.'
  return null
}

/** The megaphone, as the round badge the lists and panels use: the drawn picture when it exists, an icon otherwise. */
export function AnnouncementArt({ small = false }: { small?: boolean }) {
  const art = useMarkerArt('announcement')
  const size = small ? 'size-6' : 'size-10'
  return (
    <span aria-hidden className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-[#f6f7f9] text-[#14150f]`}>
      {art ? (
        <img alt="" className={small ? 'size-6' : 'size-9'} draggable={false} src={markerArtUrl('announcement')} />
      ) : (
        <Megaphone className={small ? 'size-3.5' : 'size-5'} />
      )}
    </span>
  )
}

const segment = (active: boolean) =>
  active
    ? 'h-9 min-w-0 rounded-lg bg-primary px-1 text-[13px] font-bold text-primary-foreground'
    : 'h-9 min-w-0 rounded-lg border border-input px-1 text-[13px] font-semibold hover:bg-secondary'

type AnnouncementFormProps = {
  draft: AnnouncementDraft
  festival: Festival
  /** The server's clock when the world was read. */
  nowUtc: string
  maxLength: number
  busy: boolean
  /** The server's refusal, as it came. */
  error: string | null
  onChange: (next: AnnouncementDraft) => void
  onSubmit: () => void
  onCancel: () => void
}

/** The small form of an announcement: the text and, when wanted, the hours it is shown between. */
export function AnnouncementForm({ draft, festival, nowUtc, maxLength, busy, error, onChange, onSubmit, onCancel }: AnnouncementFormProps) {
  const problem = announcementProblem(draft, maxLength, nowUtc)
  const length = draft.text.trim().length
  const field = useRef<HTMLTextAreaElement>(null)
  // The cursor goes into the text, without the page scrolling to it: on a phone the form is still sliding in.
  useEffect(() => field.current?.focus({ preventScroll: true }), [])
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!problem && !busy) onSubmit()
      }}
    >
      <div className="flex items-center gap-3">
        <AnnouncementArt />
        <span>
          <span className="block text-lg font-extrabold">Anunț nou</span>
          <span className="block text-sm text-muted-foreground">Îl văd toți participanții, pe hartă.</span>
        </span>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="flex items-baseline justify-between text-sm text-muted-foreground">
          Ce scrie
          <span className={length > maxLength ? 'font-mono text-[12px] font-bold text-destructive tabular-nums' : 'font-mono text-[12px] tabular-nums'}>
            {length}/{maxLength}
          </span>
        </span>
        <textarea
          className="min-h-[5.5rem] w-full resize-none rounded-xl border border-input bg-background p-3 text-[15px] leading-snug font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary"
          enterKeyHint="done"
          maxLength={maxLength + 40}
          onChange={(event) => onChange({ ...draft, text: event.target.value })}
          placeholder="Fii aici la 22:00: cântă Trupa Demo"
          ref={field}
          rows={3}
          value={draft.text}
        />
      </label>

      <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl bg-background p-3">
        <legend className="float-left mb-1 w-full text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Când se vede</legend>
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              aria-pressed={draft.visibleFromUtc === null}
              className={segment(draft.visibleFromUtc === null)}
              onClick={() => onChange({ ...draft, visibleFromUtc: null })}
              type="button"
            >
              De acum
            </button>
            <button
              aria-pressed={draft.visibleFromUtc !== null}
              className={segment(draft.visibleFromUtc !== null)}
              onClick={() => draft.visibleFromUtc === null && onChange({ ...draft, visibleFromUtc: nextFullHour(nowUtc) })}
              type="button"
            >
              De la o oră
            </button>
          </div>
          {draft.visibleFromUtc !== null && (
            <FestivalTimePicker
              festival={festival}
              label="Se vede de la"
              onChange={(utc) => onChange({ ...draft, visibleFromUtc: utc })}
              value={draft.visibleFromUtc}
            />
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              aria-pressed={draft.visibleUntilUtc === null}
              className={segment(draft.visibleUntilUtc === null)}
              onClick={() => onChange({ ...draft, visibleUntilUtc: null })}
              type="button"
            >
              Până îl scot
            </button>
            <button
              aria-pressed={draft.visibleUntilUtc !== null}
              className={segment(draft.visibleUntilUtc !== null)}
              onClick={() =>
                draft.visibleUntilUtc === null &&
                onChange({ ...draft, visibleUntilUtc: nextFullHour(draft.visibleFromUtc ?? nowUtc, draft.visibleFromUtc ? 0 : 1) })
              }
              type="button"
            >
              Până la o oră
            </button>
          </div>
          {draft.visibleUntilUtc !== null && (
            <FestivalTimePicker
              festival={festival}
              label="Se vede până la"
              onChange={(utc) => onChange({ ...draft, visibleUntilUtc: utc })}
              value={draft.visibleUntilUtc}
            />
          )}
        </div>
        <p className="text-[12px] leading-snug text-muted-foreground">
          Ora festivalului. {draft.visibleFromUtc || draft.visibleUntilUtc ? 'În afara acestor ore participanții nu-l văd; tu îl vezi mereu aici.' : 'Rămâne pe hartă până îl scoți.'}
        </p>
      </fieldset>

      {(error || (problem && length > 0)) && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error ?? problem}
        </p>
      )}

      <p className="text-sm text-muted-foreground">
        Apare imediat, fără „Publică”. Locul îl schimbi atingând din nou harta.
      </p>
      <button
        className="h-12 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
        disabled={Boolean(problem) || busy}
        type="submit"
      >
        {busy ? 'Se pune…' : 'Pune anunțul pe hartă'}
      </button>
      <button className="h-11 rounded-xl border border-input text-sm font-bold hover:bg-secondary" onClick={onCancel} type="button">
        Renunță
      </button>
    </form>
  )
}

type AnnouncementDetailsProps = {
  announcement: Announcement
  festival: Festival
  nowUtc: string
  zoneName: string | null
  busy: boolean
  onRemove: () => void
}

/** An announcement that is on the map: its whole text, when it shows, and the way to take it off. */
export function AnnouncementDetails({ announcement, festival, nowUtc, zoneName, busy, onRemove }: AnnouncementDetailsProps) {
  const zone = festival.timeZoneId
  const now = Date.parse(nowUtc)
  const ended = announcement.visibleUntilUtc != null && Date.parse(announcement.visibleUntilUtc) <= now
  const later = !ended && announcement.visibleFromUtc != null && Date.parse(announcement.visibleFromUtc) > now
  return (
    <>
      <div className="flex items-center gap-3">
        <AnnouncementArt />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-extrabold">Anunț</span>
          <span className="block truncate text-sm text-muted-foreground">{zoneName ?? 'Între zone'}</span>
        </span>
        <span
          className={
            ended
              ? 'shrink-0 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground'
              : later
                ? 'shrink-0 rounded-full border border-warn/60 px-2.5 py-0.5 text-[12px] font-semibold text-warn'
                : 'shrink-0 rounded-full border border-ok/50 bg-ok/10 px-2.5 py-0.5 text-[12px] font-semibold text-ok'
          }
        >
          {ended ? 'Încheiat' : later ? 'Mai târziu' : 'Se vede acum'}
        </span>
      </div>
      <p className="rounded-xl bg-[#f6f7f9] p-3 text-[15px] leading-snug font-semibold break-words text-[#14150f]">{announcement.text}</p>
      <dl className="grid grid-cols-2 gap-y-2 rounded-xl bg-background p-3 text-sm">
        <dt className="text-muted-foreground">Se vede</dt>
        <dd>{announcementHours(announcement, zone, nowUtc) ?? 'până îl scoți'}</dd>
        <dt className="text-muted-foreground">Participanții</dt>
        <dd>
          {ended
            ? 'nu-l mai văd'
            : later
              ? `îl văd ${festivalAt(announcement.visibleFromUtc!, zone, nowUtc)}`
              : 'îl văd pe hartă, acum'}
        </dd>
        <dt className="text-muted-foreground">Pus la</dt>
        <dd className="font-mono tabular-nums">{festivalHour(announcement.createdUtc, zone)}</dd>
      </dl>
      <button
        className="mt-auto h-11 rounded-xl border border-destructive/50 text-sm font-bold text-destructive hover:bg-destructive/10 disabled:opacity-40"
        disabled={busy}
        onClick={onRemove}
        type="button"
      >
        Scoate anunțul de pe hartă
      </button>
    </>
  )
}

type AnnouncementListProps = {
  announcements: Announcement[]
  selectedId: string | null
  nowUtc: string
  onSelect: (announcementId: string) => void
}

/** Every announcement of the festival, also the ones not shown yet or no longer shown. */
export function AnnouncementList({ announcements, selectedId, nowUtc, onSelect }: AnnouncementListProps) {
  const now = Date.parse(nowUtc)
  return (
    <>
      <div className="flex items-center justify-between border-t border-border pt-4">
        <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Anunțuri</h2>
        <span className="font-mono text-sm text-muted-foreground tabular-nums">{announcements.length}</span>
      </div>
      {announcements.length === 0 && <p className="text-sm text-muted-foreground">Niciun anunț pe hartă.</p>}
      <ul className="flex flex-col gap-1">
        {announcements.map((announcement) => {
          const ended = announcement.visibleUntilUtc != null && Date.parse(announcement.visibleUntilUtc) <= now
          const later = !ended && announcement.visibleFromUtc != null && Date.parse(announcement.visibleFromUtc) > now
          return (
            <li key={announcement.id}>
              <button
                className={
                  announcement.id === selectedId
                    ? 'flex w-full items-center gap-2 rounded-lg bg-secondary px-2 py-1.5 text-left'
                    : 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60'
                }
                onClick={() => onSelect(announcement.id)}
                type="button"
              >
                <AnnouncementArt small />
                <span className={ended ? 'min-w-0 flex-1 truncate font-semibold text-muted-foreground' : 'min-w-0 flex-1 truncate font-semibold'}>
                  {announcement.text}
                </span>
                {(ended || later) && (
                  <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {ended ? 'încheiat' : 'mai târziu'}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
