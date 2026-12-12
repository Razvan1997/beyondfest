import { festivalDay, festivalDayName, festivalDays, festivalHour, festivalTimeToUtc, type Festival } from '@/shared/world'

const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0'))
const picker = 'h-10 w-full min-w-0 rounded-lg border border-input bg-card px-1.5 text-[13px]'

/** The next full hour after `nowUtc` (the server's clock), plus `extraHours`. */
export function nextFullHour(nowUtc: string, extraHours = 0): string {
  const hour = 3_600_000
  return new Date(Math.ceil((Date.parse(nowUtc) + 60_000) / hour) * hour + extraHours * hour).toISOString()
}

type FestivalTimePickerProps = {
  /** The moment, as UTC (ISO 8601). */
  value: string
  festival: Festival
  /** What the moment is, for screen readers: "Se vede de la". */
  label: string
  onChange: (utc: string) => void
}

/**
 * A moment picked as day, hour and minute on the festival's own clocks, always on a 24-hour
 * clock whatever the browser's habit is, and kept as a UTC moment.
 */
export function FestivalTimePicker({ value, festival, label, onChange }: FestivalTimePickerProps) {
  const zone = festival.timeZoneId
  const day = festivalDay(value, zone)
  const days = festivalDays(festival)
  const [hours, minutes] = festivalHour(value, zone).split(':')
  const set = (nextDay: string, nextHour: string) => {
    const utc = festivalTimeToUtc(nextDay, nextHour, zone)
    if (utc) onChange(utc)
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_3.4rem_auto_3.4rem] items-center gap-1.5 max-lg:grid-cols-[minmax(0,1fr)_4.75rem_auto_4.75rem]">
      <select aria-label={`${label}: ziua`} className={picker} onChange={(event) => set(event.target.value, `${hours}:${minutes}`)} value={day}>
        {(days.includes(day) ? days : [...days, day].sort()).map((candidate) => (
          <option key={candidate} value={candidate}>
            {festivalDayName(festivalTimeToUtc(candidate, '12:00', zone) ?? value, zone, 'short')}
          </option>
        ))}
      </select>
      <select
        aria-label={`${label}: ora`}
        className={`${picker} font-mono tabular-nums`}
        onChange={(event) => set(day, `${event.target.value}:${minutes}`)}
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
        aria-label={`${label}: minutul`}
        className={`${picker} font-mono tabular-nums`}
        onChange={(event) => set(day, `${hours}:${event.target.value}`)}
        value={minutes}
      >
        {(MINUTES.includes(minutes) ? MINUTES : [...MINUTES, minutes].sort()).map((candidate) => (
          <option key={candidate} value={candidate}>
            {candidate}
          </option>
        ))}
      </select>
    </div>
  )
}
