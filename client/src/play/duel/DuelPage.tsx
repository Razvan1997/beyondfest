import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { describeError } from '@/api/client'
import { useGameHub } from '@/api/hub'
import JoinPage from '@/play/JoinPage'
import { useSession } from '@/shared/session'
import { PrimaryButton } from '@/shared/ui'
import { formatTokens } from '@/shared/world'
import { ChallengeCard } from './ChallengeCard'
import {
  duelsKey,
  openedDuel,
  optionLetters,
  refreshPockets,
  seenDuel,
  stakeIsEmpty,
  useAnswer,
  useCurrentDuel,
  useForfeit,
  type Duel,
  type DuelQuestion,
} from './duel'
import { Coin, DrainBar, Fighter, ObjectRow, StakeLine, VersusBadge } from './parts'
import { useMsLeft } from './time'

/**
 * The duel on its own page (/play/duel): the two avatars, what each put at stake, the questions
 * and how it ended. Everything shown comes from the server; leaving the page loses nothing, the
 * duel is found again on return (its clocks keep running meanwhile).
 */
export default function DuelPage() {
  const session = useSession('player')
  return session ? <DuelRoom /> : <JoinPage />
}

function DuelRoom() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const current = useCurrentDuel()
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: duelsKey }), [queryClient])
  const live = useGameHub('player', { duelsChanged: refresh })
  const leave = useCallback(() => void navigate('/play'), [navigate])
  const duel = current.data?.duel ?? null

  // The game screen sends the participant here once per duel; opening the page by hand counts too.
  useEffect(() => {
    if (duel?.status === 'Active') openedDuel.set(duel.id)
  }, [duel?.id, duel?.status])

  let body: ReactNode
  if (!current.data) {
    body = (
      <Centered>
        {current.isError ? (
          <>
            <p className="font-semibold text-destructive" role="alert">
              {describeError(current.error)}
            </p>
            <PrimaryButton className="mt-5" onClick={() => void current.refetch()} type="button">
              Încearcă din nou
            </PrimaryButton>
          </>
        ) : (
          <p className="font-semibold text-muted-foreground">Se încarcă duelul…</p>
        )}
      </Centered>
    )
  } else if (!duel) {
    body = (
      <Centered>
        <h1 className="text-2xl font-extrabold">Niciun duel acum</h1>
        <p className="mt-2 text-muted-foreground">
          Deschide clasamentul, alege un participant și apasă „Provoacă la duel”. Alegi ce pui în joc și ce îi ceri lui să pună.
        </p>
        <PrimaryButton className="mt-6" onClick={leave} type="button">
          Înapoi la joc
        </PrimaryButton>
      </Centered>
    )
  } else if (duel.status === 'Pending') {
    body = (
      <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        <ChallengeCard duel={duel} updatedAt={current.dataUpdatedAt} />
      </div>
    )
  } else if (duel.status === 'Active' || duel.status === 'Finished') {
    body = <Arena duel={duel} key={duel.id} onLeave={leave} updatedAt={current.dataUpdatedAt} />
  } else {
    body = <Closed duel={duel} onLeave={leave} />
  }

  return (
    <main className="bf-duel-arena flex h-dvh flex-col overflow-hidden text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        <button
          aria-label="Înapoi la joc"
          className="flex size-11 items-center justify-center rounded-full border border-border bg-card/80 active:opacity-80"
          onClick={leave}
          type="button"
        >
          <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="20">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <p className="flex-1 text-center text-[13px] font-extrabold tracking-[0.18em] uppercase">Duel</p>
        <span className="flex h-11 min-w-11 items-center justify-end text-[11px] font-bold text-muted-foreground">
          {live === 'offline' && 'Fără legătură live'}
        </span>
      </header>
      {body}
    </main>
  )
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-6 text-center">{children}</div>
}

/** A challenge that was never played: refused, withdrawn or left unanswered. Nothing moved. */
function Closed({ duel, onLeave }: { duel: Duel; onLeave: () => void }) {
  const name = duel.opponent.player.nickname
  const text =
    duel.status === 'Declined'
      ? duel.iAmChallenger
        ? `${name} a refuzat duelul.`
        : 'Ai refuzat duelul.'
      : duel.status === 'Cancelled'
        ? duel.iAmChallenger
          ? 'Ai retras provocarea.'
          : `${name} a retras provocarea.`
        : 'Provocarea a expirat fără răspuns.'
  useEffect(() => seenDuel.set(duel.id), [duel.id])
  return (
    <Centered>
      <h1 className="text-2xl font-extrabold text-balance">{text}</h1>
      <p className="mt-2 text-muted-foreground">
        {stakeIsEmpty(duel.me.stake) && stakeIsEmpty(duel.opponent.stake) ? 'Nu era nimic în joc.' : 'Tot ce era pus în joc s-a întors la fiecare.'}
      </p>
      <PrimaryButton className="mt-6" onClick={onLeave} type="button">
        Înapoi la joc
      </PrimaryButton>
    </Centered>
  )
}

/** The question on screen while its verdict is shown: it stays until the next one opens. */
type Held = { question: DuelQuestion; chosen: number | null; correct: boolean; timedOut: boolean; ms: number }

/** How long a verdict stays: until the server opens the next question, within what feels right. */
function holdFor(duel: Duel): number {
  if (duel.status === 'Finished') return 1500
  return Math.max(1200, Math.min(2600, (duel.nextQuestionInMs ?? 0) + 80))
}

function Arena({ duel, updatedAt, onLeave }: { duel: Duel; updatedAt: number; onLeave: () => void }) {
  const queryClient = useQueryClient()
  const answer = useAnswer()
  const forfeit = useForfeit()
  const [held, setHeld] = useState<Held | null>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const [givingUp, setGivingUp] = useState(false)

  const open = duel.question
  const question = held?.question ?? open
  const playing = duel.status === 'Active'
  const deadline = open && !held ? updatedAt + open.msLeft : null
  const msLeft = useMsLeft(deadline)
  const nextAt = playing && !open && duel.nextQuestionInMs !== null ? updatedAt + duel.nextQuestionInMs : null
  const msToNext = useMsLeft(held ? null : nextAt)

  // The time ran out with nothing chosen: say so, and let the server count it.
  useEffect(() => {
    if (!open || held || choice !== null || deadline === null) return
    const id = window.setTimeout(
      () => setHeld({ question: open, chosen: null, correct: false, timedOut: true, ms: 1900 }),
      Math.max(0, deadline - Date.now()),
    )
    return () => window.clearTimeout(id)
  }, [open, held, choice, deadline])

  // A verdict stays for a moment; then the duel is read again and the next question takes its place.
  useEffect(() => {
    if (!held) return
    const id = window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: duelsKey }).finally(() => {
        setHeld(null)
        setChoice(null)
      })
    }, held.ms)
    return () => window.clearTimeout(id)
  }, [held, queryClient])

  // Between two questions (or before the first): read again when the next one opens.
  useEffect(() => {
    if (held || nextAt === null) return
    const id = window.setTimeout(() => void queryClient.invalidateQueries({ queryKey: duelsKey }), Math.max(0, nextAt + 80 - Date.now()))
    return () => window.clearTimeout(id)
  }, [held, nextAt, queryClient])

  const pick = (optionIndex: number) => {
    if (!open || held || choice !== null) return
    setChoice(optionIndex)
    answer.mutate(
      { duelId: duel.id, questionIndex: open.index, optionIndex },
      {
        onSuccess: (result) =>
          setHeld({ question: open, chosen: result.timedOut ? null : optionIndex, correct: result.correct, timedOut: result.timedOut, ms: holdFor(result.duel) }),
        onError: () => setChoice(null),
      },
    )
  }

  if (duel.status === 'Finished' && !held) return <Result duel={duel} onLeave={onLeave} />

  const them = duel.opponent
  const theirProgress = them.isOut
    ? 'a ieșit din joc'
    : them.answered >= duel.questionCount
      ? 'a terminat întrebările'
      : `la întrebarea ${them.answered + 1}`
  const reveal = held ? duel.review.find((review) => review.index === held.question.index)?.correctIndex : undefined
  const seconds = Math.ceil(msLeft / 1000)
  const low = deadline !== null && msLeft <= 5000

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <section aria-label="Jucătorii" className="flex items-start gap-1 pt-1">
        <Fighter max={duel.maxMistakes} side={duel.me} size={54} who="me">
          <StakeLine className="justify-center" stake={duel.me.stake} />
        </Fighter>
        <VersusBadge className="mt-4" />
        <Fighter max={duel.maxMistakes} side={them} size={54} who="them">
          <StakeLine className="justify-center" stake={them.stake} />
        </Fighter>
      </section>
      <p aria-live="polite" className="mt-2 text-center text-[13px] font-semibold text-muted-foreground">
        {them.player.nickname}: {theirProgress}
      </p>

      {question ? (
        <section aria-label={`Întrebarea ${question.index + 1}`} className="mt-3 flex flex-1 flex-col">
          <div className="flex items-center gap-3">
            <span className="text-[12px] font-extrabold tracking-[0.1em] text-primary uppercase">Întrebarea {question.index + 1}</span>
            <div className="bf-duel-timer flex-1" data-low={low} data-stopped={held !== null || choice !== null}>
              <DrainBar
                className="bf-duel-timer-fill block"
                fromFraction={(open?.msLeft ?? 0) / question.msTotal}
                key={`${question.index}-${updatedAt}`}
                ms={open?.msLeft ?? 0}
              />
            </div>
            <span className="bf-duel-seconds w-7 text-right font-mono text-lg font-bold tabular-nums" data-low={low && !held && choice === null}>
              {held ? '' : seconds}
            </span>
          </div>

          <div className="bf-duel-question mt-3" key={question.index}>
            <h1 className="rounded-3xl border border-border bg-card p-4 text-[19px] leading-snug font-extrabold text-balance shadow-xl">
              {question.text}
            </h1>
            <div className="mt-3 flex flex-col gap-2.5">
              {question.options.map((option, index) => {
                const state = held
                  ? index === held.chosen
                    ? held.correct
                      ? 'right'
                      : 'wrong'
                    : reveal === index
                      ? 'right'
                      : 'dim'
                  : choice === null
                    ? undefined
                    : index === choice
                      ? 'chosen'
                      : 'dim'
                return (
                  <button
                    className="bf-duel-option"
                    data-state={state}
                    disabled={held !== null || choice !== null || !open}
                    key={index}
                    onClick={() => pick(index)}
                    type="button"
                  >
                    <span className="bf-duel-letter">{optionLetters[index]}</span>
                    <span className="min-w-0 flex-1">{option}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <p aria-live="assertive" className="mt-3 min-h-11 text-center text-[15px] font-bold">
            {held ? (
              <span className="bf-duel-verdict block" key="verdict">
                {held.timedOut ? (
                  <span className="text-destructive">Timpul a expirat · se pune ca greșeală</span>
                ) : held.correct ? (
                  <span className="text-ok">Corect!</span>
                ) : (
                  <>
                    <span className="text-destructive">Greșit.</span>{' '}
                    <span className="font-semibold text-muted-foreground">
                      {reveal === undefined
                        ? `Răspunsul corect apare după ce răspunde și ${them.player.nickname}.`
                        : `Corect era ${optionLetters[reveal]}.`}
                    </span>
                  </>
                )}
              </span>
            ) : answer.isError ? (
              <span className="text-destructive">{describeError(answer.error)}</span>
            ) : choice !== null ? (
              <span className="font-semibold text-muted-foreground">Se trimite…</span>
            ) : null}
          </p>
        </section>
      ) : (
        <section className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
          {duel.waitingForOpponent ? (
            <>
              <h1 className="text-2xl font-extrabold">Ai răspuns la toate întrebările</h1>
              <p className="text-muted-foreground">Aștepți ca {them.player.nickname} să termine. Cine are mai puține greșeli câștigă.</p>
              <Dots />
            </>
          ) : duel.me.answered === 0 && nextAt !== null ? (
            <>
              <p className="text-[13px] font-extrabold tracking-[0.14em] text-primary uppercase">Pregătește-te</p>
              <span className="bf-duel-ready font-mono text-8xl font-black tabular-nums" key={Math.ceil(msToNext / 1000)}>
                {Math.max(1, Math.ceil(msToNext / 1000))}
              </span>
              <p className="max-w-xs text-sm text-muted-foreground">Ai {Math.round((duel.question?.msTotal ?? 20_000) / 1000)} de secunde pentru fiecare întrebare.</p>
            </>
          ) : (
            <>
              <p className="font-semibold text-muted-foreground">Urmează întrebarea</p>
              <Dots />
            </>
          )}
        </section>
      )}

      {playing && (
        <div className="mt-auto pt-2">
          {forfeit.isError && (
            <p className="mb-2 text-center text-sm font-semibold text-destructive" role="alert">
              {describeError(forfeit.error)}
            </p>
          )}
          {givingUp ? (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-2">
              <p className="min-w-0 flex-1 pl-2 text-sm font-semibold">Renunți? Pierzi duelul și ce ai pus în joc.</p>
              <button className="h-11 rounded-xl border border-input px-4 text-sm font-bold" onClick={() => setGivingUp(false)} type="button">
                Nu
              </button>
              <button
                className="h-11 rounded-xl bg-destructive px-4 text-sm font-bold text-[#2a0808] disabled:opacity-60"
                disabled={forfeit.isPending}
                onClick={() => forfeit.mutate(duel.id)}
                type="button"
              >
                Da, renunț
              </button>
            </div>
          ) : (
            <button className="mx-auto block h-11 px-4 text-sm font-bold text-muted-foreground underline-offset-4 active:underline" onClick={() => setGivingUp(true)} type="button">
              Renunț la duel
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Dots() {
  return (
    <span aria-hidden className="bf-duel-dots text-primary">
      <span />
      <span />
      <span />
    </span>
  )
}

/** How the duel ended, in words, from the numbers the server gave. */
function howItEnded(duel: Duel): string {
  const name = duel.opponent.player.nickname
  const max = duel.maxMistakes
  if (duel.outcome === 'Draw') {
    return duel.me.isOut ? 'Amândoi ați rămas fără timp în aceeași clipă.' : `S-au terminat întrebările: câte ${duel.me.mistakes} greșeli fiecare.`
  }
  if (duel.outcome === 'Won') {
    if (duel.opponent.isOut) return duel.opponent.mistakes >= max ? `${name} a greșit de ${max} ori.` : `${name} a renunțat.`
    return `S-au terminat întrebările: ${duel.me.mistakes} greșeli la tine, ${duel.opponent.mistakes} la ${name}.`
  }
  if (duel.me.isOut) return duel.me.mistakes >= max ? `Ai greșit de ${max} ori.` : 'Ai renunțat.'
  return `S-au terminat întrebările: ${duel.me.mistakes} greșeli la tine, ${duel.opponent.mistakes} la ${name}.`
}

function Result({ duel, onLeave }: { duel: Duel; onLeave: () => void }) {
  const queryClient = useQueryClient()
  const won = duel.outcome === 'Won'
  const lost = duel.outcome === 'Lost'
  const friendly = stakeIsEmpty(duel.me.stake) && stakeIsEmpty(duel.opponent.stake)
  const moved = won ? duel.opponent.stake : lost ? duel.me.stake : null
  const unit = moved ? formatTokens(moved.tokens).replace(/^[\d.\s]+/, '') : ''

  // Tokens and objects changed hands: whatever shows them is read again. And this ending was seen.
  useEffect(() => {
    seenDuel.set(duel.id)
    refreshPockets(queryClient)
  }, [duel.id, queryClient])

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="relative pt-6 text-center">
        {won && (
          <span aria-hidden className="bf-duel-burst">
            {Array.from({ length: 16 }, (_, index) => (
              <i key={index} style={{ '--bf-duel-angle': `${index * 22.5}deg`, '--bf-duel-reach': `${90 + (index % 4) * 26}px` } as CSSProperties} />
            ))}
          </span>
        )}
        <h1 className={`bf-duel-title text-[44px] leading-none font-black ${won ? 'bf-duel-won' : lost ? 'bf-duel-lost' : ''}`}>
          {won ? 'Ai câștigat!' : lost ? 'Ai pierdut' : 'Egalitate'}
        </h1>
        <p className="mt-2 font-semibold text-muted-foreground">{howItEnded(duel)}</p>
      </div>

      <section aria-label="Scor" className="mt-5 flex items-start gap-1">
        <Fighter max={duel.maxMistakes} side={duel.me} size={54} who="me" />
        <VersusBadge className="mt-4" />
        <Fighter max={duel.maxMistakes} side={duel.opponent} size={54} who="them" />
      </section>

      <section className="mt-5 rounded-3xl border border-border bg-card p-4">
        {friendly ? (
          <p className="text-center font-semibold text-muted-foreground">Duel amical: nu s-a pus nimic în joc.</p>
        ) : moved === null ? (
          <>
            <h2 className="text-lg font-extrabold">Mizele s-au întors</h2>
            <p className="mt-1 text-sm text-muted-foreground">Fiecare își păstrează jetoanele și obiectele puse în joc.</p>
          </>
        ) : (
          <>
            <h2 className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{won ? 'Ai câștigat' : 'Ai pierdut'}</h2>
            {stakeIsEmpty(moved) && (
              <p className="mt-1 font-semibold text-muted-foreground">
                {won ? `${duel.opponent.player.nickname} nu a pus nimic în joc.` : 'Nu ai pus nimic în joc.'}
              </p>
            )}
            {moved.tokens > 0 && (
              <p
                aria-label={`${won ? 'plus' : 'minus'} ${formatTokens(moved.tokens)}`}
                className={`mt-1 flex items-center gap-2 font-mono text-4xl font-black tabular-nums ${won ? 'text-wealth' : 'text-destructive'}`}
              >
                <Coin size={30} />
                <span aria-hidden>
                  {won ? '+' : '−'}
                  <span className="bf-duel-count" style={{ '--bf-duel-to': moved.tokens } as CSSProperties} />
                </span>
                <span aria-hidden className="font-sans text-lg font-bold">
                  {unit}
                </span>
              </p>
            )}
            {moved.objects.length > 0 && (
              <ul className="mt-3 flex flex-col gap-2">
                {moved.objects.map((object) => (
                  <ObjectRow className="bf-duel-prize rounded-2xl border border-dashed border-input p-2" key={object.prizeId} object={object} />
                ))}
              </ul>
            )}
            {won && !stakeIsEmpty(duel.me.stake) && <p className="mt-3 text-sm text-muted-foreground">Ce ai pus tu în joc s-a întors la tine.</p>}
            {lost && moved.objects.length > 0 && (
              <p className="mt-3 text-sm text-muted-foreground">Obiectele sunt acum în inventarul lui {duel.opponent.player.nickname}.</p>
            )}
          </>
        )}
      </section>

      {duel.review.length > 0 && (
        <details className="mt-3 rounded-3xl border border-border bg-card">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-[15px] font-bold">Întrebările tale și răspunsurile corecte ({duel.review.length})</summary>
          <ol className="flex flex-col gap-4 px-4 pb-4">
            {duel.review.map((review) => (
              <li key={review.index}>
                <p className="text-[15px] leading-snug font-bold">
                  {review.index + 1}. {review.text}
                </p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {review.options.map((option, index) => {
                    const right = index === review.correctIndex
                    const mine = index === review.myChoice
                    return (
                      <li
                        className={`flex items-baseline gap-2 text-sm ${right ? 'font-bold text-ok' : mine ? 'font-bold text-destructive' : 'text-muted-foreground'}`}
                        key={index}
                      >
                        <span className="font-mono">{optionLetters[index]}</span>
                        <span className="min-w-0 flex-1">{option}</span>
                        {mine && <span className="shrink-0 text-[11px] tracking-[0.06em] uppercase">{right ? 'al tău · corect' : 'al tău'}</span>}
                      </li>
                    )
                  })}
                </ul>
                {review.myChoice === null && <p className="mt-1 text-[12px] font-semibold text-destructive">Nu ai răspuns la timp.</p>}
              </li>
            ))}
          </ol>
        </details>
      )}

      <div className="mt-auto pt-5">
        <PrimaryButton onClick={onLeave} type="button">
          Înapoi la joc
        </PrimaryButton>
      </div>
    </div>
  )
}
