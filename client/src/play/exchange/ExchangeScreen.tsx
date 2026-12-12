import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { describeError } from '@/api/client'
import { cn } from '@/lib/utils'
import {
  formatCode,
  formatHour,
  formatPieces,
  useCancelExchange,
  useCreateExchange,
  useExchange,
  type Exchange,
  type ExchangeLine,
  type ExchangeOffer,
  type ExchangeState,
} from '@/play/exchange/exchange'
import { PrizeArt } from '@/play/exchange/PrizeArt'
import { QrCode } from '@/play/exchange/QrCode'
import { inventoryKey, leaderboardKey, type OwnedPrize } from '@/play/game'
import { PrimaryButton } from '@/shared/ui'
import { formatTokens } from '@/shared/world'
import '@/play/exchange/exchange.css'

/**
 * The exchange whose end the participant has not seen yet. It outlives the screen, so the
 * "Ridicat!" moment still shows when the stand confirms while the screen was closed. It is also
 * kept for the browser tab, because a phone reloads a page it had put to sleep in the queue.
 */
const WATCHED_KEY = 'bf.exchange.watched'

function readWatched(): string | null {
  try {
    return sessionStorage.getItem(WATCHED_KEY)
  } catch {
    return null
  }
}

let watchedExchangeId: string | null = readWatched()

function watch(exchangeId: string | null) {
  watchedExchangeId = exchangeId
  try {
    if (exchangeId) sessionStorage.setItem(WATCHED_KEY, exchangeId)
    else sessionStorage.removeItem(WATCHED_KEY)
  } catch {
    // No storage (private mode): the moment is simply not kept across a reload.
  }
}

const place = (index: number) => ({ '--i': index }) as CSSProperties

/**
 * "Premii": what tokens can be exchanged for, the participant's objects, and the code shown at
 * the prize stand. The server decides costs, totals and whether there are enough tokens; this
 * screen only sends what was picked and shows what the server answers.
 */
export default function ExchangeScreen({ onClose }: { onClose: () => void }) {
  const exchange = useExchange()
  const queryClient = useQueryClient()
  const [, setSeen] = useState(0)
  const state = exchange.data

  const pending = state?.pending ?? null
  useEffect(() => {
    if (pending) watch(pending.id)
  }, [pending])

  // The stand decided: the exchange left "waiting" and is in the history as handed over or refused.
  const outcome =
    state && !pending
      ? (state.history.find((past) => past.id === watchedExchangeId && (past.status === 'Confirmed' || past.status === 'Rejected')) ?? null)
      : null
  const outcomeId = outcome?.id ?? null
  useEffect(() => {
    // The tokens left the inventory (or came back): the token chip and the ranking are read again.
    if (!outcomeId) return
    void queryClient.invalidateQueries({ queryKey: inventoryKey })
    void queryClient.invalidateQueries({ queryKey: leaderboardKey })
  }, [outcomeId, queryClient])

  const forget = () => {
    watch(null)
    setSeen((count) => count + 1)
  }

  return (
    <div aria-label="Premii" aria-modal className="fixed inset-0 z-[1900] flex items-end justify-center bg-black/60" role="dialog">
      <button aria-label="Închide" className="absolute inset-0 cursor-default" onClick={onClose} type="button" />
      <div className="bf-rise bf-exchange-sheet relative flex w-full max-w-md flex-col rounded-t-3xl border border-b-0 border-border bg-card">
        <header className="flex items-center gap-3 px-4 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl leading-tight font-extrabold">Premii</h2>
            <p className="truncate text-[13px] text-muted-foreground">Jetoane pe premii, la stand</p>
          </div>
          {state && <Balance free={state.freeTokens} held={state.heldTokens} />}
          <button
            aria-label="Închide"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground"
            onClick={onClose}
            type="button"
          >
            <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 24 24" width="18">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        {exchange.isPending && <p className="px-4 py-10 text-center text-sm text-muted-foreground">Se încarcă premiile…</p>}
        {exchange.isError && !state && (
          <div className="flex flex-col gap-3 px-4 py-8">
            <p className="text-sm text-destructive" role="alert">
              {describeError(exchange.error)}
            </p>
            <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={() => void exchange.refetch()} type="button">
              Încearcă din nou
            </button>
          </div>
        )}

        {state && pending && <WaitingView exchange={pending} key={pending.id} onGivenUp={forget} />}
        {state && !pending && outcome && <OutcomeView exchange={outcome} freeTokens={state.freeTokens} onDone={forget} />}
        {state && !pending && !outcome && <PickView state={state} />}
      </div>
    </div>
  )
}

/** The tokens that can be spent now, in gold, and the ones set aside. */
function Balance({ free, held }: { free: number; held: number }) {
  return (
    <div className="flex shrink-0 flex-col items-end">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-4 rounded-full bg-wealth shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]" />
        <span className="bf-exchange-bump font-mono text-xl leading-none font-bold text-wealth tabular-nums" key={free}>
          {free}
        </span>
        <span className="text-[12px] font-semibold text-muted-foreground">libere</span>
      </span>
      {held > 0 && <span className="mt-1 text-[11px] font-semibold text-muted-foreground">+ {held} puse deoparte</span>}
    </div>
  )
}

function DemoTag({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex h-[18px] items-center rounded-full border border-warn/60 px-1.5 text-[10px] font-bold tracking-wide text-warn uppercase', className)}>
      premiu demo
    </span>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">{children}</h3>
}

// ---------------------------------------------------------------- choosing

function PickView({ state }: { state: ExchangeState }) {
  const create = useCreateExchange()
  const [picks, setPicks] = useState<Record<string, number>>({})
  const [objects, setObjects] = useState<string[]>([])
  const { maxQuantity, maxLines } = state.limits

  // What is still true of the selection now that the ladder may have been read again.
  const chosen = state.offers
    .map((offer) => ({ offer, quantity: Math.max(0, Math.min(picks[offer.id] ?? 0, offer.left, maxQuantity)) }))
    .filter((pick) => pick.quantity > 0)
  const chosenObjects = state.prizes.filter((prize) => !prize.onHold && objects.includes(prize.id))
  const total = chosen.reduce((sum, pick) => sum + pick.offer.costTokens * pick.quantity, 0)
  const pieces = chosen.reduce((sum, pick) => sum + pick.quantity, 0) + chosenObjects.length
  const lines = chosen.length + chosenObjects.length
  const freeAfter = state.freeTokens - total
  const quantityOf = (offerId: string) => chosen.find((pick) => pick.offer.id === offerId)?.quantity ?? 0

  const setQuantity = (offer: ExchangeOffer, quantity: number) => {
    create.reset()
    setPicks((current) => ({ ...current, [offer.id]: Math.max(0, quantity) }))
  }
  const toggleObject = (prize: OwnedPrize) => {
    create.reset()
    setObjects((current) => (current.includes(prize.id) ? current.filter((id) => id !== prize.id) : [...current, prize.id]))
  }

  const nothingToShow = state.offers.length === 0 && state.prizes.length === 0
  const decided = state.history.filter((past) => past.status === 'Confirmed').slice(0, 3)

  return (
    <>
      <div className="bf-exchange-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {nothingToShow && (
          <p className="rounded-2xl bg-background px-4 py-6 text-center text-sm text-muted-foreground">
            Organizatorul nu a pus încă premii. Strânge jetoane până atunci.
          </p>
        )}

        {state.offers.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <SectionTitle>Scara premiilor · {state.offers.length}</SectionTitle>
            <ul className="flex flex-col gap-2.5">
              {state.offers.map((offer, index) => (
                <OfferStep
                  canAddLine={lines < maxLines}
                  freeAfter={freeAfter}
                  freeTokens={state.freeTokens}
                  index={index}
                  key={offer.id}
                  maxQuantity={maxQuantity}
                  offer={offer}
                  onChange={(quantity) => setQuantity(offer, quantity)}
                  quantity={quantityOf(offer.id)}
                />
              ))}
            </ul>
            {state.freeTokens === 0 && (
              <p className="text-[13px] text-muted-foreground">Deschide cufere și câștigă dueluri ca să strângi jetoane.</p>
            )}
          </section>
        )}

        {state.prizes.length > 0 && (
          <section className="mt-5 flex flex-col gap-2.5">
            <SectionTitle>Obiectele tale · {state.prizes.length}</SectionTitle>
            <p className="-mt-1 text-[13px] text-muted-foreground">Le-ai câștigat în joc. Le ridici de la stand, fără jetoane.</p>
            <ul className="flex flex-col gap-2">
              {state.prizes.map((prize, index) => (
                <ObjectRow
                  canAddLine={lines < maxLines}
                  index={state.offers.length + index}
                  key={prize.id}
                  onToggle={() => toggleObject(prize)}
                  picked={chosenObjects.some((chosenPrize) => chosenPrize.id === prize.id)}
                  prize={prize}
                />
              ))}
            </ul>
          </section>
        )}

        {decided.length > 0 && (
          <section className="mt-5 flex flex-col gap-2">
            <SectionTitle>Ridicate de la stand</SectionTitle>
            <ul className="flex flex-col gap-1.5">
              {decided.map((past) => (
                <li className="flex items-center gap-2 rounded-xl bg-background px-3 py-2 text-[13px]" key={past.id}>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{past.lines.map(lineLabel).join(', ')}</span>
                  <span className="shrink-0 font-mono font-bold text-muted-foreground tabular-nums">
                    {past.totalTokens > 0 ? `−${past.totalTokens}` : '0'}
                  </span>
                  {past.decidedUtc && <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{formatHour(past.decidedUtc)}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {!nothingToShow && (
          <p className="mt-5 text-[12px] leading-snug text-muted-foreground">
            Premiile sunt demo: fictive, fără valoare reală. Jetoanele date pe premii pleacă din averea ta.
          </p>
        )}
      </div>

      {!nothingToShow && (
        <footer className="border-t border-border bg-card px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold">{pieces === 0 ? 'Nimic ales încă' : formatPieces(pieces)}</span>
            <span className="bf-exchange-bump font-mono text-2xl font-bold text-wealth tabular-nums" key={total}>
              {formatTokens(total)}
            </span>
          </div>
          <p className={cn('mt-0.5 text-[13px]', freeAfter < 0 ? 'text-destructive' : 'text-muted-foreground')}>
            {freeAfter < 0
              ? `Îți lipsesc ${formatTokens(-freeAfter)}. Scoate ceva din selecție.`
              : pieces === 0
                ? 'Alege premiile, apoi primești un cod de arătat la stand.'
                : `Îți rămân ${formatTokens(freeAfter)} libere. Jetoanele se pun deoparte până la predare.`}
          </p>
          {create.isError && (
            <p className="mt-2 text-sm text-destructive" role="alert">
              {describeError(create.error)}
            </p>
          )}
          <PrimaryButton
            busy={create.isPending}
            className="mt-3"
            disabled={lines === 0 || freeAfter < 0}
            onClick={() =>
              create.mutate({
                offers: chosen.map((pick) => ({ offerId: pick.offer.id, quantity: pick.quantity })),
                prizeGrantIds: chosenObjects.map((prize) => prize.id),
              })
            }
            type="button"
          >
            Generează codul
          </PrimaryButton>
        </footer>
      )}
    </>
  )
}

/** One step of the ladder: the prize, its cost, how far the free tokens reach, and how many to take. */
function OfferStep({
  offer,
  index,
  quantity,
  freeTokens,
  freeAfter,
  canAddLine,
  maxQuantity,
  onChange,
}: {
  offer: ExchangeOffer
  index: number
  quantity: number
  freeTokens: number
  freeAfter: number
  canAddLine: boolean
  maxQuantity: number
  onChange: (quantity: number) => void
}) {
  const soldOut = offer.left <= 0
  const reached = freeTokens >= offer.costTokens
  const canAdd = !soldOut && freeAfter >= offer.costTokens && quantity < Math.min(offer.left, maxQuantity) && (quantity > 0 || canAddLine)
  const share = Math.max(0, Math.min(1, freeTokens / offer.costTokens))

  const caption = soldOut
    ? 'Stoc epuizat'
    : quantity > 0
      ? `Ales: ${quantity} · ${formatTokens(quantity * offer.costTokens)}`
      : !reached
        ? `Îți mai trebuie ${formatTokens(offer.costTokens - freeTokens)}`
        : freeAfter < offer.costTokens
          ? `Îți mai trebuie ${formatTokens(offer.costTokens - freeAfter)} pe lângă ce ai ales`
          : offer.left <= 5
            ? `Îl poți lua acum · au mai rămas ${offer.left}`
            : 'Îl poți lua acum'

  return (
    <li className={cn('bf-exchange-step bf-exchange-in', reached && !soldOut && 'bf-exchange-step-reached')} style={place(index)}>
      <span aria-hidden className="bf-exchange-node">
        {reached && !soldOut && (
          <svg fill="none" height="11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.4" viewBox="0 0 24 24" width="11">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <div
        className={cn(
          'flex items-center gap-3 rounded-2xl border border-border bg-background p-2.5 transition-[border-color,box-shadow,opacity]',
          quantity > 0 && 'bf-exchange-picked',
          soldOut && 'opacity-55',
        )}
      >
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-surface-2">
          <PrizeArt pictureKey={offer.pictureKey} size={44} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate leading-tight font-bold">{offer.name}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-3 rounded-full bg-wealth shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]" />
              <span className="font-mono text-sm font-bold text-wealth tabular-nums">{offer.costTokens}</span>
            </span>
            {offer.isDemo && <DemoTag />}
          </p>
          <div aria-hidden className="bf-exchange-bar mt-1.5">
            <span style={{ ...place(index), width: `${share * 100}%` }} />
          </div>
          <p className={cn('mt-1 text-[12px] leading-snug', quantity > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{caption}</p>
        </div>
        <Stepper canAdd={canAdd} name={offer.name} onChange={onChange} quantity={quantity} />
      </div>
    </li>
  )
}

function Stepper({ quantity, canAdd, name, onChange }: { quantity: number; canAdd: boolean; name: string; onChange: (quantity: number) => void }) {
  const add = (
    <button
      aria-label={`Adaugă: ${name}`}
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-full text-xl font-bold transition-transform active:scale-90',
        canAdd ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground/50',
      )}
      disabled={!canAdd}
      onClick={() => onChange(quantity + 1)}
      type="button"
    >
      <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.8" viewBox="0 0 24 24" width="18">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  )
  if (quantity === 0) return add

  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      {add}
      <span className="bf-exchange-bump font-mono text-base leading-none font-bold tabular-nums" key={quantity}>
        {quantity}
      </span>
      <button
        aria-label={`Scoate: ${name}`}
        className="flex size-11 items-center justify-center rounded-full bg-surface-2 text-foreground transition-transform active:scale-90"
        onClick={() => onChange(quantity - 1)}
        type="button"
      >
        <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.8" viewBox="0 0 24 24" width="18">
          <path d="M5 12h14" />
        </svg>
      </button>
    </div>
  )
}

/** An object the participant already holds: it can be added to the exchange unless it is staked in a duel. */
function ObjectRow({
  prize,
  index,
  picked,
  canAddLine,
  onToggle,
}: {
  prize: OwnedPrize
  index: number
  picked: boolean
  canAddLine: boolean
  onToggle: () => void
}) {
  const locked = prize.onHold || (!picked && !canAddLine)
  return (
    <li className="bf-exchange-in" style={place(index)}>
      <button
        aria-pressed={picked}
        className={cn(
          'flex w-full items-center gap-3 rounded-2xl border border-dashed border-input p-2.5 text-left transition-[border-color,box-shadow,opacity]',
          picked && 'bf-exchange-picked border-solid',
          prize.onHold && 'opacity-60',
        )}
        disabled={locked}
        onClick={onToggle}
        type="button"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2">
          <PrizeArt pictureKey={prize.assetKey} size={36} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{prize.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[13px] text-muted-foreground">{prize.sponsor}</span>
            {prize.isDemo && <DemoTag />}
          </span>
        </span>
        {prize.onHold ? (
          <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-bold text-muted-foreground">în duel</span>
        ) : (
          <span
            aria-hidden
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-full border-2',
              picked ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-transparent',
            )}
          >
            <svg fill="none" height="16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" viewBox="0 0 24 24" width="16">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
      </button>
    </li>
  )
}

// ---------------------------------------------------------------- waiting at the stand

const lineLabel = (line: ExchangeLine) => (line.quantity > 1 ? `${line.name} ×${line.quantity}` : line.name)

/** What an exchange holds, line by line, with the total the server computed. */
function Lines({ exchange, note }: { exchange: Exchange; note?: string }) {
  return (
    <div className="rounded-2xl bg-background p-3">
      <ul className="flex flex-col gap-2">
        {exchange.lines.map((line, index) => (
          <li className="bf-exchange-in flex items-center gap-3" key={line.offerId ?? line.prizeGrantId ?? index} style={place(index + 4)}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2">
              <PrizeArt pictureKey={line.pictureKey} size={30} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{lineLabel(line)}</span>
              <span className="flex items-center gap-2">
                {line.prizeGrantId && <span className="text-[12px] text-muted-foreground">obiectul tău</span>}
                {line.isDemo && <DemoTag />}
              </span>
            </span>
            <span className="shrink-0 font-mono text-sm font-bold text-wealth tabular-nums">
              {line.unitCost > 0 ? line.unitCost * line.quantity : '—'}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-border pt-2.5">
        <span className="min-w-0 text-[13px] leading-snug text-muted-foreground">{note ?? 'Total'}</span>
        <span className="shrink-0 font-mono text-xl font-bold whitespace-nowrap text-wealth tabular-nums">{formatTokens(exchange.totalTokens)}</span>
      </p>
    </div>
  )
}

/**
 * Keeps the screen from dimming while the code is shown, in browsers that have a screen wake lock.
 * Where they do not, nothing happens: the hint under the code asks the participant to do it.
 */
function useScreenAwake() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let stopped = false
    let lock: WakeLockSentinel | null = null
    const hold = () => {
      if (stopped || document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((next) => {
          if (stopped) void next.release().catch(() => undefined)
          else lock = next
        })
        .catch(() => undefined)
    }

    hold()
    // The browser drops the lock when the page is hidden; it is asked for again on the way back.
    document.addEventListener('visibilitychange', hold)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release().catch(() => undefined)
    }
  }, [])
}

function WaitingView({ exchange, onGivenUp }: { exchange: Exchange; onGivenUp: () => void }) {
  const cancel = useCancelExchange()
  const [asking, setAsking] = useState(false)
  const letters = formatCode(exchange.code).split('')
  useScreenAwake()

  return (
    <div className="bf-exchange-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col items-center gap-4 pt-1">
        <p className="text-center text-lg leading-tight font-extrabold">Arată-l la standul de premii</p>
        {/* As wide as the phone allows: the stand reads it from arm's length. The white card continues the code's margin. */}
        <div className="bf-exchange-code w-[min(100%,20rem)] p-4">
          <QrCode className="block h-auto w-full" quiet={2} value={exchange.code} />
        </div>
        <p aria-label={`Codul tău: ${exchange.code.split('').join(' ')}`} className="font-mono text-[40px] leading-none font-bold tracking-[0.12em]">
          {letters.map((letter, index) => (
            <span aria-hidden className={cn('bf-exchange-letter', letter === ' ' && 'w-4')} key={index} style={place(index)}>
              {letter}
            </span>
          ))}
        </p>
        <p className="flex items-center gap-2.5 text-[13px] leading-snug text-muted-foreground">
          <span aria-hidden className="bf-exchange-wait">
            <span />
            <span />
            <span />
          </span>
          Așteaptă standul. Ecranul se schimbă singur când primești premiile.
        </p>
        <p className="-mt-2 text-center text-[13px] leading-snug font-semibold text-foreground/80">
          Ține ecranul aprins și luminozitatea sus până te scanează standul.
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <Lines exchange={exchange} note="Puse deoparte până la predare" />
        <p className="text-[12px] leading-snug text-muted-foreground">
          Codul e doar al tău: organizatorul îl scanează sau îl scrie de mână. Premiile sunt demo, fără valoare reală.
        </p>

        {cancel.isError && (
          <p className="text-sm text-destructive" role="alert">
            {describeError(cancel.error)}
          </p>
        )}
        {asking ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-border p-3">
            <p className="text-sm font-semibold">Renunți la schimb? Jetoanele și obiectele îți revin, iar codul nu mai e bun.</p>
            <div className="flex gap-2">
              <button
                className="h-12 flex-1 rounded-2xl bg-destructive/15 text-sm font-bold text-destructive disabled:opacity-60"
                disabled={cancel.isPending}
                onClick={() => cancel.mutate(exchange.id, { onSuccess: onGivenUp })}
                type="button"
              >
                {cancel.isPending ? 'Se anulează…' : 'Da, renunț'}
              </button>
              <button className="h-12 flex-1 rounded-2xl bg-surface-2 text-sm font-bold" onClick={() => setAsking(false)} type="button">
                Îl păstrez
              </button>
            </div>
          </div>
        ) : (
          <button className="h-12 rounded-2xl border border-input text-sm font-bold text-muted-foreground" onClick={() => setAsking(true)} type="button">
            Renunță
          </button>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- the stand decided

const sparks = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324]
const sparkColours = ['var(--primary)', 'var(--wealth)', '#ffffff']

function OutcomeView({ exchange, freeTokens, onDone }: { exchange: Exchange; freeTokens: number; onDone: () => void }) {
  const handedOver = exchange.status === 'Confirmed'
  return (
    <div className="bf-exchange-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col items-center gap-3 pt-6 pb-2 text-center">
        <div className={cn('bf-exchange-seal', !handedOver && 'bf-exchange-seal-refused')}>
          {handedOver &&
            sparks.map((angle, index) => (
              <span
                aria-hidden
                className="bf-exchange-spark"
                key={angle}
                style={{ '--a': `${angle}deg`, '--c': sparkColours[index % sparkColours.length] } as CSSProperties}
              />
            ))}
          <svg aria-hidden fill="none" height="58" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" viewBox="0 0 24 24" width="58">
            <path d={handedOver ? 'm4.5 12.5 5 5L19.5 7' : 'M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5'} />
          </svg>
        </div>
        <h3 className="mt-3 text-3xl font-extrabold" role="status">
          {handedOver ? 'Ridicat!' : 'Schimb respins'}
        </h3>
        <p className="max-w-[18rem] text-sm text-muted-foreground">
          {handedOver
            ? 'Standul ți-a predat premiile. Bucură-te de ele!'
            : 'Standul nu a predat premiile. Jetoanele și obiectele ți-au revenit.'}
        </p>
        {handedOver && exchange.totalTokens > 0 && (
          <p className="bf-exchange-spent font-mono text-2xl font-bold text-wealth tabular-nums">−{formatTokens(exchange.totalTokens)}</p>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-3">
        <Lines exchange={exchange} note={handedOver ? 'Ai dat' : 'Ți-au revenit'} />
        <p className="flex items-baseline justify-between px-1">
          <span className="text-sm text-muted-foreground">Ai acum, libere</span>
          <span className="font-mono text-xl font-bold text-wealth tabular-nums">{formatTokens(freeTokens)}</span>
        </p>
        <PrimaryButton autoFocus onClick={onDone} type="button">
          {handedOver ? 'Gata' : 'Am înțeles'}
        </PrimaryButton>
      </div>
    </div>
  )
}
