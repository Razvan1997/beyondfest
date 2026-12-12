import type { CSSProperties } from 'react'
import { SpawnArt } from '@/play/map/SpawnArt'
import { formatTokens } from '@/shared/world'
import './quests.css'
import type { Quest } from './quests'

/** Up to this many objects, progress is also drawn as one mark per object. */
const MAX_PIPS = 5

const percent = (done: number, total: number) => `${Math.round((Math.max(0, Math.min(done, total)) / Math.max(1, total)) * 100)}%`

type QuestProgressProps = {
  collected: number
  targetCount: number
  /** Where the bar starts its fill from, so a new object is seen being added. Default: empty. */
  from?: number
  done?: boolean
}

/** How far a mission is, as the server counted it: a bar, and "1 / 2". */
export function QuestProgress({ collected, targetCount, from = 0, done = false }: QuestProgressProps) {
  const style = { '--from': percent(from, targetCount), '--to': percent(collected, targetCount) } as CSSProperties
  return (
    <div
      aria-label={`Progres: ${collected} din ${targetCount}`}
      aria-valuemax={targetCount}
      aria-valuemin={0}
      aria-valuenow={collected}
      className="flex items-center gap-3"
      role="progressbar"
    >
      {/* The key restarts the fill whenever the count changes. */}
      <div className={`bf-quest-bar min-w-0 flex-1 ${done ? 'bf-quest-bar-done' : ''}`}>
        <div className="bf-quest-bar-fill" key={collected} style={style} />
      </div>
      <span className="shrink-0 font-mono text-base font-bold tabular-nums">
        {collected} / {targetCount}
      </span>
    </div>
  )
}

/** One mark per object of a short mission; the found ones are filled. Longer missions show only the bar. */
export function QuestPips({ collected, targetCount }: { collected: number; targetCount: number }) {
  if (targetCount > MAX_PIPS) return null
  return (
    <span aria-hidden className="flex items-center gap-1.5">
      {Array.from({ length: targetCount }, (_, index) => (
        <span className={`bf-quest-pip ${index < collected ? 'bf-quest-pip-on' : ''}`} key={index} style={{ animationDelay: `${index * 90}ms` }}>
          <svg fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2" viewBox="0 0 24 24" width="14">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </span>
      ))}
    </span>
  )
}

type QuestRewardProps = {
  quest: Quest
  /** `promised`: what the mission gives. `received`: what the server gave when it was completed. */
  mode: 'promised' | 'received'
  /** The number jumps in and the lines are centred (the completion moment). */
  lively?: boolean
}

/**
 * A mission's reward: tokens in the wealth colour and, when there is one, the prize. A demo prize
 * says so. In `received` mode a prize that ran out of stock is said plainly, not left out.
 */
export function QuestReward({ quest, mode, lively = false }: QuestRewardProps) {
  const prize = quest.rewardPrize
  const prizeMissed = mode === 'received' && prize !== null && !quest.rewardPrizeGranted
  const row = `flex items-center gap-2 ${lively ? 'justify-center' : ''}`
  return (
    <div className="flex flex-col gap-1.5">
      <p className={row}>
        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-wealth">
          <span className="size-2.5 rounded-full bg-wealth" />
        </span>
        <span className={`font-mono text-lg leading-none font-bold text-wealth tabular-nums ${lively ? 'bf-quest-amount' : ''}`}>
          +{formatTokens(quest.rewardTokens)}
        </span>
      </p>
      {prize && !prizeMissed && (
        <p className={`${row} text-sm`}>
          <span className="flex size-8 shrink-0 items-center justify-center">
            <SpawnArt assetKey={prize.assetKey} kind="Collectible" size={32} />
          </span>
          <span className="min-w-0 text-left leading-tight">
            <span className="block">
              <span className="font-bold">{prize.name}</span>
              <span className="text-muted-foreground"> · {prize.sponsor}</span>
            </span>
            {(prize.isDemo || mode === 'promised') && (
              <span className="block text-[12px]">
                {mode === 'promised' && <span className="text-muted-foreground">cât ține stocul</span>}
                {mode === 'promised' && prize.isDemo && <span className="text-muted-foreground"> · </span>}
                {prize.isDemo && <span className="font-semibold text-warn">premiu demo</span>}
              </span>
            )}
          </span>
        </p>
      )}
      {prizeMissed && prize && (
        <p className={`text-sm text-muted-foreground ${lively ? 'text-center' : ''}`}>
          {prize.name} nu mai era pe stoc: ai primit doar jetoanele.
        </p>
      )}
    </div>
  )
}

const SPARKS: { turn: number; far: number; color: string }[] = [
  { turn: 0, far: 58, color: '#ffd43b' },
  { turn: 42, far: 46, color: '#cdf551' },
  { turn: 88, far: 62, color: '#ffd43b' },
  { turn: 136, far: 44, color: '#ffffff' },
  { turn: 180, far: 56, color: '#cdf551' },
  { turn: 224, far: 48, color: '#ffd43b' },
  { turn: 270, far: 60, color: '#ffffff' },
  { turn: 316, far: 46, color: '#cdf551' },
]

/** The gold disc with a check: "done". With `burst`, sparks fly out of it once. */
export function QuestSeal({ burst = false }: { burst?: boolean }) {
  return (
    <span aria-hidden className="relative flex shrink-0">
      {burst &&
        SPARKS.map((spark) => (
          <span
            className="bf-quest-spark"
            key={spark.turn}
            style={{ '--turn': `${spark.turn}deg`, '--far': `${spark.far}px`, '--spark': spark.color } as CSSProperties}
          />
        ))}
      <span className="bf-quest-seal">
        <svg fill="none" height="28" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2" viewBox="0 0 24 24" width="28">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
    </span>
  )
}

/** A small clock and how long the mission still runs. */
export function TimeLeft({ text }: { text: string | null }) {
  return (
    <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-muted-foreground">
      <svg aria-hidden fill="none" height="13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="13">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </svg>
      {text ?? 's-a încheiat'}
    </span>
  )
}
