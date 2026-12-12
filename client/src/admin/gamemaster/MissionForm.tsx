import { useId, useState, type ReactNode } from 'react'
import { describeError } from '@/api/client'
import { festivalDay, festivalDayName, festivalDays, festivalHour, festivalTimeToUtc, type AdminWorld } from '@/shared/world'
import { useWriteDraft, type PublishedQuest, type QuestRules } from './gamemaster'
import { counted, MISSION_KINDS, type ObjectiveKind } from './missionKinds'

const eyebrow = 'text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'
// 16 px text everywhere: with a smaller one Safari zooms the page when a field is tapped.
const field =
  'h-12 w-full min-w-0 rounded-xl border border-border bg-surface-2 px-3.5 text-base outline-none placeholder:text-muted-foreground/60 focus:border-primary'

const STARTS = [
  { minutes: 0, label: 'Acum' },
  { minutes: 15, label: 'Peste 15 min' },
  { minutes: 30, label: 'Peste 30 min' },
  { minutes: 60, label: 'Peste 1 h' },
]

// Every half hour of the day, on the festival's clock.
const HALF_HOURS = Array.from({ length: 48 }, (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`)

function durations(maxHours: number): { minutes: number; label: string }[] {
  const hours = [1, 2, 3, maxHours].filter((value, index, all) => value <= maxHours && all.indexOf(value) === index)
  return [{ minutes: 30, label: '30 min' }, ...hours.map((value) => ({ minutes: value * 60, label: `${value} h` }))]
}

/** The day after a "YYYY-MM-DD" day. */
function nextDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10)
}

function addHours(hour: string, hours: number): string {
  const [h, m] = hour.split(':').map(Number)
  return `${String((h + hours + 24) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

type MissionFormProps = {
  /** The festival as the organizer has it: who is on the map, the zones, the catalog, the prizes. */
  world: AdminWorld | undefined
  rules: QuestRules
  /** The server's clock, for the window's defaults. */
  nowUtc: string
  /** The quests the characters offer right now: a character has one at a time. */
  offered: PublishedQuest[]
  /** Set when the form is opened from a character on the map: the mission is for that one. */
  npcKey?: string
  /** The server saved the mission as a draft; its card shows the validator's verdict. */
  onCreated: (draftId: string) => void
}

/**
 * The organizer gives a character a mission from a fixed catalogue: picks the kind, fills only its
 * numbers, and may rewrite the prefilled texts. Nothing is decided here: the server saves the
 * choices as a draft, the same validator judges it, and only the organizer's approval publishes it.
 */
export default function MissionForm({ world, rules, nowUtc, offered, npcKey: fixedNpc, onCreated }: MissionFormProps) {
  const write = useWriteDraft()
  const id = useId()

  // One entry per character: the same character placed twice still offers one mission.
  const characters = (world?.spawns ?? [])
    .filter((spawn) => spawn.kind === 'Npc' && spawn.status === 'Published')
    .filter((spawn, index, all) => all.findIndex((other) => other.resourceKey === spawn.resourceKey) === index)
  const collectibles = (world?.catalog ?? []).filter((entry) => entry.kind === 'Collectible')
  const zones = (world?.zones ?? []).filter((zone) => zone.isActive && zone.kind !== 'Forbidden')
  const prizes = (world?.prizes ?? []).filter((prize) => prize.stock - prize.granted > 0)
  const timeZone = world?.festival.timeZoneId ?? 'Europe/Bucharest'

  const [kind, setKind] = useState<ObjectiveKind>('Collect')
  const [title, setTitle] = useState<string | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [npcChoice, setNpcChoice] = useState<string | null>(null)
  const [zoneChoice, setZoneChoice] = useState<string | null>(null)
  const [resourceChoice, setResourceChoice] = useState<string | null>(null)
  const [count, setCount] = useState(2)
  const [minutes, setMinutes] = useState(5)
  const [steps, setSteps] = useState(500)
  const [streak, setStreak] = useState(3)
  const [different, setDifferent] = useState(true)
  const [onlyText, setOnlyText] = useState('')
  const [timing, setTiming] = useState<'soon' | 'hours'>('soon')
  const [startsIn, setStartsIn] = useState(0)
  const [duration, setDuration] = useState(60)
  const [day, setDay] = useState<string | null>(null)
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [tokens, setTokens] = useState(15)
  const [winners, setWinners] = useState(rules.defaultWinners)
  const [prizeKey, setPrizeKey] = useState('')

  // Until the organizer picks: the first character, and the zone that character stands in.
  const npcKey = fixedNpc ?? npcChoice ?? characters[0]?.resourceKey ?? ''
  const npc = (world?.spawns ?? []).find((spawn) => spawn.kind === 'Npc' && spawn.resourceKey === npcKey && spawn.status === 'Published')
  const current = offered.find((quest) => quest.npcName === npc?.name)
  const npcZone = zones.find((zone) => zone.id === npc?.zoneId)
  const zoneKey = zoneChoice ?? npcZone?.key ?? zones[0]?.key ?? ''
  const zone = zones.find((candidate) => candidate.key === zoneKey)
  const resourceKey = resourceChoice ?? collectibles[0]?.key ?? ''
  const resource = collectibles.find((entry) => entry.key === resourceKey)

  // The window: soon (from now, for a quick test or the demo) or between two hours of a festival day.
  const days = world ? festivalDays(world.festival) : []
  const today = festivalDay(nowUtc, timeZone)
  const pickedDay = day ?? (days.includes(today) ? today : (days[0] ?? today))
  const nextHour = addHours(festivalHour(nowUtc, timeZone).slice(0, 2) + ':00', 1)
  const pickedFrom = from ?? nextHour
  const pickedTo = to ?? addHours(pickedFrom, 2)
  const fixedStart = festivalTimeToUtc(pickedDay, pickedFrom, timeZone)
  // An end at or before the start is on the next day: "22:00 – 00:00".
  const overnight = pickedTo <= pickedFrom
  const fixedEnd = festivalTimeToUtc(overnight ? nextDay(pickedDay) : pickedDay, pickedTo, timeZone)
  const soonStart = new Date(Date.parse(nowUtc) + startsIn * 60_000).toISOString()
  const soonEnd = new Date(Date.parse(soonStart) + duration * 60_000).toISOString()
  const windowFrom = timing === 'hours' ? pickedFrom : festivalHour(soonStart, timeZone)
  const windowTo = timing === 'hours' ? pickedTo : festivalHour(soonEnd, timeZone)

  const kindCount = kind === 'Collect' ? count : kind === 'Attend' ? minutes : kind === 'Steps' ? steps : streak
  // "Ana, Mihai": the only participants whose duels count, by nickname. The server checks they exist.
  const onlyAgainst = onlyText
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '')
  const definition = MISSION_KINDS.find((entry) => entry.kind === kind) ?? MISSION_KINDS[0]
  const words = {
    zone: (kind === 'Steps' || kind === 'DuelStreak' ? npcZone?.name : zone?.name) ?? 'festival',
    count: kindCount,
    resource: resource?.name ?? 'obiecte',
    from: windowFrom,
    to: windowTo,
    different,
  }
  // The texts follow the choices until the organizer writes their own.
  const shownTitle = (title ?? definition.title(words)).slice(0, rules.maxTitleLength)
  const shownLine = (line ?? definition.line(words)).slice(0, rules.maxDialogueLength)

  const changed = () => {
    if (write.isError) write.reset()
  }
  const needsZone = kind === 'Collect' || kind === 'Attend'
  const ready =
    shownTitle.trim() !== '' &&
    shownLine.trim() !== '' &&
    npcKey !== '' &&
    (!needsZone || zoneKey !== '') &&
    (kind !== 'Collect' || resourceKey !== '') &&
    (timing === 'soon' || (fixedStart !== null && fixedEnd !== null))
  const outOfBudget = tokens > rules.maxRewardTokens || tokens < rules.minRewardTokens
  const cost = winners * tokens
  const tooDear = cost > rules.maxQuestCost

  const submit = () => {
    if (!ready || write.isPending) return
    write.mutate(
      {
        title: shownTitle,
        npcKey,
        npcDialogue: shownLine,
        resourceKey: kind === 'Collect' ? resourceKey : null,
        count: kindCount,
        zoneKey: needsZone ? zoneKey : '',
        startsInMinutes: timing === 'soon' ? startsIn : 0,
        durationMinutes: timing === 'soon' ? duration : 60,
        startsUtc: timing === 'hours' ? fixedStart : null,
        endsUtc: timing === 'hours' ? fixedEnd : null,
        rewardTokens: tokens,
        rewardPrizeKey: kind === 'DuelStreak' ? null : prizeKey || null,
        kind,
        maxWinners: winners,
        differentOpponents: different,
        onlyAgainst: kind === 'DuelStreak' && onlyAgainst.length > 0 ? onlyAgainst : null,
      },
      { onSuccess: (draft) => onCreated(draft.id) },
    )
  }

  if (!world) {
    return <p className="text-sm text-muted-foreground">Se încarcă festivalul…</p>
  }

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px] leading-snug text-muted-foreground">
        <span className="font-bold text-foreground">Scrisă de organizator.</span> Alegi felul misiunii și completezi doar numerele. Trece prin
        același validator ca scenariile și ajunge la festivalieri doar după ce o aprobi.
      </p>

      {fixedNpc ? null : (
        <Field htmlFor={`${id}-npc`} label="Personajul care o oferă">
          {characters.length === 0 ? (
            <p className="rounded-xl border border-warn/60 bg-warn/10 px-3.5 py-3 text-sm font-semibold text-warn" role="alert">
              Niciun personaj publicat pe hartă. Pune unul din tabul „Hartă” și publică-l: fără el misiunea nu are cine s-o ofere.
            </p>
          ) : (
            <select
              className={field}
              id={`${id}-npc`}
              onChange={(event) => {
                setNpcChoice(event.target.value)
                setZoneChoice(null)
                changed()
              }}
              value={npcKey}
            >
              {characters.map((spawn) => (
                <option key={spawn.resourceKey} value={spawn.resourceKey}>
                  {spawn.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {current && (
        <p className="-mt-2 text-[13px] leading-snug font-semibold text-warn">
          {npc?.name} oferă acum „{current.title}”. Un personaj are o singură misiune: când o aprobi pe cea nouă, cea de acum se închide.
        </p>
      )}

      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className={`${eyebrow} mb-1.5`}>Ce trebuie să facă festivalierul</legend>
        <div className="grid grid-cols-2 gap-2">
          {MISSION_KINDS.map((entry) => (
            <button
              aria-pressed={entry.kind === kind}
              className={
                entry.kind === kind
                  ? 'flex min-h-14 flex-col items-start justify-center rounded-xl border border-primary bg-primary/10 px-3.5 py-2 text-left'
                  : 'flex min-h-14 flex-col items-start justify-center rounded-xl border border-border px-3.5 py-2 text-left active:bg-surface-2'
              }
              key={entry.kind}
              onClick={() => {
                setKind(entry.kind)
                // A duel streak pays tokens only: a prize chosen before goes.
                if (entry.kind === 'DuelStreak') setPrizeKey('')
                // The prefilled texts of the new kind replace the old ones.
                setTitle(null)
                setLine(null)
                changed()
              }}
              type="button"
            >
              <span className="text-[15px] font-bold">{entry.label}</span>
              <span className="text-[12px] leading-tight text-muted-foreground">{entry.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {kind === 'Collect' && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <Field htmlFor={`${id}-resource`} label="Ce adună">
            <select
              className={field}
              id={`${id}-resource`}
              onChange={(event) => {
                setResourceChoice(event.target.value)
                changed()
              }}
              value={resourceKey}
            >
              {collectibles.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.name}
                </option>
              ))}
            </select>
          </Field>
          <Field htmlFor={`${id}-count`} label="Câte">
            <Stepper
              id={`${id}-count`}
              max={rules.maxTargets}
              min={1}
              onChange={(value) => {
                setCount(value)
                changed()
              }}
              step={1}
              unit="obiecte"
              value={count}
            />
          </Field>
        </div>
      )}

      {kind === 'Attend' && (
        <Field hint="Minute la rând în zonă. Dacă iese din zonă, numărătoarea o ia de la capăt." htmlFor={`${id}-minutes`} label="Cel puțin">
          <Stepper
            id={`${id}-minutes`}
            max={rules.maxDwellMinutes}
            min={1}
            onChange={(value) => {
              setMinutes(value)
              changed()
            }}
            step={5}
            unit="minute"
            value={minutes}
          />
        </Field>
      )}

      {kind === 'Steps' && (
        <Field
          hint={`Între ${rules.minSteps} și ${rules.maxSteps}. Serverul îi estimează din distanța dintre pozițiile telefonului, cât are jocul deschis; locația demo nu se numără.`}
          htmlFor={`${id}-steps`}
          label="Câți pași"
        >
          <Stepper
            id={`${id}-steps`}
            max={rules.maxSteps}
            min={rules.minSteps}
            onChange={(value) => {
              setSteps(value)
              changed()
            }}
            step={50}
            unit="pași"
            value={steps}
            wide
          />
        </Field>
      )}

      {kind === 'DuelStreak' && (
        <>
          <Field
            hint="Contează doar duelurile terminate după ce acceptă misiunea. Un duel pierdut sau egal o ia de la 0; unul refuzat sau anulat nu schimbă nimic."
            htmlFor={`${id}-streak`}
            label="Victorii la rând"
          >
            <Stepper
              id={`${id}-streak`}
              max={rules.maxStreak}
              min={rules.minStreak}
              onChange={(value) => {
                setStreak(value)
                changed()
              }}
              step={1}
              unit="victorii"
              value={streak}
            />
          </Field>
          <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3.5 py-2">
            <input
              checked={different}
              className="size-5 shrink-0 accent-primary"
              onChange={(event) => {
                setDifferent(event.target.checked)
                changed()
              }}
              type="checkbox"
            />
            <span className="text-[15px] leading-snug">
              <span className="font-bold">Cu adversari diferiți</span>
              <span className="block text-[12px] text-muted-foreground">Aceeași persoană învinsă de două ori se numără o dată.</span>
            </span>
          </label>
          <Field hint="Opțional. Pseudonimele, despărțite prin virgulă. Gol: contează duelurile cu oricine." htmlFor={`${id}-only`} label="Doar contra acestor festivalieri">
            <input
              autoCapitalize="off"
              autoComplete="off"
              className={field}
              enterKeyHint="done"
              id={`${id}-only`}
              onChange={(event) => {
                setOnlyText(event.target.value)
                changed()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
              placeholder="De exemplu: Ana, Mihai, Ioana"
              value={onlyText}
            />
          </Field>
        </>
      )}

      {needsZone && (
        <Field
          hint={kind === 'Collect' ? 'Locul exact al obiectelor îl alege serverul, în interiorul zonei.' : 'Serverul verifică zona din pozițiile telefonului.'}
          htmlFor={`${id}-zone`}
          label="În ce zonă"
        >
          <select
            className={field}
            id={`${id}-zone`}
            onChange={(event) => {
              setZoneChoice(event.target.value)
              changed()
            }}
            value={zoneKey}
          >
            {zones.map((candidate) => (
              <option key={candidate.key} value={candidate.key}>
                {candidate.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className={`${eyebrow} mb-1.5`}>Când</legend>
        <div className="grid grid-cols-2 gap-2">
          <Toggle
            on={timing === 'soon'}
            onClick={() => {
              setTiming('soon')
              changed()
            }}
          >
            De acum
          </Toggle>
          <Toggle
            on={timing === 'hours'}
            onClick={() => {
              setTiming('hours')
              changed()
            }}
          >
            Între două ore
          </Toggle>
        </div>
        {timing === 'soon' ? (
          <>
            <Choice
              label="Începe"
              onChange={(value) => {
                setStartsIn(value)
                changed()
              }}
              options={STARTS}
              value={startsIn}
            />
            <Choice
              label="Durează"
              onChange={(value) => {
                setDuration(value)
                changed()
              }}
              options={durations(rules.maxWindowHours)}
              value={duration}
            />
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <select
              aria-label="Ziua"
              className={field}
              onChange={(event) => {
                setDay(event.target.value)
                changed()
              }}
              value={pickedDay}
            >
              {(days.includes(pickedDay) ? days : [...days, pickedDay].sort()).map((candidate) => (
                <option key={candidate} value={candidate}>
                  {festivalDayName(festivalTimeToUtc(candidate, '12:00', timeZone) ?? nowUtc, timeZone)}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <select
                aria-label="De la ora"
                className={`${field} font-mono tabular-nums`}
                onChange={(event) => {
                  setFrom(event.target.value)
                  changed()
                }}
                value={pickedFrom}
              >
                {HALF_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {hour}
                  </option>
                ))}
              </select>
              <span aria-hidden className="text-muted-foreground">
                –
              </span>
              <select
                aria-label="Până la ora"
                className={`${field} font-mono tabular-nums`}
                onChange={(event) => {
                  setTo(event.target.value)
                  changed()
                }}
                value={pickedTo}
              >
                {HALF_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {hour}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[12px] text-muted-foreground">
              Ora festivalului{overnight ? `. Se termină a doua zi, la ${pickedTo}.` : '.'} Participanții văd misiunea doar în fereastra ei.
            </p>
          </div>
        )}
        {timing === 'soon' && kind === 'Attend' && (
          <p className="rounded-xl border border-warn/60 bg-warn/10 px-3.5 py-2.5 text-[13px] leading-snug font-semibold text-warn">
            Timp scurtat pentru demo: fereastra pornește acum și câteva minute de prezență ajung. În festival alegi „Între două ore”, de exemplu
            22:00 – 00:00, cu 20 de minute.
          </p>
        )}
      </fieldset>

      <Field hint={shownTitle.length === 0 ? undefined : `${shownTitle.length} / ${rules.maxTitleLength}`} htmlFor={`${id}-title`} label="Titlul misiunii">
        <input
          className={field}
          enterKeyHint="done"
          id={`${id}-title`}
          maxLength={rules.maxTitleLength}
          onChange={(event) => {
            setTitle(event.target.value)
            changed()
          }}
          // Enter on a phone's keyboard closes the field; it does not send a half-written mission.
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          value={shownTitle}
        />
      </Field>

      <Field
        hint={`${shownLine.length} / ${rules.maxDialogueLength}${line === null ? ' · text propus, îl poți rescrie' : ''}`}
        htmlFor={`${id}-line`}
        label="Ce spune personajul"
      >
        <textarea
          className={`${field} h-auto min-h-28 resize-y py-3 leading-snug`}
          id={`${id}-line`}
          maxLength={rules.maxDialogueLength}
          onChange={(event) => {
            setLine(event.target.value)
            changed()
          }}
          value={shownLine}
        />
      </Field>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3">
        <Field htmlFor={`${id}-tokens`} label="Recompensă">
          <Stepper
            id={`${id}-tokens`}
            max={rules.maxRewardTokens}
            min={rules.minRewardTokens}
            onChange={(value) => {
              setTokens(value)
              changed()
            }}
            step={5}
            tone="wealth"
            unit="jetoane"
            value={tokens}
          />
        </Field>
        {kind === 'DuelStreak' ? (
          <p className="self-end pb-1 text-[13px] leading-snug text-muted-foreground">
            Seria de dueluri dă doar jetoane: un duel se poate aranja între prieteni.
          </p>
        ) : (
        <Field htmlFor={`${id}-prize`} label="Și un premiu">
          <select
            className={field}
            id={`${id}-prize`}
            onChange={(event) => {
              setPrizeKey(event.target.value)
              changed()
            }}
            value={prizeKey}
          >
            <option value="">Fără premiu</option>
            {prizes.map((prize) => (
              <option key={prize.key} value={prize.key}>
                {prize.name}
                ({prize.stock - prize.granted} rămase)
              </option>
            ))}
          </select>
        </Field>
        )}
      </div>
      {outOfBudget && (
        <p className="-mt-2 text-[13px] font-semibold text-warn">
          Recompensa unei misiuni e între {rules.minRewardTokens} și {rules.maxRewardTokens} de jetoane. Poți trimite și așa: validatorul o va
          refuza.
        </p>
      )}

      <Field hint="Doar primii care o termină primesc recompensa. Ceilalți văd că s-au dus locurile." htmlFor={`${id}-winners`} label="Câștigători: primii">
        <Stepper
          id={`${id}-winners`}
          max={rules.maxWinners}
          min={1}
          onChange={(value) => {
            setWinners(value)
            changed()
          }}
          step={1}
          unit="câștigători"
          value={winners}
        />
      </Field>
      <p className={tooDear ? '-mt-2 text-[13px] font-semibold text-warn' : '-mt-2 text-[13px] text-muted-foreground'}>
        Cost maxim: {winners} × {counted(tokens, 'jetoane')} = <span className="font-mono font-bold tabular-nums">{counted(cost, 'jetoane')}</span>
        {tooDear ? `, peste bugetul de ${rules.maxQuestCost}. Validatorul o va refuza.` : prizeKey ? ', plus premiul, cât ține stocul.' : '.'}
      </p>

      {write.isError && (
        <p className="rounded-xl border border-warn/60 bg-warn/10 px-3.5 py-3 text-sm font-semibold text-warn" role="alert">
          {describeError(write.error)}
        </p>
      )}

      <button
        className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-bold text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-50 sm:h-12 sm:text-[15px]"
        disabled={!ready || write.isPending}
        type="submit"
      >
        {write.isPending && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />}
        Verifică misiunea
      </button>
      {!ready && characters.length > 0 && (
        <p className="-mt-2 text-center text-[13px] text-muted-foreground">Completează titlul și ce spune personajul, apoi verific-o.</p>
      )}
    </form>
  )
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={eyebrow} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="text-[12px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-pressed={on}
      className={
        on
          ? 'h-12 rounded-xl border border-primary bg-primary/10 px-3 text-[15px] font-bold'
          : 'h-12 rounded-xl border border-border px-3 text-[15px] font-semibold text-muted-foreground active:bg-surface-2'
      }
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}

type ChoiceProps = {
  label: string
  options: { minutes: number; label: string }[]
  value: number
  onChange: (minutes: number) => void
}

/** A few fixed answers as large chips: faster under the thumb than a time picker. */
function Choice({ label, options, value, onChange }: ChoiceProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className={`${eyebrow} mb-1.5`}>{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            aria-pressed={option.minutes === value}
            className={
              option.minutes === value
                ? 'h-11 rounded-xl border border-primary bg-primary/10 px-3.5 text-[15px] font-bold whitespace-nowrap'
                : 'h-11 rounded-xl border border-border px-3.5 text-[15px] font-semibold whitespace-nowrap text-muted-foreground active:bg-surface-2'
            }
            key={option.minutes}
            onClick={() => onChange(option.minutes)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

type StepperProps = {
  id: string
  value: number
  min: number
  max: number
  step: number
  /** What is counted, for screen readers ("jetoane", "obiecte"). */
  unit: string
  tone?: 'wealth'
  /** Room for five digits. */
  wide?: boolean
  onChange: (value: number) => void
}

/**
 * A number with a minus and a plus under the thumb. The buttons stay inside the limits; a typed
 * number is sent as it is, and the validator is the one that refuses it.
 */
function Stepper({ id, value, min, max, step, unit, tone, wide, onChange }: StepperProps) {
  const nudge = (direction: 1 | -1) => {
    // From an in-between value the first press lands on the next multiple of the step.
    const stepped = direction === 1 ? Math.floor(value / step) * step + step : Math.ceil(value / step) * step - step
    onChange(Math.min(max, Math.max(min, stepped)))
  }
  const button = 'flex size-12 shrink-0 items-center justify-center text-xl font-bold active:bg-background disabled:opacity-30'

  return (
    <div className="flex h-12 w-fit items-stretch overflow-hidden rounded-xl border border-border bg-surface-2">
      <button aria-label={`Mai puține ${unit}`} className={button} disabled={value <= min} onClick={() => nudge(-1)} type="button">
        −
      </button>
      <input
        aria-label={unit}
        className={`${wide ? 'w-20' : 'w-14'} min-w-0 bg-transparent text-center font-mono text-lg font-bold tabular-nums outline-none ${tone === 'wealth' ? 'text-wealth' : ''}`}
        id={id}
        inputMode="numeric"
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '').slice(0, 7)
          onChange(digits === '' ? 0 : Number(digits))
        }}
        onFocus={(event) => event.target.select()}
        value={value}
      />
      <button aria-label={`Mai multe ${unit}`} className={button} disabled={value >= max} onClick={() => nudge(1)} type="button">
        +
      </button>
    </div>
  )
}
