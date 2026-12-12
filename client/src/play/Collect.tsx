import type { ReactNode } from 'react'
import { describeError } from '@/api/client'
import { useClaim, type ClaimResult, type OwnedItem, type OwnedPrize } from '@/play/game'
import { SpawnArt } from '@/play/map/SpawnArt'
import { distanceMeters, nextTo, type PlayerLocation } from '@/play/position'
import { QuestNote } from '@/play/quests/QuestNote'
import { PrimaryButton } from '@/shared/ui'
import { formatTokens, type MapSpawn } from '@/shared/world'

const secondaryButton =
  'flex h-12 items-center justify-center rounded-2xl border border-input px-3 text-sm font-bold active:bg-surface-2'

function where(location: PlayerLocation, spawn: MapSpawn): { text: string; inReach: boolean } {
  const { position } = location
  if (!position) {
    if (location.gps === 'asking') return { text: 'Căutăm semnalul GPS…', inReach: false }
    if (location.gps === 'denied') return { text: 'Locația e blocată în browser. Poți folosi locația demo.', inReach: false }
    if (location.gps === 'unavailable') return { text: 'Nu primim poziția de la telefon. Poți folosi locația demo.', inReach: false }
    return { text: 'Nu știm încă unde ești.', inReach: false }
  }

  const distance = Math.round(distanceMeters(position, spawn.position))
  if (distance <= spawn.radiusMeters) {
    return { text: `Ești la ~${distance} m${position.isDemo ? ' (locație demo)' : ''}. E în raza ta.`, inReach: true }
  }
  if (!position.isDemo && location.gpsOutside) {
    return { text: 'GPS-ul te arată în afara festivalului demo. Poți folosi locația demo.', inReach: false }
  }
  return { text: `Ești la ~${distance} m. Apropie-te la ${spawn.radiusMeters} m.`, inReach: false }
}

type ClaimActionProps = {
  spawn: MapSpawn
  location: PlayerLocation
  onClaimed: (result: ClaimResult, spawn: MapSpawn) => void
  /** False while the camera screen's close-up rule (1-2 m in AR) does not allow it yet. Default: allowed. */
  allowed?: boolean
  /** Shown in place of the GPS distance once the GPS says the object is in reach: the rule that decides now. */
  note?: ReactNode
}

/**
 * What the participant can do with the selected resource. The distance shown here is a hint;
 * the server checks the position again and decides what the chest gives.
 */
export function ClaimAction({ spawn, location, onClaimed, allowed = true, note }: ClaimActionProps) {
  const claim = useClaim()

  if (spawn.kind === 'Npc') {
    return <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted-foreground">Personaj al festivalului.</p>
  }

  if (spawn.claimed) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm font-semibold">
        <svg aria-hidden className="text-ok" fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" viewBox="0 0 24 24" width="18">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
        E deja în inventarul tău.
      </p>
    )
  }

  const { text, inReach } = where(location, spawn)
  const position = location.position

  return (
    <div className="flex flex-col gap-2.5">
      {note && inReach ? (
        note
      ) : (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {text}
        </p>
      )}
      {claim.isError && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(claim.error)}
        </p>
      )}
      <PrimaryButton
        busy={claim.isPending}
        // The button a tap on the object presses, when the rule allows it.
        data-object-action
        disabled={!inReach || !position || !allowed}
        onClick={() => {
          if (!position) return
          // The answer reaches the screen even when this button is gone by then: a world reload (someone
          // took the last opening, the organizer changed something) can drop the chest from the list
          // before the answer arrives, and a callback given to mutate() would then never run. The
          // participant must still see the lid open and what they received. A refusal shows above.
          claim.mutateAsync({ spawnId: spawn.id, position }).then(
            (result) => onClaimed(result, spawn),
            () => {},
          )
        }}
        type="button"
      >
        {spawn.kind === 'Chest' ? 'Deschide cufărul' : 'Ia jetoanele'}
      </PrimaryButton>
      {!inReach && (
        <div className={location.gps === 'off' ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
          {location.gps === 'off' && (
            <button className={secondaryButton} onClick={location.startGps} type="button">
              Folosește GPS-ul
            </button>
          )}
          <button
            className={secondaryButton}
            onClick={() => {
              claim.reset()
              location.setDemo(nextTo(spawn.position))
            }}
            type="button"
          >
            Mergi aici · locație demo
          </button>
        </div>
      )}
    </div>
  )
}

/** Tokens received at once (from one chest): their picture and how many. */
export function ItemRow({ item }: { item: OwnedItem }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-surface-2 p-2.5">
      <span className="flex size-12 shrink-0 items-center justify-center">
        <SpawnArt assetKey={item.assetKey} kind="Collectible" size={44} />
      </span>
      <span className="min-w-0 flex-1 truncate font-bold">{item.name}</span>
      <span className="shrink-0 font-mono text-xl font-bold text-wealth tabular-nums">
        {/* Tokens spent on prizes or lost in a duel are negative entries. */}
        {item.value < 0 ? `−${-item.value}` : `+${item.value}`}
      </span>
    </li>
  )
}

/**
 * One real-world prize. It is not counted in tokens, so it shows where to pick it up instead of a number.
 * A demo prize is fictional and says so.
 */
export function PrizeRow({ prize }: { prize: OwnedPrize }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-dashed border-input p-2.5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2">
        <svg aria-hidden fill="none" height="28" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="28">
          <path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6Z" />
          <path d="M9.5 10h4v2.5a2 2 0 0 1-4 0V10Zm4 .5h.8a1 1 0 0 1 0 2h-.8" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{prize.name}</span>
        <span className="block truncate text-sm text-muted-foreground">
          {prize.sponsor} · {prize.pickedUp ? 'Ridicat' : `De ridicat de la: ${prize.pickupZoneName}`}
        </span>
        {prize.isDemo && <span className="mt-0.5 block text-[12px] font-semibold text-warn">Premiu</span>}
      </span>
    </li>
  )
}

/** What a claim gave, as the server answered it. */
export function RewardCard({ result, title, onClose }: { result: ClaimResult; title: string; onClose: () => void }) {
  return (
    <div aria-label="Recompensă" aria-modal className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/60 p-3 sm:items-center" role="dialog">
      <div className="bf-rise w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl">
        <p className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {result.alreadyClaimed ? 'Era deja al tău' : 'Ai primit'}
        </p>
        <h2 className="mt-1 text-2xl font-extrabold">{title}</h2>
        <ul className="mt-4 flex flex-col gap-2">
          {result.items.map((item) => (
            <ItemRow item={item} key={item.id} />
          ))}
          {result.prizes.map((prize) => (
            <PrizeRow key={prize.id} prize={prize} />
          ))}
        </ul>
        {/* When the object belongs to a mission: one more counted, or the mission completed and what it gave. */}
        <QuestNote result={result} />
        <p className="mt-4 flex items-baseline justify-between border-t border-border pt-3">
          <span className="text-sm text-muted-foreground">Ai acum</span>
          <span className="font-mono text-2xl font-bold text-wealth tabular-nums">{formatTokens(result.wealth)}</span>
        </p>
        <PrimaryButton autoFocus className="mt-4" onClick={onClose} type="button">
          Continuă
        </PrimaryButton>
      </div>
    </div>
  )
}
