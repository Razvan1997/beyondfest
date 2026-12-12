import { describeError } from '@/api/client'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { PrimaryButton } from '@/shared/ui'
import { stakeIsEmpty, useAccept, useCancel, useDecline, type Duel, type DuelSide } from './duel'
import { DrainBar, StakeList, VersusBadge } from './parts'
import { useMsLeft } from './time'

/** The rules, said once where a duel is offered. */
export const duelRules =
  'Primiți aceleași întrebări, fiecare în ritmul lui. Ai voie să greșești de 3 ori; a treia greșeală pierde duelul. Cine pierde dă celuilalt ce a pus în joc.'

function Corner({ side, who }: { side: DuelSide; who: 'me' | 'them' }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col items-center gap-1.5 ${who === 'me' ? 'bf-duel-from-left' : 'bf-duel-from-right'}`}>
      <span className={who === 'me' ? 'bf-duel-ring-me' : 'bf-duel-ring-them'}>
        <AvatarPortrait className="block" look={side.player.avatar} size={68} />
      </span>
      <span className="max-w-full truncate text-base font-extrabold">{who === 'me' ? 'Tu' : side.player.nickname}</span>
    </div>
  )
}

/** What one of the two puts at stake, on the full width of the card so names are not cut. */
function StakePanel({ side, who }: { side: DuelSide; who: 'me' | 'them' }) {
  return (
    <div className={`rounded-2xl border border-l-[3px] border-border bg-background/60 p-3 ${who === 'me' ? 'border-l-primary' : 'border-l-type-npc'}`}>
      <p className="mb-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
        {who === 'me' ? (
          'Tu pui în joc'
        ) : (
          <>
            <span className="tracking-normal text-foreground normal-case">{side.player.nickname}</span> pune în joc
          </>
        )}
      </p>
      <StakeList emptyText="Nimic" stake={side.stake} />
    </div>
  )
}

/**
 * A challenge nobody answered yet, as either of the two sees it: who against whom, what each puts
 * at stake, and what they can do about it (accept or refuse; withdraw).
 */
export function ChallengeCard({ duel, updatedAt }: { duel: Duel; updatedAt: number }) {
  const accept = useAccept()
  const decline = useDecline()
  const cancel = useCancel()
  const expiresAt = duel.expiresInMs === null ? null : updatedAt + duel.expiresInMs
  const msLeft = useMsLeft(expiresAt)
  const seconds = Math.ceil(msLeft / 1000)
  const failed = accept.error ?? decline.error ?? cancel.error
  const busy = accept.isPending || decline.isPending || cancel.isPending
  const friendly = stakeIsEmpty(duel.me.stake) && stakeIsEmpty(duel.opponent.stake)

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-[11px] font-bold tracking-[0.1em] text-primary uppercase">Duel</p>
        <h2 className="mt-0.5 text-2xl leading-tight font-extrabold text-balance">
          {duel.iAmChallenger ? `Aștepți răspunsul lui ${duel.opponent.player.nickname}` : `${duel.opponent.player.nickname} te provoacă la duel!`}
        </h2>
      </div>

      <div className="flex items-center gap-2">
        <Corner side={duel.me} who="me" />
        <VersusBadge />
        <Corner side={duel.opponent} who="them" />
      </div>

      <div className="flex flex-col gap-2">
        <StakePanel side={duel.me} who="me" />
        <StakePanel side={duel.opponent} who="them" />
      </div>

      <p className="text-sm leading-snug text-muted-foreground">
        {friendly && <strong className="font-bold text-foreground">Duel amical: nu se pune nimic în joc. </strong>}
        {duelRules}
      </p>

      {expiresAt !== null && (
        <div>
          <div className="bf-duel-expiry">
            <DrainBar fromFraction={(duel.expiresInMs ?? 0) / 120_000} key={updatedAt} ms={duel.expiresInMs ?? 0} />
          </div>
          <p className="mt-1.5 text-[13px] font-semibold text-muted-foreground tabular-nums">
            {seconds > 0 ? `Provocarea expiră în ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Provocarea a expirat.'}
          </p>
        </div>
      )}

      {failed && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(failed)}
        </p>
      )}

      {duel.iAmChallenger ? (
        <button
          className="h-12 w-full rounded-2xl border border-input text-[15px] font-bold text-foreground active:opacity-80 disabled:opacity-60"
          disabled={busy}
          onClick={() => cancel.mutate(duel.id)}
          type="button"
        >
          Retrage provocarea
        </button>
      ) : (
        <div className="flex gap-2.5">
          <button
            className="h-14 flex-1 rounded-2xl border border-input text-[16px] font-bold text-foreground active:opacity-80 disabled:opacity-60"
            disabled={busy}
            onClick={() => decline.mutate(duel.id)}
            type="button"
          >
            Refuză
          </button>
          <PrimaryButton busy={accept.isPending} className="flex-[1.4]" disabled={busy} onClick={() => accept.mutate(duel.id)} type="button">
            Acceptă
          </PrimaryButton>
        </div>
      )}
    </div>
  )
}
