import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiPost, describeError } from '@/api/client'
import { useGameHub, type LiveState } from '@/api/hub'
import { PlayerInventoryView } from '@/admin/players/PlayerInventoryView'
import {
  adminPlayersKey,
  plain,
  summary,
  useAdminPlayers,
  useFestivalTimeZone,
  useIsWide,
  type AdminPlayer,
  type FestivalTotals,
} from '@/admin/players/players'
import { cn } from '@/lib/utils'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { withSession } from '@/shared/session'
import '@/admin/players/players.css'

/**
 * The organizer's "Festivalieri" tab: the festival in numbers, the ranking and, for whoever is
 * tapped, what they hold. Read-only. Laid out for a phone held in one hand first (the inventory
 * opens as a sheet from the bottom); on a wide screen it sits beside the list.
 */
export default function PlayersPanel() {
  const queryClient = useQueryClient()
  const players = useAdminPlayers()
  const timeZone = useFestivalTimeZone()
  const wide = useIsWide()
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Any of these notices can change a number here; the list and an open inventory are read again.
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: adminPlayersKey }), [queryClient])
  // What reaches the organizer: claims, quests and finished duels move the leaderboard, and the
  // stand's desk says when an exchange is made or settled. A challenge still waiting has no notice
  // for the organizer, so its tokens on hold show at the next slow poll.
  const live = useGameHub('admin', {
    leaderboardChanged: refresh,
    questsChanged: refresh,
    worldChanged: refresh,
    exchangeChanged: refresh,
  })

  const all = players.data?.players
  const shown = useMemo(() => {
    const wanted = plain(query)
    return wanted && all ? all.filter((player) => plain(player.nickname).includes(wanted)) : (all ?? [])
  }, [all, query])
  const richest = all?.[0]?.wealth ?? 0
  const selected = all?.find((player) => player.playerId === selectedId) ?? null
  const close = useCallback(() => setSelectedId(null), [])

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-4 pb-8 sm:px-8 sm:pt-8">
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold">Festivalieri</h1>
          <LiveBadge state={live} />
        </div>
        <p className="text-sm text-muted-foreground">Clasamentul festivalului și ce are fiecare. Doar citire: de aici nu se dă și nu se ia nimic unui festivalier (doar conturile demo se pot reseta).</p>
      </header>

      <Totals totals={players.data?.totals} />

      <DemoAccountsCard onReset={refresh} />

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-3">
          <SearchField onChange={setQuery} value={query} />

          {players.isPending && (
            <div aria-busy className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((row) => (
                <span className="h-16 animate-pulse rounded-2xl bg-card" key={row} />
              ))}
            </div>
          )}

          {players.isError && !players.data && (
            <div className="flex flex-col gap-3 rounded-2xl bg-card p-4">
              <p className="text-sm font-semibold text-destructive" role="alert">
                {describeError(players.error)}
              </p>
              <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={() => void players.refetch()} type="button">
                Încearcă din nou
              </button>
            </div>
          )}

          {all && all.length === 0 && (
            <Note>
              Niciun festivalier încă. Codul de intrare e <span className="font-mono font-bold text-foreground">BF-DEMO</span>.
            </Note>
          )}

          {all && all.length > 0 && shown.length === 0 && <Note>Niciun festivalier cu „{query.trim()}” în nume.</Note>}

          {shown.length > 0 && (
            <ol className="flex flex-col gap-2">
              {shown.map((player, index) => (
                <PlayerRow
                  index={index}
                  key={player.playerId}
                  onOpen={setSelectedId}
                  player={player}
                  richest={richest}
                  selected={player.playerId === selectedId}
                />
              ))}
            </ol>
          )}

          {all && all.length > 0 && (
            <p className="px-1 text-[12px] leading-relaxed text-muted-foreground">
              Ordinea e aceeași ca în clasamentul festivalierilor: după jetoane, apoi după cine a intrat primul. Pozițiile oamenilor
              nu se păstrează și nu apar aici.
            </p>
          )}
        </div>

        {wide && (
          <aside className="sticky top-4 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-3xl border border-border bg-card p-4">
            {selected ? (
              <PlayerInventoryView key={selected.playerId} onClose={close} player={selected} timeZone={timeZone} />
            ) : (
              <p className="px-2 py-10 text-center text-sm text-muted-foreground">Alege un festivalier din listă ca să vezi ce are.</p>
            )}
          </aside>
        )}
      </div>

      {!wide && selected && (
        <Sheet label={`Ce are ${selected.nickname}`} onClose={close}>
          <PlayerInventoryView key={selected.playerId} onClose={close} player={selected} timeZone={timeZone} />
        </Sheet>
      )}
    </section>
  )
}

/** The festival in four big numbers, then the smaller facts as chips. */
function Totals({ totals }: { totals: FestivalTotals | undefined }) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Counter label="Festivalieri" value={totals?.participants} />
        <Counter gold label="Jetoane în joc" value={totals?.tokensInPlay} />
        <Counter label="Cufere deschise" value={totals?.chestsOpened} />
        <Counter label="Premii date" value={totals && totals.prizesGranted + totals.handedOverAtStand} />
      </dl>
      {totals && (
        // One row that scrolls sideways on a phone, so the list starts higher; it wraps on a wide screen.
        <ul className="-mx-4 flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
          {/* Honesty label, first: how much of what was collected used a position chosen on the map, not the GPS. */}
          {totals.demoLocationClaims > 0 && (
            <Chip warn>
              Cu locație demo: {totals.demoLocationClaims} din {totals.claims} colectări
            </Chip>
          )}
          <Chip>
            Misiuni: {totals.questsAccepted} acceptate · {totals.questsCompleted} terminate
          </Chip>
          <Chip>Dueluri jucate: {totals.duelsPlayed}</Chip>
          <Chip>Premii rămase în cufere și misiuni: {totals.prizesInStock}</Chip>
          <Chip>
            Premii ridicate: {totals.prizesPickedUp}
            {totals.handedOverAtStand > 0 ? ` · la stand: ${totals.handedOverAtStand}` : ''}
          </Chip>
          {totals.tokensOnHold > 0 && <Chip>Jetoane puse deoparte: {totals.tokensOnHold}</Chip>}
        </ul>
      )}
    </div>
  )
}

function Counter({ label, value, gold }: { label: string; value: number | undefined; gold?: boolean }) {
  return (
    <div className="rounded-2xl bg-card px-3 py-2.5">
      {/* The key restarts the small bump whenever the number changes. */}
      <dd className={cn('bf-players-bump font-mono text-3xl leading-tight font-bold tabular-nums', gold && 'text-wealth')} key={value}>
        {value === undefined ? '—' : value.toLocaleString('ro-RO')}
      </dd>
      <dt className="text-[12px] leading-tight text-muted-foreground">{label}</dt>
    </div>
  )
}

function Chip({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <li
      className={cn(
        'shrink-0 rounded-full border px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap',
        warn ? 'border-warn/60 text-warn' : 'border-border text-muted-foreground',
      )}
    >
      {children}
    </li>
  )
}

/**
 * The two prepared demo accounts for showing a duel (Ana_Demo, Radu_Demo), and a reset for before the
 * jury: rehearsals, or anybody with the link, may have used their kits. The used accounts are renamed
 * out of the way with what they hold (nothing is deleted) and the two are made again with fresh kits.
 */
function DemoAccountsCard({ onReset }: { onReset: () => void }) {
  const [asking, setAsking] = useState(false)
  const reset = useMutation({
    mutationFn: () => withSession('admin', (token) => apiPost('/api/admin/demo-accounts/reset', undefined, token)),
    onSuccess: () => {
      setAsking(false)
      onReset()
    },
  })
  const done = reset.data
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-warn/50 bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">Conturi demo pentru duel</p>
          <p className="text-sm text-muted-foreground">
            Ana_Demo și Radu_Demo, cu jetoane și premii fictive pregătite. Pe telefoane: codul BF-DEMO, apoi „Intră ca …”.
          </p>
        </div>
        {!asking && (
          <button className="h-11 shrink-0 rounded-xl border border-input px-4 text-sm font-bold hover:bg-secondary" onClick={() => setAsking(true)} type="button">
            Resetează conturile demo
          </button>
        )}
      </div>
      {asking && (
        <div className="flex flex-col gap-3 rounded-xl bg-background p-3" role="alertdialog">
          <p className="text-sm leading-snug">
            Conturile folosite se mută deoparte (de exemplu „Ana_Demo-r1”), cu tot ce au; nu se șterge nimic. Ana_Demo și Radu_Demo se fac din nou, cu câte 150 de
            jetoane și 2 premii fictive. Telefoanele intrate pe ele ies din cont și intră din nou.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
              disabled={reset.isPending}
              onClick={() => reset.mutate()}
              type="button"
            >
              {reset.isPending ? 'Se resetează…' : 'Resetează acum'}
            </button>
            <button className="h-11 rounded-xl border border-input px-4 text-sm font-bold" disabled={reset.isPending} onClick={() => setAsking(false)} type="button">
              Renunță
            </button>
          </div>
        </div>
      )}
      {reset.isError && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(reset.error)}
        </p>
      )}
      {done && !asking && (
        <p className="text-sm font-semibold text-ok" role="status">
          Gata: {done.accounts.map((account) => account.nickname).join(' și ')} au din nou trusa întreagă
          {done.setAside > 0 ? ` (${done.setAside === 1 ? 'un cont folosit mutat' : `${done.setAside} conturi folosite mutate`} deoparte)` : ''}. Pe telefoane: ieși din cont și intră din nou.
        </p>
      )}
    </div>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-card px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>
}

const liveText: Record<LiveState, string> = { live: 'Live', connecting: 'Se conectează…', offline: 'Fără legătură live' }

/** Whether the numbers move by themselves right now. Without the live link they still refresh every few seconds. */
function LiveBadge({ state }: { state: LiveState }) {
  return (
    <span
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[12px] font-bold"
      title={state === 'live' ? 'Cifrele se actualizează singure.' : 'Cifrele se reîmprospătează la câteva secunde.'}
    >
      <span aria-hidden className={cn('size-2 rounded-full', state === 'live' ? 'bf-players-live bg-ok' : 'bg-muted-foreground')} />
      {liveText[state]}
    </span>
  )
}

function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="relative block">
      <span className="sr-only">Caută un festivalier după nume</span>
      <svg
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
        fill="none"
        height="20"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2.2"
        viewBox="0 0 24 24"
        width="20"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      {/* 16 px text: a smaller one makes Safari on iPhone zoom the page when the field is tapped. */}
      <input
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        className="h-12 w-full appearance-none rounded-2xl border border-input bg-card pr-12 pl-11 text-base outline-none placeholder:text-muted-foreground focus-visible:border-primary [&::-webkit-search-cancel-button]:hidden"
        enterKeyHint="search"
        onChange={(event) => onChange(event.target.value)}
        placeholder="Caută după nume"
        spellCheck={false}
        type="search"
        value={value}
      />
      {value !== '' && (
        <button
          aria-label="Șterge căutarea"
          className="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground"
          onClick={() => onChange('')}
          type="button"
        >
          <svg aria-hidden fill="none" height="16" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 24 24" width="16">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </label>
  )
}

const medal = ['bg-wealth text-[#14150f]', 'bg-[#cfd6e0] text-[#14150f]', 'bg-[#cd8f5f] text-[#14150f]']

type PlayerRowProps = {
  player: AdminPlayer
  /** Position in the list as shown, for the staggered entrance. */
  index: number
  /** The largest wealth of the festival: the bar under each row is drawn against it. */
  richest: number
  selected: boolean
  onOpen: (playerId: string) => void
}

/** One participant: place, portrait, name, what they did, and their tokens with a bar against the richest. */
function PlayerRow({ player, index, richest, selected, onOpen }: PlayerRowProps) {
  const share = richest > 0 ? Math.max(0, Math.min(1, player.wealth / richest)) : 0
  return (
    <li className="bf-players-row" style={{ animationDelay: `${Math.min(index, 12) * 28}ms` }}>
      <button
        aria-pressed={selected}
        className={cn(
          'relative flex min-h-16 w-full items-center gap-3 overflow-hidden rounded-2xl border px-3 py-2.5 text-left transition-colors',
          selected ? 'border-primary bg-primary/10' : 'border-transparent bg-card active:bg-surface-2',
        )}
        onClick={() => onOpen(player.playerId)}
        type="button"
      >
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-sm font-bold tabular-nums',
            player.rank <= 3 && player.wealth > 0 ? medal[player.rank - 1] : 'text-muted-foreground',
          )}
        >
          {player.rank}
        </span>
        <AvatarPortrait className="shrink-0" look={player.avatar} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{player.nickname}</span>
          <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{summary(player)}</span>
        </span>
        <span className="bf-players-bump shrink-0 font-mono text-lg font-bold text-wealth tabular-nums" key={player.wealth}>
          {player.wealth.toLocaleString('ro-RO')}
        </span>
        <span aria-hidden className="size-3 shrink-0 rounded-full bg-wealth" />
        <svg aria-hidden className="shrink-0 text-muted-foreground" fill="none" height="16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="16">
          <path d="m9 5 7 7-7 7" />
        </svg>
        <span aria-hidden className="bf-players-bar absolute bottom-0 left-0 h-[3px] bg-wealth/70" style={{ width: `${share * 100}%` }} />
      </button>
    </li>
  )
}

/** The inventory over the list, rising from the bottom: the phone layout. Closes on the backdrop, the handle side or Escape. */
function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div aria-label={label} aria-modal className="fixed inset-0 z-[1900] flex items-end justify-center bg-black/55" role="dialog">
      <button aria-label="Închide" className="absolute inset-0 cursor-default" onClick={onClose} type="button" />
      <div className="bf-rise relative flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-3xl border border-b-0 border-border bg-card">
        <span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" />
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  )
}
