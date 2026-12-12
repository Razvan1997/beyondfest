import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { apiGet, describeError } from '@/api/client'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { withSession } from '@/shared/session'
import { PrimaryButton } from '@/shared/ui'
import { formatTokens } from '@/shared/world'
import { duelRules } from './ChallengeCard'
import { isOpen, useChallenge, useCurrentDuel, useDuelOptions, type DuelOptions, type DuelStakeObject } from './duel'
import { Coin, ObjectPicture, VersusBadge } from './parts'
import './duel.css'

/**
 * "Challenge to a duel", shown on another participant's inventory. It opens the sheet where the
 * challenger chooses what they put at stake and what they ask the other to put. When no challenge
 * can be sent, the button is off and says why.
 */
export function ChallengeButton({ playerId, nickname }: { playerId: string; nickname: string }) {
  const [open, setOpen] = useState(false)
  const current = useCurrentDuel()
  const options = useDuelOptions(playerId, true)
  const mine = current.data?.duel
  const reason = isOpen(mine)
    ? mine.status === 'Pending' && mine.iAmChallenger && mine.opponent.player.id === playerId
      ? 'Provocare trimisă. Aștepți răspunsul.'
      : 'Ești deja într-un duel.'
    : (options.data?.blockedMessage ?? (options.isError ? describeError(options.error) : null))

  return (
    <div className="my-3">
      <button
        className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl border-[1.5px] border-primary bg-primary/10 px-5 text-[16px] font-extrabold text-primary transition-opacity active:opacity-80 disabled:border-input disabled:bg-transparent disabled:text-muted-foreground"
        disabled={reason !== null || !options.data}
        onClick={() => setOpen(true)}
        type="button"
      >
        <svg aria-hidden fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="22">
          <path d="M4 4l9 9M4 4v3.5M4 4h3.5M20 4l-9 9M20 4v3.5M20 4h-3.5" />
          <path d="M6.5 15.5l2 2M5 20l2.5-3.5M17.5 15.5l-2 2M19 20l-2.5-3.5" />
        </svg>
        Provoacă la duel
      </button>
      {reason && <p className="mt-1.5 text-center text-[13px] font-semibold text-muted-foreground">{reason}</p>}
      {open && options.data && !reason && (
        <ChallengeSheet nickname={nickname} onClose={() => setOpen(false)} options={options.data} playerId={playerId} />
      )}
    </div>
  )
}

/** The token amounts offered as a stake: a few round ones, and everything the player has free. */
function tokenChoices(free: number): number[] {
  const round = [0, 5, 10, 20, 50].filter((amount) => amount <= free)
  return free > 0 && !round.includes(free) ? [...round, free] : round
}

function ChallengeSheet({ options, playerId, nickname, onClose }: { options: DuelOptions; playerId: string; nickname: string; onClose: () => void }) {
  const challenge = useChallenge()
  const me = useQuery({ queryKey: ['me'], queryFn: () => withSession('player', (token) => apiGet('/api/me', token)) })
  const [myTokens, setMyTokens] = useState(0)
  const [theirTokens, setTheirTokens] = useState(0)
  const [myObjects, setMyObjects] = useState<string[]>([])
  const [theirObjects, setTheirObjects] = useState<string[]>([])
  const friendly = myTokens === 0 && theirTokens === 0 && myObjects.length === 0 && theirObjects.length === 0

  const send = () =>
    challenge.mutate(
      { opponentId: playerId, myTokens, myPrizeIds: myObjects, theirTokens, theirPrizeIds: theirObjects },
      { onSuccess: onClose },
    )

  return createPortal(
    <div aria-label={`Duel cu ${nickname}`} aria-modal className="bf-duel-arena fixed inset-0 z-[2100] flex flex-col text-foreground" role="dialog">
      <header className="flex h-14 shrink-0 items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        <button
          aria-label="Închide"
          className="flex size-11 items-center justify-center rounded-full border border-border bg-card/80 active:opacity-80"
          onClick={onClose}
          type="button"
        >
          <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 16 16" width="18">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
        <p className="flex-1 pr-11 text-center text-[13px] font-extrabold tracking-[0.18em] uppercase">Provoacă la duel</p>
      </header>

      <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto px-4 pb-4">
        <div className="flex items-center justify-center gap-3 py-2">
          <div className="bf-duel-from-left flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <span className="bf-duel-ring-me">
              <AvatarPortrait className="block" look={me.data?.avatar} size={64} />
            </span>
            <span className="text-[15px] font-extrabold">Tu</span>
          </div>
          <VersusBadge />
          <div className="bf-duel-from-right flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <span className="bf-duel-ring-them">
              <AvatarPortrait className="block" look={options.opponent.avatar} size={64} />
            </span>
            <span className="max-w-full truncate text-[15px] font-extrabold">{nickname}</span>
          </div>
        </div>

        <StakePicker
          free={options.mine.freeTokens}
          maxObjects={options.maxObjects}
          noObjects="Nu ai obiecte libere de pus în joc."
          noTokens="Nu ai jetoane libere."
          objects={options.mine.objects}
          onObjects={setMyObjects}
          onTokens={setMyTokens}
          picked={myObjects}
          title="Tu pui în joc"
          tokens={myTokens}
        />
        <StakePicker
          free={options.theirs.freeTokens}
          maxObjects={options.maxObjects}
          noObjects={`${nickname} nu are obiecte libere.`}
          noTokens={`${nickname} nu are jetoane libere.`}
          objects={options.theirs.objects}
          onObjects={setTheirObjects}
          onTokens={setTheirTokens}
          picked={theirObjects}
          title={`Îi ceri lui ${nickname} să pună`}
          tokens={theirTokens}
        />

        <p className="mt-4 text-sm leading-snug text-muted-foreground">{duelRules}</p>
      </div>

      <footer className="shrink-0 border-t border-border bg-card/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] backdrop-blur">
        <div className="mx-auto w-full max-w-md">
          {challenge.isError && (
            <p className="mb-2 text-sm font-semibold text-destructive" role="alert">
              {describeError(challenge.error)}
            </p>
          )}
          <p className="mb-2 text-[13px] font-semibold text-muted-foreground">
            {friendly
              ? 'Duel amical: nu se pune nimic în joc.'
              : `Dacă pierzi, dai ce ai pus tu. Dacă pierde ${nickname}, primești ce i-ai cerut. ${nickname} trebuie să accepte.`}
          </p>
          <PrimaryButton busy={challenge.isPending} onClick={send} type="button">
            Trimite provocarea
          </PrimaryButton>
        </div>
      </footer>
    </div>,
    document.body,
  )
}

function StakePicker({
  title,
  free,
  tokens,
  onTokens,
  objects,
  picked,
  onObjects,
  maxObjects,
  noTokens,
  noObjects,
}: {
  title: string
  free: number
  tokens: number
  onTokens: (tokens: number) => void
  objects: DuelStakeObject[]
  picked: string[]
  onObjects: (ids: string[]) => void
  maxObjects: number
  noTokens: string
  noObjects: string
}) {
  const toggle = (id: string) => {
    if (picked.includes(id)) onObjects(picked.filter((other) => other !== id))
    else if (picked.length < maxObjects) onObjects([...picked, id])
  }

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/70 p-3.5">
      <h3 className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{title}</h3>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {free > 0 ? (
          tokenChoices(free).map((amount) => (
            <button aria-pressed={tokens === amount} className="bf-duel-chip" key={amount} onClick={() => onTokens(amount)} type="button">
              {amount > 0 && <Coin size={16} />}
              {amount === 0 ? 'Fără jetoane' : amount}
            </button>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">{noTokens}</p>
        )}
      </div>
      {free > 0 && <p className="mt-1.5 text-[12px] text-muted-foreground">Libere acum: {formatTokens(free)}</p>}

      <div className="mt-3 flex flex-col gap-2">
        {objects.length === 0 && <p className="text-sm text-muted-foreground">{noObjects}</p>}
        {objects.map((object) => (
          <button aria-pressed={picked.includes(object.prizeId)} className="bf-duel-object" key={object.prizeId} onClick={() => toggle(object.prizeId)} type="button">
            <ObjectPicture assetKey={object.assetKey} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{object.name}</span>
              <span className="block truncate text-[12px] text-muted-foreground">
                {object.sponsor}
                {object.isDemo && ' · premiu demo'}
              </span>
            </span>
            <span className="bf-duel-check">
              <svg aria-hidden fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" viewBox="0 0 16 16" width="14">
                <path d="M3 8.5l3.2 3.2L13 5" />
              </svg>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
