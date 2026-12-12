import type { ClaimResult } from '@/play/game'
import './quests.css'
import { QuestPips, QuestProgress, QuestReward, QuestSeal } from './QuestParts'
import { placesText } from './questKinds'
import { completedByClaim } from './quests'

/**
 * The mission's part of a claim, as the server answered it: one more object counted, or, when
 * this very claim was the last one, the mission completed and what it gave. The mission's reward
 * is never added up here: the tokens shown are the ones the server granted.
 */
export function QuestNote({ result }: { result: ClaimResult }) {
  const quest = result.quest
  if (!quest) return null

  // Only the claim that finished the mission celebrates: not a repeated answer, not a later object.
  if (!result.alreadyClaimed && completedByClaim(quest, result.claimedUtc)) {
    return (
      <section aria-label="Misiune îndeplinită" className="bf-quest-done mt-4 flex flex-col items-center gap-2.5 text-center">
        <span aria-hidden className="bf-quest-done-sheen" />
        <QuestSeal burst />
        <div>
          <p className="text-[11px] font-bold tracking-[0.08em] text-wealth uppercase">Misiune îndeplinită</p>
          <h3 className="text-lg leading-tight font-extrabold">{quest.title}</h3>
        </div>
        <div className="w-full">
          <QuestProgress collected={quest.collected} done from={quest.collected - 1} targetCount={quest.targetCount} />
        </div>
        <div className="flex flex-col items-center">
          <QuestReward lively mode="received" quest={quest} />
        </div>
        <p className="text-[12px] text-muted-foreground">Recompensa de la {quest.npcName} e deja în inventarul tău.</p>
      </section>
    )
  }

  if (quest.state === 'Completed') {
    return (
      <p className="mt-4 rounded-2xl bg-surface-2 px-3 py-2.5 text-sm text-muted-foreground">
        Misiunea „{quest.title}” e deja îndeplinită.
      </p>
    )
  }

  if (quest.state !== 'Accepted') return null

  const left = quest.targetCount - quest.collected
  return (
    <section aria-label="Misiune în curs" className="bf-quest-card mt-4 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0">
          <span className="block text-[11px] font-bold tracking-[0.08em] text-primary uppercase">Misiune</span>
          <span className="block truncate font-bold">{quest.title}</span>
        </p>
        <QuestPips collected={quest.collected} targetCount={quest.targetCount} />
      </div>
      <QuestProgress collected={quest.collected} from={result.alreadyClaimed ? quest.collected : quest.collected - 1} targetCount={quest.targetCount} />
      {/* Found everything after the last winner: nothing more to find, and no reward to promise. */}
      {quest.placesLeft <= 0 ? (
        <p className="text-sm font-semibold text-warn">{placesText(quest)}</p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {left === 1 ? 'Încă unul și misiunea e gata.' : `Mai ai de găsit ${left}.`}
          {placesText(quest) ? ` ${placesText(quest)}` : ''}
        </p>
      )}
    </section>
  )
}
