import { describeError } from '@/api/client'
import { usePlayerInventory, type AdminPlayer, type LedgerEntry, type OwnedPrize } from '@/admin/players/players'
import { cn } from '@/lib/utils'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { PrizeArt } from '@/play/exchange/PrizeArt'
import { formatTokens } from '@/shared/world'

type PlayerInventoryViewProps = {
  /** The participant's row of the list: shown at once, while the inventory itself is being read. */
  player: AdminPlayer
  /** The festival's time zone, for the hours; the browser's own when it is not known yet. */
  timeZone: string | undefined
  onClose: () => void
}

/**
 * One participant as the organizer sees them: who they are, their tokens, the prizes and objects
 * they hold and the token ledger behind the number. Read-only: nothing is given or taken here.
 */
export function PlayerInventoryView({ player, timeZone, onClose }: PlayerInventoryViewProps) {
  const inventory = usePlayerInventory(player.playerId)
  const wealth = inventory.data?.wealth ?? player.wealth
  const hour = clock(timeZone)

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-3">
        <AvatarPortrait className="shrink-0" look={player.avatar} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl leading-tight font-extrabold">{player.nickname}</h2>
          <p className="truncate text-sm text-muted-foreground">
            Locul {player.rank} · în festival de la {hour(player.joinedUtc)}
          </p>
        </div>
        <button
          aria-label="Închide"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground active:bg-surface-3"
          onClick={onClose}
          type="button"
        >
          <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 24 24" width="18">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div className="flex items-center gap-3 rounded-2xl bg-background px-4 py-3">
        <span aria-hidden className="size-9 shrink-0 rounded-full bg-wealth shadow-[inset_0_-3px_0_rgba(0,0,0,0.25)]" />
        <span className="min-w-0 flex-1">
          <span className="bf-players-bump block font-mono text-2xl leading-tight font-bold text-wealth tabular-nums" key={wealth}>
            {formatTokens(wealth)}
          </span>
          <span className="block text-sm text-muted-foreground">
            {player.tokensOnHold > 0
              ? `din care ${player.tokensOnHold} puse deoparte (duel sau schimb în așteptare)`
              : 'averea din clasament'}
          </span>
        </span>
      </div>

      <dl className="grid grid-cols-5 gap-1.5">
        <Fact label="Cufere" value={player.chestsOpened} />
        <Fact label="Colectări" value={player.claims} />
        <Fact label="Misiuni" value={player.questsCompleted} />
        <Fact label="Victorii" value={player.duelsWon} />
        <Fact label="Premii" value={player.prizes} />
      </dl>

      {inventory.isPending && (
        <div aria-busy className="flex flex-col gap-2">
          <span className="h-16 animate-pulse rounded-2xl bg-surface-2" />
          <span className="h-16 animate-pulse rounded-2xl bg-surface-2" />
        </div>
      )}

      {inventory.isError && !inventory.data && (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-destructive" role="alert">
            {describeError(inventory.error)}
          </p>
          <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={() => void inventory.refetch()} type="button">
            Încearcă din nou
          </button>
        </div>
      )}

      {inventory.data && (
        <>
          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
              Premii și obiecte · {inventory.data.prizes.length}
            </h3>
            {inventory.data.prizes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Niciun premiu încă.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {inventory.data.prizes.map((prize) => (
                  <PrizeLine key={prize.id} prize={prize} />
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
              Jetoane primite și date · {inventory.data.items.length}
            </h3>
            {inventory.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nicio mișcare de jetoane încă.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border rounded-2xl bg-background px-3">
                {[...inventory.data.items].reverse().map((entry) => (
                  <LedgerLine entry={entry} hour={hour} key={entry.id} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Fact({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-surface-2 px-1 py-2 text-center">
      <dd className="font-mono text-lg leading-tight font-bold tabular-nums">{value}</dd>
      <dt className="text-[11px] leading-tight text-muted-foreground">{label}</dt>
    </div>
  )
}

/** One prize or object: its picture, who gives it and whether it was handed over. */
function PrizeLine({ prize }: { prize: OwnedPrize }) {
  const state = prize.pickedUp
    ? { text: 'Ridicat', tone: 'bg-ok/15 text-ok' }
    : prize.onHold
      ? { text: 'Pus deoparte', tone: 'bg-warn/15 text-warn' }
      : { text: 'De ridicat', tone: 'bg-surface-3 text-foreground' }

  return (
    <li className="flex items-start gap-3 rounded-2xl bg-surface-2 p-2.5">
      {/* A light tile, like the map: the dark renders would vanish on the dark sheet. */}
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#e9edf3] text-[#14150f]">
        <PrizeArt className="text-[#14150f]" pictureKey={prize.assetKey} size={40} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-bold">{prize.name}</span>
          <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold', state.tone)}>{state.text}</span>
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {prize.sponsor} · {prize.pickupZoneName}
        </span>
        {prize.isDemo && <span className="block text-[12px] font-semibold text-warn">Premiu</span>}
      </span>
    </li>
  )
}

const sourceLabel: Record<LedgerEntry['source'], (value: number) => string> = {
  Chest: () => 'Luat de pe hartă',
  Quest: () => 'Recompensă de misiune',
  Duel: (value) => (value >= 0 ? 'Duel câștigat' : 'Duel pierdut'),
  Exchange: () => 'Schimb pe premii la stand',
  Prepared: () => 'Pregătite cu contul demo',
}

/** One line of the token ledger: where the tokens came from or went, when, and how many. */
function LedgerLine({ entry, hour }: { entry: LedgerEntry; hour: (utc: string) => string }) {
  const gained = entry.value >= 0
  return (
    <li className="flex min-h-11 items-center gap-3 py-2">
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', gained ? 'bg-wealth' : 'bg-muted-foreground')} />
      <span className="min-w-0 flex-1 truncate text-sm">{sourceLabel[entry.source](entry.value)}</span>
      <span className="shrink-0 font-mono text-[12px] text-muted-foreground tabular-nums">{hour(entry.acquiredUtc)}</span>
      <span className={cn('w-12 shrink-0 text-right font-mono font-bold tabular-nums', gained ? 'text-wealth' : 'text-muted-foreground')}>
        {gained ? '+' : '−'}
        {Math.abs(entry.value)}
      </span>
    </li>
  )
}

/** Hours and minutes of a server moment, in the festival's time zone when it is known. */
function clock(timeZone: string | undefined): (utc: string) => string {
  const format = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone })
  return (utc) => format.format(new Date(utc))
}
