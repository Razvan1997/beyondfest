import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { ApiRequestError, describeError } from '@/api/client'
import {
  asCode,
  cameraProblem,
  CODE_LENGTH,
  readExchange,
  useDecide,
  useLookup,
  type AdminExchange,
  type StandExchange,
} from '@/admin/exchange/adminExchange'
import { QrScanner } from '@/admin/exchange/QrScanner'
import { cn } from '@/lib/utils'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { formatCode, formatHour, formatPieces } from '@/play/exchange/exchange'
import { PrizeArt } from '@/play/exchange/PrizeArt'
import { PrimaryButton } from '@/shared/ui'
import { formatTokens } from '@/shared/world'

const place = (index: number) => ({ '--i': index }) as CSSProperties

/**
 * "Ridicare premii": the view the staff at the prize stand hold in their hand. Scan or type the
 * participant's code, see who it is and what they chose, then hand the prizes over or refuse.
 * `stamp` changes whenever the overview was read again (the server announced a change).
 */
export function StandView({ recent, stamp }: { recent: AdminExchange['recent']; stamp: number }) {
  const lookup = useLookup()
  const decide = useDecide()
  const [typed, setTyped] = useState('')
  const [scanning, setScanning] = useState(false)
  const [found, setFound] = useState<StandExchange | null>(null)
  const [done, setDone] = useState<'confirm' | 'reject' | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  // The camera reads the same code several times a second: one search per code is enough.
  const lastScan = useRef({ code: '', at: 0 })
  const codeInput = useRef<HTMLInputElement>(null)
  const noCamera = cameraProblem()

  // A waiting exchange that is on the screen is read again when something changed at the festival:
  // if the participant gave it up meanwhile, the card says so before anything is handed over.
  const shown = useRef(found)
  useEffect(() => {
    shown.current = found
  }, [found])
  useEffect(() => {
    const card = shown.current
    if (!card || card.status !== 'Pending') return
    let stale = false
    void readExchange(card.code)
      .then((view) => {
        if (!stale) setFound((current) => (current && current.id === view.id && current.status === 'Pending' ? view : current))
      })
      .catch(() => undefined)
    return () => {
      stale = true
    }
  }, [stamp])

  const search = (code: string) => {
    setHint(null)
    decide.reset()
    lookup.mutate(code, {
      onSuccess: (view) => {
        setFound(view)
        setDone(null)
        setScanning(false)
      },
    })
  }

  const onScanned = (text: string) => {
    const code = asCode(text)
    if (!code) {
      setHint('Acesta nu e un cod de premii. Cere-i participantului ecranul „Premii”.')
      return
    }

    const now = Date.now()
    if (lookup.isPending || (lastScan.current.code === code && now - lastScan.current.at < 4000)) return
    lastScan.current = { code, at: now }
    setTyped(formatCode(code))
    search(code)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const code = asCode(typed)
    if (!code) {
      lookup.reset()
      setHint(`Codul are ${CODE_LENGTH} litere și cifre, de exemplu K7M 2QX.`)
      return
    }
    search(code)
  }

  const act = (decision: 'confirm' | 'reject') => {
    if (!found) return
    decide.mutate(
      { exchangeId: found.id, decision },
      {
        onSuccess: (view) => {
          setFound(view)
          setDone(decision)
        },
        onError: (error) => {
          // Decided somewhere else in the meantime: show what it is now, so nothing is handed over twice.
          if (error instanceof ApiRequestError && error.error?.code === 'ExchangeAlreadyDecided') {
            lookup.mutate(found.code, { onSuccess: setFound })
          }
        },
      },
    )
  }

  const next = () => {
    setFound(null)
    setDone(null)
    setTyped('')
    setHint(null)
    lookup.reset()
    decide.reset()
  }

  if (found) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-3">
        <Found
          busy={decide.isPending ? decide.variables?.decision : undefined}
          done={done}
          error={decide.isError ? describeError(decide.error) : null}
          exchange={found}
          key={found.id}
          onAct={act}
          onNext={next}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      {scanning ? (
        <QrScanner
          onClose={() => setScanning(false)}
          onText={onScanned}
          onType={() => {
            // Focused inside the tap itself, so the phone opens its keyboard.
            codeInput.current?.focus()
            setScanning(false)
          }}
        />
      ) : (
        <>
          <PrimaryButton className="h-16 text-lg" disabled={noCamera !== null} onClick={() => setScanning(true)} type="button">
            <svg aria-hidden fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" viewBox="0 0 24 24" width="24">
              <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16" />
            </svg>
            Scanează codul QR
          </PrimaryButton>
          {noCamera && (
            <p className="-mt-1 rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm font-semibold text-warn" role="status">
              {noCamera}
            </p>
          )}
        </>
      )}

      <form className="flex flex-col gap-2" onSubmit={onSubmit}>
        <label className="text-[13px] font-semibold text-muted-foreground" htmlFor="stand-code">
          {scanning ? 'Sau scrie codul de pe ecranul participantului' : 'Scrie codul de pe ecranul participantului'}
        </label>
        <div className="flex gap-2">
          <input
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            className="h-16 min-w-0 flex-1 rounded-2xl border border-border bg-surface-2 px-4 text-center font-mono text-3xl font-bold tracking-[0.14em] uppercase outline-none placeholder:text-muted-foreground/40 focus:border-primary"
            enterKeyHint="search"
            id="stand-code"
            maxLength={CODE_LENGTH + 2}
            onChange={(event) => {
              setTyped(event.target.value.toUpperCase())
              setHint(null)
            }}
            placeholder="K7M 2QX"
            ref={codeInput}
            spellCheck={false}
            value={typed}
          />
          <button
            className="h-16 shrink-0 rounded-2xl bg-surface-2 px-5 text-base font-bold disabled:opacity-50"
            disabled={lookup.isPending || typed.trim() === ''}
            type="submit"
          >
            {lookup.isPending ? 'Caut…' : 'Caută'}
          </button>
        </div>
        {(hint || lookup.isError) && (
          <p className="text-sm font-semibold text-destructive" role="alert">
            {hint ?? describeError(lookup.error)}
          </p>
        )}
      </form>

      <section className="mt-2 flex flex-col gap-2">
        <h3 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Ultimele predări</h3>
        {recent.length === 0 ? (
          <p className="rounded-2xl bg-card px-4 py-5 text-sm text-muted-foreground">Încă nu s-a predat niciun premiu.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {recent.map((handover) => (
              <li className="flex items-center gap-3 rounded-2xl bg-card px-3 py-2" key={handover.exchangeId}>
                <AvatarPortrait look={handover.avatar} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{handover.nickname}</span>
                  <span className="block text-[12px] text-muted-foreground">
                    {formatPieces(handover.pieces)} · {formatHour(handover.decidedUtc)}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-sm font-bold text-wealth tabular-nums">{handover.totalTokens}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const statusNote: Record<Exclude<StandExchange['status'], 'Pending'>, { title: string; text: (hour: string) => string }> = {
  Confirmed: { title: 'Cod deja folosit', text: (hour) => `Premiile au fost predate la ${hour}. Nu mai preda nimic pe acest cod.` },
  Cancelled: { title: 'Schimb anulat', text: (hour) => `Participantul a renunțat la el la ${hour}. Nu preda nimic.` },
  Rejected: { title: 'Schimb respins', text: (hour) => `A fost respins la stand la ${hour}. Nu preda nimic.` },
}

/** The exchange behind a code: the participant, the lines, the total, and what the stand can do with it. */
function Found({
  exchange,
  done,
  busy,
  error,
  onAct,
  onNext,
}: {
  exchange: StandExchange
  done: 'confirm' | 'reject' | null
  busy: 'confirm' | 'reject' | undefined
  error: string | null
  onAct: (decision: 'confirm' | 'reject') => void
  onNext: () => void
}) {
  const waiting = exchange.status === 'Pending'
  // Refusing gives everything back and cannot be undone from the stand: it is asked once more.
  const [asking, setAsking] = useState(false)
  const pieces = exchange.lines.reduce((sum, line) => sum + line.quantity, 0)
  const hour = formatHour(exchange.decidedUtc ?? exchange.createdUtc)

  return (
    <>
      {done === 'confirm' && (
        <div className="flex flex-col items-center gap-2 py-3 text-center">
          <div className="bf-exchange-seal">
            <svg aria-hidden fill="none" height="58" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" viewBox="0 0 24 24" width="58">
              <path d="m4.5 12.5 5 5L19.5 7" />
            </svg>
          </div>
          <h3 className="mt-3 text-3xl font-extrabold" role="status">
            Predat!
          </h3>
          <p className="text-sm text-muted-foreground">
            {exchange.totalTokens > 0 ? `${formatTokens(exchange.totalTokens)} au plecat din averea lui ${exchange.nickname}.` : 'Obiectele au fost predate.'}
          </p>
        </div>
      )}
      {done === 'reject' && (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm font-semibold" role="status">
          Schimb respins. Jetoanele și obiectele i-au revenit participantului.
        </p>
      )}
      {!waiting && done === null && (
        <div
          className={cn(
            'rounded-2xl border px-4 py-3',
            exchange.status === 'Confirmed' ? 'border-destructive/60 bg-destructive/10' : 'border-warn/50 bg-warn/10',
          )}
          role="alert"
        >
          <p className={cn('text-lg font-extrabold', exchange.status === 'Confirmed' ? 'text-destructive' : 'text-warn')}>
            {statusNote[exchange.status as keyof typeof statusNote].title}
          </p>
          <p className="mt-0.5 text-sm">{statusNote[exchange.status as keyof typeof statusNote].text(hour)}</p>
        </div>
      )}

      <article className={cn('bf-rise rounded-3xl border border-border bg-card p-4', !waiting && done === null && 'opacity-70')}>
        <header className="flex items-center gap-3">
          <AvatarPortrait look={exchange.avatar} size={64} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xl leading-tight font-extrabold">{exchange.nickname}</p>
            <p className="mt-0.5 font-mono text-sm text-muted-foreground">
              cod <span className="font-bold tracking-[0.1em] text-foreground">{formatCode(exchange.code)}</span> · cerut la {formatHour(exchange.createdUtc)}
            </p>
          </div>
        </header>

        <ul className="mt-4 flex flex-col gap-2.5">
          {exchange.lines.map((line, index) => (
            <li className="bf-exchange-in flex items-center gap-3" key={line.offerId ?? line.prizeGrantId ?? index} style={place(index)}>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2">
                <PrizeArt pictureKey={line.pictureKey} size={36} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{line.name}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
                  {line.prizeGrantId ? 'obiect câștigat în joc' : `${line.unitCost} jetoane bucata`}
                  {line.isDemo && (
                    <span className="inline-flex h-[18px] items-center rounded-full border border-warn/60 px-1.5 text-[10px] font-bold tracking-wide text-warn uppercase">
                      premiu demo
                    </span>
                  )}
                </span>
              </span>
              <span className="shrink-0 rounded-xl bg-surface-2 px-3 py-1.5 font-mono text-xl font-bold tabular-nums">×{line.quantity}</span>
            </li>
          ))}
        </ul>

        <p className="mt-4 flex items-baseline justify-between border-t border-border pt-3">
          <span className="text-sm font-semibold">{waiting ? `De predat: ${formatPieces(pieces)}` : formatPieces(pieces)}</span>
          <span className="font-mono text-2xl font-bold text-wealth tabular-nums">{formatTokens(exchange.totalTokens)}</span>
        </p>
      </article>

      {error && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error}
        </p>
      )}

      {/* The actions stay at the bottom of the screen, under the thumb, however long the list is. */}
      <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        {waiting && asking ? (
          <div aria-label="Respingi schimbul?" className="rounded-2xl border border-destructive/50 bg-card p-3" role="alertdialog">
            <p className="text-[15px] leading-snug font-semibold">
              Respingi schimbul lui {exchange.nickname}? Jetoanele și obiectele îi revin, iar codul nu mai e bun. De la stand nu se mai poate anula.
            </p>
            {/* "Înapoi" sits where "Respinge" was, so a double tap on "Respinge" refuses nothing. */}
            <div className="mt-3 flex gap-2">
              <button
                className="h-14 flex-1 rounded-2xl bg-surface-2 px-3 text-base font-bold disabled:opacity-50"
                disabled={busy !== undefined}
                onClick={() => setAsking(false)}
                type="button"
              >
                Înapoi
              </button>
              <button
                className="h-14 flex-1 rounded-2xl bg-destructive/15 px-3 text-base font-bold text-destructive disabled:opacity-50"
                disabled={busy !== undefined}
                onClick={() => onAct('reject')}
                type="button"
              >
                {busy === 'reject' ? 'Se respinge…' : 'Da, respinge'}
              </button>
            </div>
          </div>
        ) : waiting ? (
          <>
            <PrimaryButton busy={busy === 'confirm'} className="h-16 text-lg" disabled={busy !== undefined} onClick={() => onAct('confirm')} type="button">
              Confirmă predarea
            </PrimaryButton>
            <div className="flex gap-2">
              <button
                className="h-14 flex-1 rounded-2xl border border-destructive/50 text-base font-bold text-destructive disabled:opacity-50"
                disabled={busy !== undefined}
                onClick={() => setAsking(true)}
                type="button"
              >
                Respinge
              </button>
              <button className="h-14 flex-1 rounded-2xl bg-surface-2 text-base font-bold disabled:opacity-50" disabled={busy !== undefined} onClick={onNext} type="button">
                Alt cod
              </button>
            </div>
          </>
        ) : (
          <PrimaryButton autoFocus className="h-16 text-lg" onClick={onNext} type="button">
            Următorul cod
          </PrimaryButton>
        )}
      </div>
    </>
  )
}
