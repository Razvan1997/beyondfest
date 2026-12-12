import {
  festivalDay,
  festivalDayName,
  festivalDays,
  festivalHour,
  festivalTimeToUtc,
  type AdminWorld,
  type Festival,
} from '@/shared/world'

/** When a chest appears and how many participants may open it. Null means "at once" and "everybody". */
export type ChestRules = { availableFromUtc: string | null; maxClaims: number | null }

const LIMIT_PRESETS = [1, 3, 10, 50]
const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0'))
const picker = 'h-10 w-full min-w-0 rounded-lg border border-input bg-card px-1.5 text-[13px]'

const segment = (active: boolean) =>
  active
    ? 'h-9 min-w-0 rounded-lg bg-primary px-1 text-[13px] font-bold text-primary-foreground'
    : 'h-9 min-w-0 rounded-lg border border-input px-1 text-[13px] font-semibold hover:bg-secondary'

/** The next full hour after the server's "now", kept inside the festival's dates. */
function nextFullHour(festival: Festival, nowUtc: string): string {
  const hour = 3_600_000
  const next = Math.ceil((Date.parse(nowUtc) + 60_000) / hour) * hour
  return new Date(Math.min(Math.max(next, Date.parse(festival.startsUtc)), Date.parse(festival.endsUtc))).toISOString()
}

type ChestRulesEditorProps = {
  rules: ChestRules
  festival: Festival
  /** The server's clock when the world was read: the hour proposed first comes after it. */
  nowUtc: string
  limits: AdminWorld['claimLimits']
  onChange: (next: ChestRules) => void
}

/**
 * The hour a chest appears at and how many participants may open it. The hour is typed on the
 * festival's clocks and kept as a UTC moment; the server checks both again when the chest is placed.
 */
export function ChestRulesEditor({ rules, festival, nowUtc, limits, onChange }: ChestRulesEditorProps) {
  const zone = festival.timeZoneId
  const days = festivalDays(festival)
  const moment = rules.availableFromUtc
  const day = moment ? festivalDay(moment, zone) : days[0]
  // Hours and minutes are picked from lists, always on a 24-hour clock, whatever the browser's own habit is.
  const [hours, minutes] = moment ? festivalHour(moment, zone).split(':') : ['00', '00']
  const outside = moment !== null && (Date.parse(moment) < Date.parse(festival.startsUtc) || Date.parse(moment) > Date.parse(festival.endsUtc))

  const setMoment = (nextDay: string, nextHour: string) => {
    const utc = festivalTimeToUtc(nextDay, nextHour, zone)
    if (utc) onChange({ ...rules, availableFromUtc: utc })
  }
  const clampLimit = (value: number) => Math.min(limits.highest, Math.max(limits.lowest, Math.round(value)))

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm text-muted-foreground">Apare pe hartă</span>
        <div className="grid grid-cols-2 gap-1.5">
          <button aria-pressed={moment === null} className={segment(moment === null)} onClick={() => onChange({ ...rules, availableFromUtc: null })} type="button">
            De la publicare
          </button>
          <button
            aria-pressed={moment !== null}
            className={segment(moment !== null)}
            onClick={() => moment === null && onChange({ ...rules, availableFromUtc: nextFullHour(festival, nowUtc) })}
            type="button"
          >
            La o oră anume
          </button>
        </div>
        {moment !== null && (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)_3.4rem_auto_3.4rem] items-center gap-1.5 max-lg:grid-cols-[minmax(0,1fr)_4.75rem_auto_4.75rem]">
              <select aria-label="Ziua" className={picker} onChange={(event) => setMoment(event.target.value, `${hours}:${minutes}`)} value={day}>
                {days.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {festivalDayName(festivalTimeToUtc(candidate, '12:00', zone) ?? festival.startsUtc, zone, 'short')}
                  </option>
                ))}
              </select>
              <select
                aria-label="Ora"
                className={`${picker} font-mono tabular-nums`}
                onChange={(event) => setMoment(day, `${event.target.value}:${minutes}`)}
                value={hours}
              >
                {HOURS.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {candidate}
                  </option>
                ))}
              </select>
              <span aria-hidden className="font-mono text-sm font-bold text-muted-foreground">
                :
              </span>
              <select
                aria-label="Minutul"
                className={`${picker} font-mono tabular-nums`}
                onChange={(event) => setMoment(day, `${hours}:${event.target.value}`)}
                value={minutes}
              >
                {(MINUTES.includes(minutes) ? MINUTES : [...MINUTES, minutes].sort()).map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {candidate}
                  </option>
                ))}
              </select>
            </div>
            <p className={outside ? 'text-[12px] leading-snug font-semibold text-destructive' : 'text-[12px] leading-snug text-muted-foreground'}>
              {outside
                ? `În afara festivalului (${festivalDayName(festival.startsUtc, zone)}, ${festivalHour(festival.startsUtc, zone)} – ${festivalDayName(festival.endsUtc, zone)}, ${festivalHour(festival.endsUtc, zone)}). Serverul o refuză.`
                : 'Ora festivalului. Până atunci participanții îl văd pe hartă gri, cu ora la care apare.'}
            </p>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm text-muted-foreground">Câți participanți îl pot deschide</span>
        <div className="grid grid-cols-[1.7fr_1fr_1fr_1fr_1fr] gap-1.5">
          <button aria-pressed={rules.maxClaims === null} className={segment(rules.maxClaims === null)} onClick={() => onChange({ ...rules, maxClaims: null })} type="button">
            Oricâți
          </button>
          {LIMIT_PRESETS.filter((preset) => preset >= limits.lowest && preset <= limits.highest).map((preset) => (
            <button
              aria-pressed={rules.maxClaims === preset}
              className={`${segment(rules.maxClaims === preset)} font-mono tabular-nums`}
              key={preset}
              onClick={() => onChange({ ...rules, maxClaims: preset })}
              type="button"
            >
              {preset}
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
          <span>
            sau alt număr ({limits.lowest}–{limits.highest.toLocaleString('ro-RO')})
          </span>
          <input
            className="h-9 w-20 min-w-0 rounded-lg border border-input bg-card px-2 text-right font-mono text-sm text-foreground tabular-nums"
            max={limits.highest}
            min={limits.lowest}
            onChange={(event) =>
              onChange({ ...rules, maxClaims: Number.isFinite(event.target.valueAsNumber) ? clampLimit(event.target.valueAsNumber) : null })
            }
            placeholder="—"
            type="number"
            value={rules.maxClaims ?? ''}
          />
        </label>
      </div>

      <p className="text-[12px] leading-snug text-muted-foreground">
        {rules.maxClaims === null
          ? 'Fiecare participant îl poate deschide o singură dată.'
          : rules.maxClaims === 1
            ? 'Îl deschide primul participant care ajunge. Ceilalți îl văd „epuizat”.'
            : `Îl deschid primii ${rules.maxClaims.toLocaleString('ro-RO')} participanți care ajung, fiecare o singură dată. Ceilalți îl văd „epuizat”.`}
      </p>
    </>
  )
}
