import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChallengeCard } from './ChallengeCard'
import { duelPath, openedDuel, seenDuel, useCancel, useCurrentDuel, type Duel } from './duel'
import './duel.css'

/**
 * Duels as seen from the game screen: the incoming challenge (over everything, to accept or
 * refuse), a small note while the participant's own challenge waits or a duel is being played, and
 * the way to the duel page. The duel itself lives on its own page (/play/duel).
 */
export default function DuelLayer({ me }: { me: { id: string; nickname: string } | undefined }) {
  const current = useCurrentDuel()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState<string | null>(null)
  const duel = me ? (current.data?.duel ?? null) : null
  const open = () => void navigate(duelPath)
  const top = useBelowTopBar(duel !== null)

  // The duel started (the other player accepted, or this one did): to its page, once per duel.
  useEffect(() => {
    if (duel?.status === 'Active' && !openedDuel.has(duel.id)) {
      openedDuel.set(duel.id)
      void navigate(duelPath)
    }
  }, [duel?.id, duel?.status, navigate])

  if (!duel) return null
  const name = duel.opponent.player.nickname

  if (duel.status === 'Pending' && !duel.iAmChallenger) {
    return (
      <div
        aria-label="Provocare la duel"
        aria-modal
        className="fixed inset-0 z-[2100] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
        role="dialog"
      >
        <div className="bf-duel-incoming max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-border bg-card p-5 shadow-2xl">
          <ChallengeCard duel={duel} updatedAt={current.dataUpdatedAt} />
        </div>
      </div>
    )
  }

  if (duel.status === 'Pending') return <Waiting duel={duel} top={top} />

  if (duel.status === 'Active') {
    return (
      <Note tone="live" top={top}>
        <span className="min-w-0 flex-1 truncate">Duel în desfășurare cu {name}</span>
        <NoteButton onClick={open}>Continuă</NoteButton>
      </Note>
    )
  }

  // It ended while the participant was not on the duel page: say how, once.
  if (dismissed === duel.id || seenDuel.has(duel.id)) return null
  const dismiss = () => {
    seenDuel.set(duel.id)
    setDismissed(duel.id)
  }
  const text =
    duel.status === 'Finished'
      ? duel.outcome === 'Won'
        ? `Ai câștigat duelul cu ${name}`
        : duel.outcome === 'Lost'
          ? `Ai pierdut duelul cu ${name}`
          : `Egalitate în duelul cu ${name}`
      : duel.status === 'Declined'
        ? duel.iAmChallenger
          ? `${name} a refuzat duelul`
          : null
        : duel.status === 'Cancelled'
          ? duel.iAmChallenger
            ? null
            : `${name} a retras provocarea`
          : duel.iAmChallenger
            ? `Provocarea către ${name} a expirat`
            : null
  if (text === null) return null

  return (
    <Note top={top}>
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {duel.status === 'Finished' && <NoteButton onClick={open}>Vezi</NoteButton>}
      <button aria-label="Închide" className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground" onClick={dismiss} type="button">
        <svg aria-hidden fill="none" height="16" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 16 16" width="16">
          <path d="M3 3l10 10M13 3L3 13" />
        </svg>
      </button>
    </Note>
  )
}

/** The participant's own challenge, waiting for the other player's answer. */
function Waiting({ duel, top }: { duel: Duel; top: CSSProperties['top'] }) {
  const cancel = useCancel()
  return (
    <Note top={top}>
      <span aria-hidden className="bf-duel-dots shrink-0 text-primary">
        <span />
        <span />
        <span />
      </span>
      <span className="min-w-0 flex-1 truncate">Aștepți răspunsul lui {duel.opponent.player.nickname}</span>
      <NoteButton disabled={cancel.isPending} onClick={() => cancel.mutate(duel.id)}>
        Retrage
      </NoteButton>
    </Note>
  )
}

/**
 * The top bars a note must stay under: on the camera screen the overlay that ends with the target
 * panel ("Ținta ta") holds the top bar first; on the map the top row and its honesty labels sit in an
 * overlay pinned to the top. Read from the page because those screens are not part of the duel; a
 * data attribute on both would be cleaner (noted for their owners).
 */
function topBars(): Element[] {
  const camera = document.querySelector('section[aria-label="Ținta ta"]')?.parentElement?.parentElement?.firstElementChild
  const map = document.querySelectorAll('.pointer-events-none.absolute.inset-x-0.top-0')
  return [...(camera ? [camera] : []), ...map]
}

/**
 * Where the game screen's top bar ends, so a note sits right under it however many rows the bar
 * wraps to (quest and prize buttons, the honesty labels). Without one, a fixed offset is used.
 */
function useBelowTopBar(active: boolean): CSSProperties['top'] {
  const [bottom, setBottom] = useState<number | null>(null)
  useEffect(() => {
    if (!active) return
    let watched: Element[] = []
    const measure = () => {
      const bars = topBars()
      if (bars.length !== watched.length || bars.some((bar, index) => bar !== watched[index])) {
        observer.disconnect()
        bars.forEach((bar) => observer.observe(bar))
        watched = bars
      }
      const bottoms = bars.map((bar) => bar.getBoundingClientRect()).filter((rect) => rect.height > 0).map((rect) => rect.bottom)
      setBottom(bottoms.length === 0 ? null : Math.round(Math.max(...bottoms)))
    }
    const observer = new ResizeObserver(measure)
    measure()
    // The participant can switch between the camera and the map while the note shows.
    const id = window.setInterval(measure, 1000)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.clearInterval(id)
      window.removeEventListener('resize', measure)
    }
  }, [active])
  return bottom === null ? 'calc(env(safe-area-inset-top) + 4.5rem)' : bottom + 10
}

function Note({ children, tone, top }: { children: ReactNode; tone?: 'live'; top: CSSProperties['top'] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[1500] flex justify-center px-3" style={{ top }}>
      <div
        className={`bf-duel-pill pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-2 rounded-full border bg-card/95 py-1 pr-1 pl-4 text-sm font-bold shadow-xl backdrop-blur ${
          tone === 'live' ? 'border-primary' : 'border-border'
        }`}
        role="status"
      >
        {children}
      </div>
    </div>
  )
}

function NoteButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      className="h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-extrabold text-primary-foreground active:opacity-80 disabled:opacity-60"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}
