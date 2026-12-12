import { useMemo, useState } from 'react'
import { describeError } from '@/api/client'
import { ActiveSwitch, QuestionForm } from './QuestionForm'
import { optionLetters, useQuestions, useRemoveQuestion, useSetQuestionActive, type Question } from './questions'

type Filter = 'all' | 'active' | 'off'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Toate' },
  { key: 'active', label: 'Active' },
  { key: 'off', label: 'Oprite' },
]

/**
 * The organizer's duel questions: every question with its right answer marked, switched on or off
 * with one tap, edited or removed, and new ones written. One column of cards, so it works on the
 * phone the console is run from. Nothing here is generated: the demo set was prepared before the
 * event from public articles, keeps its sources and says that its facts are still to be checked.
 */
export default function QuestionsPanel() {
  const questions = useQuestions()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Question | 'new' | null>(null)

  const all = questions.data?.questions
  const shown = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('ro')
    return (all ?? []).filter(
      (question) =>
        (filter === 'all' || (filter === 'active') === question.isActive) &&
        (needle === '' || [question.text, ...question.options].some((part) => part.toLocaleLowerCase('ro').includes(needle))),
    )
  }, [all, filter, search])
  const demoCount = all?.filter((question) => question.isDemoSet).length ?? 0
  const tooFew = questions.data !== undefined && questions.data.activeCount < questions.data.minForDuel

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(env(safe-area-inset-bottom)+6rem)] pl-[max(1rem,env(safe-area-inset-left))] md:p-8">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold">Întrebări de duel</h1>
          <p className="mt-1 text-[15px] leading-snug text-muted-foreground">
            Tu scrii întrebările și marchezi răspunsul corect. La un duel, cei doi primesc aceleași întrebări, amestecate; fiecare are voie să greșească de 3 ori.
          </p>
        </div>
        <button
          className="h-12 shrink-0 rounded-2xl bg-primary px-5 text-[16px] font-extrabold text-primary-foreground active:opacity-80"
          onClick={() => setEditing('new')}
          type="button"
        >
          + Adaugă o întrebare
        </button>
      </header>

      {questions.data && (
        <div className="grid grid-cols-2 gap-2.5">
          <Stat label="active, intră în dueluri" tone={tooFew ? 'warn' : 'ok'} value={questions.data.activeCount} />
          <Stat label="în total" value={questions.data.questions.length} />
        </div>
      )}
      {tooFew && (
        <p className="rounded-2xl border border-warn/60 bg-warn/10 p-3 text-[15px] font-semibold text-warn" role="status">
          Un duel are nevoie de cel puțin {questions.data?.minForDuel} întrebări active. Până atunci, festivalierii nu se pot provoca.
        </p>
      )}

      {demoCount > 0 && (
        <p className="rounded-2xl border border-dashed border-input p-3 text-sm leading-snug text-muted-foreground">
          <strong className="font-bold text-warn">Set demo · din surse publice, de verificat de organizator.</strong>{' '}
          {demoCount === 1 ? 'O întrebare a fost pregătită' : `${demoCount}${demoCount % 100 === 0 || demoCount % 100 >= 20 ? ' de' : ''} întrebări au fost pregătite`}{' '}
          dinainte din articole publice, fiecare cu sursa ei. Faptele din ele nu sunt verificate: deschide sursa și corectează ce nu se potrivește. În joc nu
          se generează întrebări; duelul folosește doar lista de aici.
        </p>
      )}

      <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
        <div aria-label="Filtru" className="flex gap-2" role="group">
          {FILTERS.map((item) => (
            <button
              aria-pressed={filter === item.key}
              className={`h-11 flex-1 rounded-full border px-4 text-sm font-bold md:flex-none ${
                filter === item.key ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
              }`}
              key={item.key}
              onClick={() => setFilter(item.key)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          aria-label="Caută în întrebări"
          enterKeyHint="search"
          className="h-11 w-full min-w-0 rounded-full border border-border bg-surface-2 px-4 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary md:flex-1"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Caută în întrebări"
          type="search"
          value={search}
        />
      </div>

      {questions.isPending && <p className="py-6 text-muted-foreground">Se încarcă întrebările…</p>}
      {questions.isError && (
        <p className="py-6 font-semibold text-destructive" role="alert">
          {describeError(questions.error)}
        </p>
      )}
      {all && shown.length === 0 && (
        <p className="rounded-2xl border border-border p-6 text-center text-muted-foreground">
          {all.length === 0 ? 'Nu ai nicio întrebare încă. Adaugă prima.' : 'Nicio întrebare nu se potrivește cu filtrul.'}
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {shown.map((question) => (
          <QuestionCard key={question.id} onEdit={() => setEditing(question)} question={question} />
        ))}
      </ul>

      {editing && <QuestionForm key={editing === 'new' ? 'new' : editing.id} onClose={() => setEditing(null)} question={editing === 'new' ? null : editing} />}
    </section>
  )
}

function Stat({ value, label, tone }: { value: number; label: string; tone?: 'ok' | 'warn' }) {
  return (
    <p className="rounded-2xl border border-border bg-card p-3">
      <span className={`block font-mono text-3xl font-bold tabular-nums ${tone === 'warn' ? 'text-warn' : tone === 'ok' ? 'text-primary' : ''}`}>{value}</span>
      <span className="block text-[13px] font-semibold text-muted-foreground">{label}</span>
    </p>
  )
}

function QuestionCard({ question, onEdit }: { question: Question; onEdit: () => void }) {
  const setActive = useSetQuestionActive()
  const remove = useRemoveQuestion()
  const [confirming, setConfirming] = useState(false)
  const failed = setActive.error ?? remove.error

  return (
    <li className={`rounded-3xl border bg-card p-4 ${question.isActive ? 'border-border' : 'border-dashed border-input opacity-80'}`}>
      <div className="flex items-center justify-between gap-3">
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold tracking-[0.06em] uppercase ${
            question.isDemoSet ? 'bg-warn/15 text-warn' : 'bg-primary/15 text-primary'
          }`}
        >
          {question.isDemoSet ? 'Set demo' : 'Scrisă de tine'}
        </span>
        <ActiveSwitch
          checked={question.isActive}
          compact
          disabled={setActive.isPending}
          label={question.isActive ? 'Activă' : 'Oprită'}
          onChange={(isActive) => setActive.mutate({ questionId: question.id, isActive })}
        />
      </div>

      <h2 className="mt-2.5 text-[17px] leading-snug font-extrabold text-balance">{question.text}</h2>

      <ol className="mt-3 flex flex-col gap-1.5">
        {question.options.map((option, index) => {
          const right = index === question.correctIndex
          return (
            <li
              className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-[15px] ${
                right ? 'border-ok/70 bg-ok/10 font-bold text-foreground' : 'border-transparent bg-surface-2/60 text-muted-foreground'
              }`}
              key={index}
            >
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg font-mono text-[13px] font-extrabold ${right ? 'bg-ok text-[#06210f]' : 'bg-surface-3'}`}>
                {optionLetters[index]}
              </span>
              <span className="min-w-0 flex-1">{option}</span>
              {right && <span className="shrink-0 text-[11px] font-extrabold tracking-[0.06em] text-ok uppercase">Corect</span>}
            </li>
          )
        })}
      </ol>

      {failed && (
        <p className="mt-2 text-sm font-semibold text-destructive" role="alert">
          {describeError(failed)}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {confirming ? (
          <>
            <p className="min-w-0 flex-1 text-sm font-semibold">Ștergi întrebarea de tot?</p>
            <button className="h-11 rounded-xl border border-input px-4 text-sm font-bold" onClick={() => setConfirming(false)} type="button">
              Nu
            </button>
            <button
              className="h-11 rounded-xl bg-destructive px-4 text-sm font-bold text-[#2a0808] disabled:opacity-60"
              disabled={remove.isPending}
              onClick={() => remove.mutate(question.id)}
              type="button"
            >
              Da, șterge
            </button>
          </>
        ) : (
          <>
            <button className="h-11 rounded-xl border border-input px-4 text-sm font-bold" onClick={onEdit} type="button">
              Editează
            </button>
            <button className="h-11 rounded-xl px-3 text-sm font-bold text-muted-foreground" onClick={() => setConfirming(true)} type="button">
              Șterge
            </button>
            {question.sourceUrl && (
              <a
                className="ml-auto flex h-11 min-w-0 items-center rounded-xl px-2 text-sm font-bold text-primary underline-offset-4 active:underline"
                href={question.sourceUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                Sursa ↗
              </a>
            )}
          </>
        )}
      </div>
    </li>
  )
}
