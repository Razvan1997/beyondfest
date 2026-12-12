import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { describeError } from '@/api/client'
import { useGameHub } from '@/api/hub'
import { formatTokens, type AdminWorld, type LatLng } from '@/shared/world'
import {
  gameMasterKey,
  useAdminWorld,
  useDecideDraft,
  useGameMaster,
  useGenerateDraft,
  type DraftProblemCode,
  type PublishedQuest,
  type QuestDraft,
  type QuestRules,
  type QuestScenario,
} from './gamemaster'

const card = 'rounded-2xl border border-border bg-card'
const eyebrow = 'text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'

function clock(isoUtc: string): string {
  return new Date(isoUtc).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
}

/** "2 h", "1 h 30 min", "45 min". */
function span(startsUtc: string, endsUtc: string): string {
  const minutes = Math.max(0, Math.round((Date.parse(endsUtc) - Date.parse(startsUtc)) / 60000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** The label the Game Master carries everywhere: nothing on this screen is generated live by a model. */
function DemoBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/70 px-2.5 py-1 text-[12px] leading-none font-bold text-warn">
      <span aria-hidden className="flex size-3.5 items-center justify-center rounded-full bg-warn text-[9px] font-black text-black">
        i
      </span>
      Mod demo — scenarii pregătite
    </span>
  )
}

/**
 * The organizer's Game Master: a request becomes a draft, the draft is checked by the validator,
 * and only the organizer's approval publishes it as a quest. In demo mode the drafts are the
 * scenarios prepared by the team, and the screen says so.
 */
export default function GameMasterPanel() {
  const queryClient = useQueryClient()
  const state = useGameMaster()
  const world = useAdminWorld()
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: gameMasterKey }), [queryClient])
  // Somebody accepting or finishing a quest moves the counters below without a reload.
  useGameHub('admin', { questsChanged: refresh })
  const [freshId, setFreshId] = useState<string | null>(null)

  if (!state.data) {
    return (
      <section className="mx-auto max-w-3xl p-8">
        {state.isError ? (
          <p className="text-destructive" role="alert">
            {describeError(state.error)}
          </p>
        ) : (
          <p className="text-muted-foreground">Se încarcă Game Master-ul…</p>
        )}
      </section>
    )
  }

  const { scenarios, drafts, quests, rules } = state.data
  const newestFirst = [...drafts].sort((a, b) => Date.parse(b.createdUtc) - Date.parse(a.createdUtc))
  const waiting = newestFirst.filter((draft) => draft.status === 'Pending')
  const decided = newestFirst.filter((draft) => draft.status !== 'Pending')

  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold">AI Game Master</h1>
          <DemoBadge />
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Spui ce vrei să obții, primești un draft de misiune, validatorul îl verifică și tu decizi dacă se publică. În modul demo nu se
          apelează un model AI: răspunsurile sunt scenariile pregătite de echipă. Validatorul și aprobarea sunt cele reale.
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Composer onCreated={setFreshId} scenarios={scenarios} />

        <div className="flex flex-col gap-4">
          <h2 className={eyebrow}>Drafturi care așteaptă decizia ta</h2>
          {waiting.length === 0 && (
            <p className={`${card} p-5 text-sm text-muted-foreground`}>
              Niciun draft în așteptare. Alege un scenariu din stânga și apasă „Generează draftul”.
            </p>
          )}
          {waiting.map((draft) => (
            <DraftCard draft={draft} fresh={draft.id === freshId} key={draft.id} rules={rules} world={world.data} />
          ))}
          {decided.length > 0 && (
            <>
              <h2 className={`${eyebrow} mt-2`}>Decise</h2>
              <ul className="flex flex-col gap-2">
                {decided.map((draft) => (
                  <li className={`${card} flex items-center gap-3 px-4 py-3`} key={draft.id}>
                    <ScenarioTag id={draft.scenarioId} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{draft.content.title}</span>
                    <span className={draft.status === 'Approved' ? 'text-sm font-bold text-ok' : 'text-sm font-bold text-muted-foreground'}>
                      {draft.status === 'Approved' ? 'Aprobat și publicat' : 'Respins'}
                    </span>
                    {draft.decidedUtc && <span className="font-mono text-xs text-muted-foreground tabular-nums">{clock(draft.decidedUtc)}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className={eyebrow}>Misiuni publicate · cifre reale, în timp real</h2>
        {quests.length === 0 ? (
          <p className={`${card} p-5 text-sm text-muted-foreground`}>Nicio misiune publicată încă. Apare aici imediat ce aprobi un draft.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {quests.map((quest) => (
              <QuestCard key={quest.id} quest={quest} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function ScenarioTag({ id }: { id: string }) {
  return <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-bold text-muted-foreground">{id}</span>
}

/** Where the request is written. A prepared scenario is one click; any other text gets the server's honest answer. */
function Composer({ scenarios, onCreated }: { scenarios: QuestScenario[]; onCreated: (draftId: string) => void }) {
  const generate = useGenerateDraft()
  const [text, setText] = useState('')
  // A scenario stays selected only while the text is exactly its prompt.
  const selected = scenarios.find((scenario) => scenario.prompt === text) ?? null

  const submit = () => {
    const intent = text.trim()
    if (!intent || generate.isPending) return
    generate.mutate({ scenarioId: selected?.id ?? null, intent }, { onSuccess: (draft) => onCreated(draft.id) })
  }

  return (
    <div className={`${card} flex flex-col gap-4 p-5`}>
      <div className="flex flex-col gap-2">
        <label className={eyebrow} htmlFor="gm-intent">
          Ce vrei să obții
        </label>
        <textarea
          className="min-h-24 w-full resize-y rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-[15px] leading-snug outline-none placeholder:text-muted-foreground/60 focus:border-primary"
          id="gm-intent"
          onChange={(event) => {
            setText(event.target.value)
            generate.reset()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit()
          }}
          placeholder="Alege un scenariu de mai jos sau scrie cererea."
          value={text}
        />
      </div>

      <div className="flex flex-col gap-2">
        <p className={eyebrow}>Scenarii pregătite</p>
        <ul className="flex flex-col gap-2">
          {scenarios.map((scenario) => (
            <li key={scenario.id}>
              <button
                aria-pressed={selected?.id === scenario.id}
                className={
                  selected?.id === scenario.id
                    ? 'flex w-full items-start gap-2.5 rounded-xl border border-primary bg-primary/10 px-3 py-2.5 text-left text-sm'
                    : 'flex w-full items-start gap-2.5 rounded-xl border border-border px-3 py-2.5 text-left text-sm hover:border-input hover:bg-surface-2'
                }
                onClick={() => {
                  setText(scenario.prompt)
                  generate.reset()
                }}
                type="button"
              >
                <ScenarioTag id={scenario.id} />
                <span className="min-w-0">{scenario.prompt}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {generate.isError && (
        <p className="rounded-xl border border-warn/60 bg-warn/10 px-3.5 py-3 text-sm font-semibold text-warn" role="alert">
          {describeError(generate.error)}
        </p>
      )}

      <button
        className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-50"
        disabled={!text.trim() || generate.isPending}
        onClick={submit}
        type="button"
      >
        {generate.isPending && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />}
        Generează draftul
      </button>
    </div>
  )
}

/** The validator's rules, grouped as the organizer thinks of them. A code the list does not know is still shown. */
function checksFor(rules: QuestRules): { label: string; codes: DraftProblemCode[] }[] {
  return [
    { label: 'Titlul, replica personajului și motivul sunt completate', codes: ['TextMissing'] },
    { label: 'Personajul există și e publicat pe hartă', codes: ['UnknownNpc', 'NpcNotOnMap'] },
    {
      label: `Obiectiv suportat, cu cel mult ${rules.maxTargets} obiecte din catalog`,
      codes: ['ObjectiveNotSupported', 'UnknownResource', 'CountOutOfRange'],
    },
    { label: 'Zonă autorizată, cu toate obiectele în interiorul ei', codes: ['UnknownZone', 'ZoneNotAuthorized', 'PositionOutsideZone'] },
    { label: `Fereastră de timp validă, de cel mult ${rules.maxWindowHours} ore`, codes: ['WindowInvalid', 'WindowTooLong'] },
    {
      label: `Recompensă între ${rules.minRewardTokens} și ${rules.maxRewardTokens} de jetoane`,
      codes: ['RewardTooSmall', 'RewardOverBudget'],
    },
    { label: 'Premiul există și mai e în stoc', codes: ['UnknownPrize', 'PrizeOutOfStock'] },
  ]
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <svg
      aria-hidden
      className={ok ? 'mt-0.5 shrink-0 text-ok' : 'mt-0.5 shrink-0 text-destructive'}
      fill="none"
      height="16"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="3"
      viewBox="0 0 24 24"
      width="16"
    >
      {ok ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6 6 18" />}
    </svg>
  )
}

/** What the validator said about a draft, rule by rule. The verdict comes from the server. */
function ValidatorReport({ draft, rules }: { draft: QuestDraft; rules: QuestRules }) {
  const checks = checksFor(rules)
  const known = checks.flatMap((check) => check.codes)
  const others = draft.problems.filter((problem) => !known.includes(problem.code))
  const valid = draft.problems.length === 0

  return (
    <div className={valid ? 'rounded-xl border border-ok/40 bg-ok/5 p-3.5' : 'rounded-xl border border-destructive/50 bg-destructive/5 p-3.5'}>
      <p className={valid ? 'text-sm font-bold text-ok' : 'text-sm font-bold text-destructive'}>
        {valid
          ? 'Validator: draftul respectă toate regulile'
          : `Validator: ${draft.problems.length === 1 ? 'o regulă încălcată' : `${draft.problems.length} reguli încălcate`} · nu poate fi publicat`}
      </p>
      <ul className="mt-2.5 flex flex-col gap-1.5 text-sm">
        {checks.map((check) => {
          const failed = draft.problems.filter((problem) => check.codes.includes(problem.code))
          return (
            <li className="flex items-start gap-2" key={check.label}>
              <Mark ok={failed.length === 0} />
              {failed.length === 0 ? (
                <span className="text-muted-foreground">{check.label}</span>
              ) : (
                <span className="font-semibold">{failed.map((problem) => problem.message).join(' ')}</span>
              )}
            </li>
          )
        })}
        {others.map((problem) => (
          <li className="flex items-start gap-2" key={problem.code}>
            <Mark ok={false} />
            <span className="font-semibold">{problem.message}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className={eyebrow}>{label}</dt>
      <dd className="text-[15px] leading-snug">{children}</dd>
    </div>
  )
}

type DraftCardProps = {
  draft: QuestDraft
  rules: QuestRules
  world: AdminWorld | undefined
  /** Just created: it rises into place so the eye finds it. */
  fresh: boolean
}

/** One draft: what it proposes, why, what the validator says, and the organizer's two buttons. */
function DraftCard({ draft, rules, world, fresh }: DraftCardProps) {
  const approve = useDecideDraft('approve')
  const reject = useDecideDraft('reject')
  const { content } = draft
  const valid = draft.problems.length === 0
  const busy = approve.isPending || reject.isPending
  const failure = approve.error ?? reject.error
  const objective =
    content.objective.kind === 'Collect'
      ? `Adună ${content.objective.count} × ${draft.resourceName ?? content.objective.resourceKey}`
      : `Fii prezent în zonă (${content.objective.kind})`

  return (
    <article className={`${card} ${fresh ? 'bf-rise ring-2 ring-primary/50' : ''} flex flex-col gap-4 p-5`}>
      <header className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2.5">
          <ScenarioTag id={draft.scenarioId} />
          <h3 className="min-w-0 flex-1 text-xl leading-tight font-extrabold">{content.title}</h3>
          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{clock(draft.createdUtc)}</span>
        </div>
        <p className="text-[13px] font-semibold text-warn">
          Draft din scenariul {draft.scenarioId}, pregătit de echipă, nu generat de AI.
        </p>
      </header>

      <div className="flex flex-col gap-4 sm:flex-row">
        {world && <DraftSketch draft={draft} world={world} />}
        <dl className="grid min-w-0 flex-1 content-start gap-3">
          <Fact label="Personaj">
            <span className="font-bold">{draft.npcName ?? content.npcKey}</span>
            <span className="mt-1 block rounded-xl rounded-tl-sm bg-surface-2 px-3 py-2 text-sm text-muted-foreground">„{content.npcDialogue}”</span>
          </Fact>
          <Fact label="Obiectiv">
            {objective} <span className="text-muted-foreground">· zona {draft.zoneName ?? content.objective.zoneKey}</span>
          </Fact>
          <div className="grid grid-cols-2 gap-3">
            <Fact label="Fereastră">
              <span className="font-mono tabular-nums">
                {clock(content.window.startsUtc)}–{clock(content.window.endsUtc)}
              </span>{' '}
              <span className="text-muted-foreground">({span(content.window.startsUtc, content.window.endsUtc)})</span>
            </Fact>
            <Fact label="Recompensă">
              <span className="font-mono font-bold text-wealth tabular-nums">{formatTokens(content.reward.tokens)}</span>
              {content.reward.prizeKey && (
                <span className="block text-sm text-muted-foreground">+ {draft.rewardPrizeName ?? content.reward.prizeKey} · premiu demo</span>
              )}
            </Fact>
          </div>
        </dl>
      </div>

      <p className="text-sm leading-relaxed text-muted-foreground">
        <span className="font-bold text-foreground">De ce: </span>
        {content.reasoning}
      </p>

      <ValidatorReport draft={draft} rules={rules} />

      {failure && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(failure)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-40"
          disabled={!valid || busy}
          onClick={() => approve.mutate(draft.id)}
          type="button"
        >
          {approve.isPending && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />}
          Aprobă și publică
        </button>
        <button
          className="h-11 rounded-xl border border-input px-5 text-sm font-bold hover:bg-surface-2 disabled:opacity-40"
          disabled={busy}
          onClick={() => reject.mutate(draft.id)}
          type="button"
        >
          Respinge
        </button>
        {!valid && <span className="text-sm text-muted-foreground">Un draft cu reguli încălcate nu se poate publica.</span>}
      </div>
    </article>
  )
}

const SKETCH_W = 220
const SKETCH_H = 170
const SKETCH_PAD = 12

/**
 * A drawn miniature of the festival with what the draft would do: its zone lit up, a dot for each
 * object and one for the character. North is up. It is a sketch for the decision, not the real map.
 */
function DraftSketch({ draft, world }: { draft: QuestDraft; world: AdminWorld }) {
  const { festival, zones, spawns } = world
  const lats = festival.perimeter.map((point) => point.lat)
  const lngs = festival.perimeter.map((point) => point.lng)
  const south = Math.min(...lats)
  const north = Math.max(...lats)
  const west = Math.min(...lngs)
  const east = Math.max(...lngs)
  // A degree of longitude is shorter than a degree of latitude away from the equator.
  const shrink = Math.cos((((south + north) / 2) * Math.PI) / 180)
  const width = Math.max((east - west) * shrink, 1e-9)
  const height = Math.max(north - south, 1e-9)
  const scale = Math.min((SKETCH_W - 2 * SKETCH_PAD) / width, (SKETCH_H - 2 * SKETCH_PAD) / height)
  const offsetX = (SKETCH_W - width * scale) / 2
  const offsetY = (SKETCH_H - height * scale) / 2
  const project = (point: LatLng): [number, number] => [offsetX + (point.lng - west) * shrink * scale, offsetY + (north - point.lat) * scale]
  const path = (points: LatLng[]) => points.map((point) => project(point).map((value) => value.toFixed(1)).join(',')).join(' ')

  const target = zones.find((zone) => zone.key === draft.content.objective.zoneKey)
  const allowed = target !== undefined && target.kind !== 'Forbidden' && target.isActive
  const npc = spawns.find((spawn) => spawn.resourceKey === draft.content.npcKey && spawn.status === 'Published')
  const zoneTone = allowed ? '#cdf551' : '#ff6b6b'

  return (
    <figure className="shrink-0">
      <svg
        aria-label={`Schiță: zona ${draft.zoneName ?? draft.content.objective.zoneKey} și locul obiectelor`}
        className="rounded-xl border border-border"
        height={SKETCH_H}
        role="img"
        viewBox={`0 0 ${SKETCH_W} ${SKETCH_H}`}
        width={SKETCH_W}
      >
        <rect fill="#1b1d24" height={SKETCH_H} width={SKETCH_W} />
        <polygon fill="#262932" points={path(festival.perimeter)} stroke="#ffffff" strokeOpacity="0.25" strokeWidth="1.2" />
        {zones
          .filter((zone) => zone.id !== target?.id)
          .map((zone) => (
            <polygon fill="#ffffff" fillOpacity="0.05" key={zone.id} points={path(zone.polygon)} stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1" />
          ))}
        {target && (
          <polygon
            fill={zoneTone}
            fillOpacity="0.22"
            points={path(target.polygon)}
            stroke={zoneTone}
            strokeDasharray={allowed ? undefined : '5 4'}
            strokeWidth="1.8"
          />
        )}
        {draft.content.objective.positions.map((position, index) => {
          const [x, y] = project(position)
          return <circle cx={x} cy={y} fill="#ffd43b" key={index} r="4.5" stroke="#0c0d11" strokeWidth="1.4" />
        })}
        {npc && <circle cx={project(npc.position)[0]} cy={project(npc.position)[1]} fill="#b197fc" r="5" stroke="#0c0d11" strokeWidth="1.4" />}
      </svg>
      <figcaption className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span aria-hidden className="size-2 rounded-full bg-wealth" /> obiecte
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden className="size-2 rounded-full bg-type-npc" /> personaj
        </span>
        <span className={allowed ? '' : 'font-bold text-destructive'}>{allowed ? 'zonă autorizată' : 'zonă neautorizată'}</span>
      </figcaption>
    </figure>
  )
}

/** A published quest with what participants really did with it, counted by the server. */
function QuestCard({ quest }: { quest: PublishedQuest }) {
  return (
    <li className={`${card} flex flex-col gap-3 p-4`}>
      <div className="flex items-start gap-2.5">
        <ScenarioTag id={quest.scenarioId} />
        <h3 className="min-w-0 flex-1 leading-tight font-extrabold">{quest.title}</h3>
        <span
          className={
            quest.isOpen
              ? 'shrink-0 rounded-full bg-ok/15 px-2.5 py-1 text-[12px] leading-none font-bold text-ok'
              : 'shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-[12px] leading-none font-bold text-muted-foreground'
          }
        >
          {quest.isOpen ? `Deschisă până la ${clock(quest.endsUtc)}` : 'Încheiată'}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {quest.npcName} · {quest.zoneName} · {quest.targetCount} × {quest.resourceName} ·{' '}
        <span className="font-semibold text-wealth">{formatTokens(quest.rewardTokens)}</span>
        {quest.rewardPrizeName ? ` + ${quest.rewardPrizeName}` : ''}
      </p>
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-surface-2 px-3 py-2">
          <dt className={eyebrow}>Au acceptat</dt>
          <dd className="font-mono text-2xl font-bold tabular-nums">{quest.accepted}</dd>
        </div>
        <div className="rounded-xl bg-surface-2 px-3 py-2">
          <dt className={eyebrow}>Au terminat</dt>
          <dd className="font-mono text-2xl font-bold text-ok tabular-nums">{quest.completed}</dd>
        </div>
      </dl>
    </li>
  )
}
