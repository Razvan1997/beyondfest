import { useState } from 'react'
import { describeError } from '@/api/client'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { ChallengeButton } from '@/play/duel/ChallengeButton'
import { PrizeRow } from '@/play/Collect'
import { useInventory, useLeaderboard, usePlayerInventory, type Leaderboard, type OwnedItem, type OwnedPrize } from '@/play/game'
import { formatTokens } from '@/shared/world'

export type PocketTab = 'inventory' | 'leaderboard'

/** The participant's tokens, always in view. It opens the inventory. */
export function WealthChip({ onClick }: { onClick: () => void }) {
  const inventory = useInventory()
  return (
    <button
      aria-label="Jetoanele și inventarul tău"
      className="flex h-11 items-center gap-2 rounded-full border border-border bg-card/95 pr-4 pl-3 shadow-lg backdrop-blur"
      onClick={onClick}
      type="button"
    >
      <span aria-hidden className="size-4 rounded-full bg-wealth shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]" />
      <span className="font-mono text-base font-bold text-wealth tabular-nums">{inventory.data ? inventory.data.wealth : '—'}</span>
      <span className="text-[12px] font-semibold text-muted-foreground">jetoane</span>
    </button>
  )
}

const tabClass = (active: boolean) =>
  active
    ? 'h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-primary-foreground'
    : 'h-11 flex-1 rounded-xl text-sm font-semibold text-muted-foreground'

type PocketSheetProps = {
  tab: PocketTab
  myPlayerId: string | undefined
  onTab: (tab: PocketTab) => void
  onClose: () => void
  /** Opens what tokens can be exchanged for. */
  onOpenExchange?: () => void
}

/** Inventory and leaderboard, over the game screen. Both are read from the server when they open. */
export function PocketSheet({ tab, myPlayerId, onTab, onClose, onOpenExchange }: PocketSheetProps) {
  // Another participant whose inventory is being looked at, from the leaderboard.
  const [viewing, setViewing] = useState<string | null>(null)

  return (
    <div aria-label="Inventar și clasament" aria-modal className="fixed inset-0 z-[1900] flex items-end justify-center bg-black/55" role="dialog">
      <button aria-label="Închide" className="absolute inset-0 cursor-default" onClick={onClose} type="button" />
      <div className="bf-rise relative flex max-h-[82dvh] w-full max-w-md flex-col rounded-t-3xl border border-b-0 border-border bg-card">
        <div className="flex items-center gap-2 p-3">
          <div className="flex flex-1 gap-1 rounded-2xl bg-background p-1">
            <button
              aria-pressed={tab === 'inventory'}
              className={tabClass(tab === 'inventory')}
              onClick={() => {
                setViewing(null)
                onTab('inventory')
              }}
              type="button"
            >
              Inventar
            </button>
            <button
              aria-pressed={tab === 'leaderboard'}
              className={tabClass(tab === 'leaderboard')}
              onClick={() => {
                setViewing(null)
                onTab('leaderboard')
              }}
              type="button"
            >
              Clasament
            </button>
          </div>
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
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {tab === 'inventory' && <MyInventory />}
          {tab === 'inventory' && onOpenExchange && (
            <button className="mt-4 h-12 w-full rounded-2xl border border-input text-sm font-bold" onClick={onOpenExchange} type="button">
              Vezi pe ce poți schimba jetoanele
            </button>
          )}
          {tab === 'leaderboard' && viewing === null && (
            <LeaderboardPanel
              myPlayerId={myPlayerId}
              onOpen={(playerId) => {
                if (playerId === myPlayerId) onTab('inventory')
                else setViewing(playerId)
              }}
            />
          )}
          {tab === 'leaderboard' && viewing !== null && <OtherInventory onBack={() => setViewing(null)} playerId={viewing} />}
        </div>
      </div>
    </div>
  )
}

/** Tokens as one number, then the prizes: the same layout for the participant's own inventory and for another's. */
function InventoryBody({ wealth, items, prizes, emptyText }: { wealth: number; items: OwnedItem[]; prizes: OwnedPrize[]; emptyText: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 rounded-2xl bg-background px-4 py-3">
        <span aria-hidden className="size-9 shrink-0 rounded-full bg-wealth shadow-[inset_0_-3px_0_rgba(0,0,0,0.25)]" />
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-2xl leading-tight font-bold text-wealth tabular-nums">{formatTokens(wealth)}</span>
          <span className="block text-sm text-muted-foreground">{origins(items)}</span>
        </span>
      </div>

      {wealth === 0 && prizes.length === 0 && <p className="text-sm text-muted-foreground">{emptyText}</p>}

      {prizes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Premii și obiecte · {prizes.length}</h3>
          <ul className="flex flex-col gap-2">
            {prizes.map((prize) => (
              <PrizeRow key={prize.id} prize={prize} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** "1 misiune", "3 misiuni", "20 de misiuni": Romanian puts "de" before the noun when the last two digits are 00 or 20–99. */
const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n}${n % 100 === 0 || n % 100 >= 20 ? ' de' : ''} ${many}`)

/**
 * Where the tokens came from, in one line: collections (chests and pick-ups), missions, duels won and
 * lost, exchanges for prizes. Each ledger entry counts once, in its own kind: a duel is never a collection.
 */
function origins(items: OwnedItem[]): string {
  const of = (match: (item: OwnedItem) => boolean) => items.filter(match).length
  const chests = of((item) => item.source === 'Chest')
  const quests = of((item) => item.source === 'Quest')
  const won = of((item) => item.source === 'Duel' && item.value > 0)
  const lost = of((item) => item.source === 'Duel' && item.value < 0)
  const exchanges = of((item) => item.source === 'Exchange')
  const prepared = of((item) => item.source === 'Prepared')
  const words = [
    prepared > 0 && 'jetoane demo pregătite',
    chests > 0 && (chests === 1 ? 'dintr-o colectare' : `din ${count(chests, 'colectare', 'colectări')}`),
    quests > 0 && count(quests, 'misiune', 'misiuni'),
    won > 0 && count(won, 'duel câștigat', 'dueluri câștigate'),
    lost > 0 && count(lost, 'duel pierdut', 'dueluri pierdute'),
    exchanges > 0 && count(exchanges, 'schimb pe premii', 'schimburi pe premii'),
  ].filter((word): word is string => typeof word === 'string')
  return words.length === 0 ? 'din niciun cufăr încă' : words.join(' · ')
}

function MyInventory() {
  const inventory = useInventory()
  if (inventory.isPending) return <p className="py-6 text-sm text-muted-foreground">Se încarcă inventarul…</p>
  if (inventory.isError) {
    return (
      <p className="py-6 text-sm text-destructive" role="alert">
        {describeError(inventory.error)}
      </p>
    )
  }

  const { items, prizes, wealth } = inventory.data
  return <InventoryBody emptyText="Încă nimic. Găsește un cufăr și deschide-l." items={items} prizes={prizes} wealth={wealth} />
}

function OtherInventory({ playerId, onBack }: { playerId: string; onBack: () => void }) {
  const inventory = usePlayerInventory(playerId)
  return (
    <div className="flex flex-col gap-3">
      <button className="flex h-11 items-center gap-2 self-start rounded-full bg-surface-2 pr-4 pl-3 text-sm font-bold" onClick={onBack} type="button">
        <svg aria-hidden fill="none" height="16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" viewBox="0 0 24 24" width="16">
          <path d="m14 6-6 6 6 6" />
        </svg>
        Clasament
      </button>
      {inventory.isPending && <p className="py-4 text-sm text-muted-foreground">Se încarcă inventarul…</p>}
      {inventory.isError && (
        <p className="py-4 text-sm text-destructive" role="alert">
          {describeError(inventory.error)}
        </p>
      )}
      {inventory.data && (
        <>
          <div className="flex items-center gap-3">
            <AvatarPortrait look={inventory.data.avatar} size={64} />
            <h3 className="min-w-0 truncate text-xl font-extrabold">{inventory.data.nickname}</h3>
          </div>
          <ChallengeButton nickname={inventory.data.nickname} playerId={playerId} />
          <InventoryBody
            emptyText="Nu a strâns încă nimic."
            items={inventory.data.items}
            prizes={inventory.data.prizes}
            wealth={inventory.data.wealth}
          />
        </>
      )}
    </div>
  )
}

function LeaderboardPanel({ myPlayerId, onOpen }: { myPlayerId: string | undefined; onOpen: (playerId: string) => void }) {
  const board = useLeaderboard(true)
  if (board.isPending) return <p className="py-6 text-sm text-muted-foreground">Se încarcă clasamentul…</p>
  if (board.isError) {
    return (
      <p className="py-6 text-sm text-destructive" role="alert">
        {describeError(board.error)}
      </p>
    )
  }

  const { top, me, players } = board.data
  const meInTop = me != null && top.some((entry) => entry.playerId === me.playerId)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {players === 1 ? '1 festivalier' : `${players} festivalieri`} · după jetoane · atinge un nume ca să-i vezi inventarul
      </p>
      <ol className="flex flex-col gap-1.5">
        {top.map((entry) => (
          <BoardRow entry={entry} key={entry.playerId} mine={entry.playerId === myPlayerId} onOpen={onOpen} />
        ))}
      </ol>
      {me && !meInTop && (
        <ol className="mt-2 border-t border-border pt-3">
          <BoardRow entry={me} mine onOpen={onOpen} />
        </ol>
      )}
    </div>
  )
}

function BoardRow({ entry, mine, onOpen }: { entry: Leaderboard['top'][number]; mine: boolean; onOpen: (playerId: string) => void }) {
  return (
    <li>
      <button
        className={
          mine
            ? 'flex min-h-12 w-full items-center gap-3 rounded-2xl border border-primary bg-primary/10 px-3 py-2.5 text-left'
            : 'flex min-h-12 w-full items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2.5 text-left'
        }
        onClick={() => onOpen(entry.playerId)}
        type="button"
      >
        <span className="w-6 shrink-0 text-center font-mono text-sm font-bold text-muted-foreground tabular-nums">{entry.rank}</span>
        <AvatarPortrait className="shrink-0" look={entry.avatar} size={32} />
        <span className="min-w-0 flex-1 truncate font-bold">
          {entry.nickname}
          {mine && <span className="ml-2 text-[12px] font-semibold text-muted-foreground">tu</span>}
        </span>
        <span className="shrink-0 font-mono font-bold text-wealth tabular-nums">{entry.wealth}</span>
        <span aria-hidden className="size-3 shrink-0 rounded-full bg-wealth" />
      </button>
    </li>
  )
}
