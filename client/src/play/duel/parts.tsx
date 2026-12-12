import { useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { formatTokens } from '@/shared/world'
import { stakeIsEmpty, type DuelSide, type DuelStake, type DuelStakeObject } from './duel'
import './duel.css'

/** A token, drawn: a gold coin. */
export function Coin({ size = 18 }: { size?: number }) {
  return <span aria-hidden className="bf-duel-coin" style={{ width: size, height: size }} />
}

/**
 * The picture of an object (a voucher, a cap…). The pictures are made apart from this screen; where
 * one is missing, a plain drawn gift stands in.
 */
export function ObjectPicture({ assetKey, size = 44 }: { assetKey: string; size?: number }) {
  const [missing, setMissing] = useState(false)
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-2"
      style={{ width: size, height: size }}
    >
      {missing ? (
        <svg aria-hidden fill="none" height={size * 0.58} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24" width={size * 0.58}>
          <path d="M4 11h16v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8Z" />
          <path d="M3 7.5h18V11H3zM12 7.5V20" />
          <path d="M12 7.5c-1.2-3-5.2-3.3-5.2-1 0 1 1.6 1 5.2 1Zm0 0c1.2-3 5.2-3.3 5.2-1 0 1-1.6 1-5.2 1Z" />
        </svg>
      ) : (
        <img alt="" className="size-full object-contain" draggable={false} onError={() => setMissing(true)} src={`/models/markers/${assetKey}.png`} />
      )}
    </span>
  )
}

/** What one player risks, compact: the tokens and a small picture for every object. */
export function StakeLine({ stake, className }: { stake: DuelStake; className?: string }) {
  if (stakeIsEmpty(stake)) {
    return <span className={cn('text-[13px] font-semibold text-muted-foreground', className)}>nimic în joc</span>
  }

  return (
    <span className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {stake.tokens > 0 && (
        <span className="inline-flex items-center gap-1 font-mono text-[15px] font-bold text-wealth tabular-nums">
          <Coin size={16} />
          {stake.tokens}
        </span>
      )}
      {stake.objects.map((object) => (
        <span className="inline-flex items-center" key={object.prizeId} title={object.name}>
          <ObjectPicture assetKey={object.assetKey} size={26} />
          <span className="sr-only">{object.name}</span>
        </span>
      ))}
    </span>
  )
}

/** What one player risks, in full: a row for the tokens and one for every object. */
export function StakeList({ stake, emptyText }: { stake: DuelStake; emptyText: string }) {
  if (stakeIsEmpty(stake)) return <p className="text-sm text-muted-foreground">{emptyText}</p>
  return (
    <ul className="flex flex-col gap-1.5">
      {stake.tokens > 0 && (
        <li className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2">
            <Coin size={20} />
          </span>
          <span className="font-mono text-lg font-bold text-wealth tabular-nums">{formatTokens(stake.tokens)}</span>
        </li>
      )}
      {stake.objects.map((object) => (
        <ObjectRow key={object.prizeId} object={object} />
      ))}
    </ul>
  )
}

export function ObjectRow({ object, className }: { object: DuelStakeObject; className?: string }) {
  return (
    <li className={cn('flex items-center gap-2.5', className)}>
      <ObjectPicture assetKey={object.assetKey} size={36} />
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold">{object.name}</span>
        {object.isDemo && <span className="block text-[11px] font-semibold text-warn">Premiu demo · fără valoare reală</span>}
      </span>
    </li>
  )
}

/** A player's mistakes: three slots, one filled in for every wrong or missing answer. */
export function MistakeMarks({ mistakes, max, className }: { mistakes: number; max: number; className?: string }) {
  return (
    <span aria-label={`Greșeli ${mistakes} din ${max}`} className={cn('flex items-center gap-1', className)} role="img">
      {Array.from({ length: max }, (_, index) => (
        <span className="bf-duel-mark" data-on={index < mistakes} key={index}>
          <svg aria-hidden fill="none" height="12" stroke="currentColor" strokeLinecap="round" strokeWidth="3" viewBox="0 0 12 12" width="12">
            <path d="M2 2l8 8M10 2l-8 8" />
          </svg>
        </span>
      ))}
    </span>
  )
}

/** One of the two players at the top of the duel: avatar, name, mistakes and a line under them. */
export function Fighter({
  side,
  who,
  max,
  children,
  size = 64,
}: {
  side: DuelSide
  who: 'me' | 'them'
  max: number
  children?: ReactNode
  size?: number
}) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center', who === 'me' ? 'bf-duel-from-left' : 'bf-duel-from-right')}>
      <span className={who === 'me' ? 'bf-duel-ring-me' : 'bf-duel-ring-them'} data-out={side.isOut}>
        <AvatarPortrait className="block" look={side.player.avatar} size={size} />
      </span>
      <span className="max-w-full truncate text-[15px] leading-tight font-extrabold">{who === 'me' ? 'Tu' : side.player.nickname}</span>
      <MistakeMarks max={max} mistakes={side.mistakes} />
      <span className="text-[11px] font-bold tracking-[0.06em] text-muted-foreground uppercase">
        Greșeli {side.mistakes}/{max}
      </span>
      {children}
    </div>
  )
}

export function VersusBadge({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('bf-duel-vs', className)}>
      <span>VS</span>
    </span>
  )
}

/** A bar that empties in the given time, starting from a part of its width. Restart it with a new `key`. */
export function DrainBar({ className, fromFraction, ms }: { className?: string; fromFraction: number; ms: number }) {
  const style = { '--bf-duel-from': String(Math.max(0, Math.min(1, fromFraction))), animationDuration: `${Math.max(0, ms)}ms` } as CSSProperties
  return <span className={className} style={style} />
}
