import { useId, useState, type ReactNode } from 'react'
import { describeError } from '@/api/client'
import type { AdminWorld } from '@/shared/world'
import { useWriteDraft, type PublishedQuest, type QuestRules } from './gamemaster'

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

function durations(maxHours: number): { minutes: number; label: string }[] {
  const hours = [1, 2, 3, maxHours].filter((value, index, all) => value <= maxHours && all.indexOf(value) === index)
  return [{ minutes: 30, label: '30 min' }, ...hours.map((value) => ({ minutes: value * 60, label: `${value} h` }))]
}

type MissionFormProps = {
  /** The festival as the organizer has it: who is on the map, the zones, the catalog, the prizes. */
  world: AdminWorld | undefined
  rules: QuestRules
  /** The quests the characters offer right now: a character has one at a time. */
  offered: PublishedQuest[]
  /** The server saved the mission as a draft; its card shows the validator's verdict. */
  onCreated: (draftId: string) => void
}

/**
 * The organizer writes a mission by hand. Nothing here is decided by the form: it sends the
 * choices, the server saves them as a draft and the same validator judges it. The draft is
 * published only by the organizer's approval, like any other.
 */
export default function MissionForm({ world, rules, offered, onCreated }: MissionFormProps) {
  const write = useWriteDraft()
  const id = useId()

  // One entry per character: the same character placed twice still offers one mission.
  const characters = (world?.spawns ?? [])
    .filter((spawn) => spawn.kind === 'Npc' && spawn.status === 'Published')
    .filter((spawn, index, all) => all.findIndex((other) => other.resourceKey === spawn.resourceKey) === index)
  const collectibles = (world?.catalog ?? []).filter((entry) => entry.kind === 'Collectible')
  const zones = (world?.zones ?? []).filter((zone) => zone.isActive && zone.kind !== 'Forbidden')
  const prizes = (world?.prizes ?? []).filter((prize) => prize.stock - prize.granted > 0)

  const [title, setTitle] = useState('')
  const [line, setLine] = useState('')
  const [npcChoice, setNpcChoice] = useState<string | null>(null)
  const [zoneChoice, setZoneChoice] = useState<string | null>(null)
  const [resourceChoice, setResourceChoice] = useState<string | null>(null)
  const [count, setCount] = useState(2)
  const [startsIn, setStartsIn] = useState(0)
  const [duration, setDuration] = useState(60)
  const [tokens, setTokens] = useState(15)
  const [prizeKey, setPrizeKey] = useState('')

  // Until the organizer picks: the first character, and the zone that character stands in.
  const npcKey = npcChoice ?? characters[0]?.resourceKey ?? ''
  const npc = characters.find((spawn) => spawn.resourceKey === npcKey)
  const current = offered.find((quest) => quest.npcName === npc?.name)
  const zoneKey = zoneChoice ?? zones.find((zone) => zone.id === npc?.zoneId)?.key ?? zones[0]?.key ?? ''
  const resourceKey = resourceChoice ?? collectibles[0]?.key ?? ''

  const changed = () => {
    if (write.isError) write.reset()
  }
  const ready = title.trim() !== '' && line.trim() !== '' && npcKey !== '' && zoneKey !== '' && resourceKey !== ''
  const overBudget = tokens > rules.maxRewardTokens || tokens < rules.minRewardTokens

  const submit = () => {
    if (!ready || write.isPending) return
    write.mutate(
      {
        title,
        npcKey,
        npcDialogue: line,
        resourceKey,
        count,
        zoneKey,
        startsInMinutes: startsIn,
        durationMinutes: duration,
        rewardTokens: tokens,
        rewardPrizeKey: prizeKey || null,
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
        <span className="font-bold text-foreground">Scrisă de organizator.</span> Misiunea o scrii tu, aici. Trece prin același validator ca
        scenariile și ajunge la festivalieri doar după ce o aprobi.
      </p>

      <Field
        hint={`${title.length} / ${rules.maxTitleLength}`}
        htmlFor={`${id}-title`}
        label="Titlul misiunii"
      >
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
          placeholder="De exemplu: Comoara de lângă hamace"
          value={title}
        />
      </Field>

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
        {current && (
          <p className="text-[13px] leading-snug font-semibold text-warn">
            Oferă acum „{current.title}”. Un personaj are o singură misiune: când o aprobi pe cea nouă, cea de acum se închide.
          </p>
        )}
      </Field>

      <Field
        hint={`${line.length} / ${rules.maxDialogueLength}`}
        htmlFor={`${id}-line`}
        label="Ce spune personajul"
      >
        <textarea
          className={`${field} h-auto min-h-24 resize-y py-3 leading-snug`}
          id={`${id}-line`}
          maxLength={rules.maxDialogueLength}
          onChange={(event) => {
            setLine(event.target.value)
            changed()
          }}
          placeholder="Ce îi cere festivalierului și ce primește."
          value={line}
        />
      </Field>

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

      <Field hint="Locul exact al obiectelor îl alege serverul, în interiorul zonei." htmlFor={`${id}-zone`} label="În ce zonă">
        <select
          className={field}
          id={`${id}-zone`}
          onChange={(event) => {
            setZoneChoice(event.target.value)
            changed()
          }}
          value={zoneKey}
        >
          {zones.map((zone) => (
            <option key={zone.key} value={zone.key}>
              {zone.name}
            </option>
          ))}
        </select>
      </Field>

      <Choice
        label="Începe"
        onChange={(minutes) => {
          setStartsIn(minutes)
          changed()
        }}
        options={STARTS}
        value={startsIn}
      />
      <Choice
        label="Durează"
        onChange={(minutes) => {
          setDuration(minutes)
          changed()
        }}
        options={durations(rules.maxWindowHours)}
        value={duration}
      />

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
                {prize.isDemo ? ' · premiu demo' : ''} ({prize.stock - prize.granted} rămase)
              </option>
            ))}
          </select>
        </Field>
      </div>
      {overBudget && (
        <p className="-mt-2 text-[13px] font-semibold text-warn">
          Bugetul unei misiuni e între {rules.minRewardTokens} și {rules.maxRewardTokens} de jetoane. Poți trimite și așa: validatorul o va refuza.
        </p>
      )}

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
        <p className="-mt-2 text-center text-[13px] text-muted-foreground">Scrie titlul și ce spune personajul, apoi verific-o.</p>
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
  onChange: (value: number) => void
}

/**
 * A number with a minus and a plus under the thumb. The buttons stay inside the limits; a typed
 * number is sent as it is, and the validator is the one that refuses it.
 */
function Stepper({ id, value, min, max, step, unit, tone, onChange }: StepperProps) {
  const nudge = (direction: 1 | -1) => {
    // From an in-between value the first press lands on the next multiple of the step.
    const stepped = direction === 1 ? Math.floor(value / step) * step + step : Math.ceil(value / step) * step - step
    onChange(Math.min(max, Math.max(min, stepped)))
  }
  const button = 'flex size-12 shrink-0 items-center justify-center text-xl font-bold active:bg-background disabled:opacity-30'

  return (
    <div className="flex h-12 items-stretch overflow-hidden rounded-xl border border-border bg-surface-2">
      <button aria-label={`Mai puține ${unit}`} className={button} disabled={value <= min} onClick={() => nudge(-1)} type="button">
        −
      </button>
      <input
        aria-label={unit}
        className={`w-14 min-w-0 bg-transparent text-center font-mono text-lg font-bold tabular-nums outline-none ${tone === 'wealth' ? 'text-wealth' : ''}`}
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
