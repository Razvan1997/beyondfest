import type { Quest } from './quests'
import { countsPositions, useQuestPositionRefusal } from './questPosition'

/** Romanian puts "de" between a number and its noun from 20 on: "5 minute", "500 de pași". */
function counted(value: number, noun: string): string {
  const tail = Math.abs(value) % 100
  return `${value} ${value !== 0 && (tail === 0 || tail >= 20) ? 'de ' : ''}${noun}`
}

/** How far the participant is, in the quest's own unit: "3 din 5 minute", "~340 din 500 de pași". */
function progressText(quest: Quest): string | null {
  switch (quest.objectiveKind) {
    case 'Attend':
      return `${quest.collected} din ${counted(quest.targetCount, 'minute')}`
    case 'Steps':
      return `~${quest.collected} din ${counted(quest.targetCount, 'pași')}`
    case 'DuelStreak':
      return `${quest.collected} din ${quest.targetCount}`
    default:
      return null
  }
}

/** "mai sunt 3 locuri", "mai e un loc", or that the places are gone. Null for a finished quest. */
function placesText(quest: Quest): string | null {
  if (quest.state === 'Completed') return null
  if (quest.placesLeft <= 0) return 'S-au dus toate locurile: misiunea și-a găsit câștigătorii.'
  return quest.placesLeft === 1 ? 'Mai e un singur loc.' : `Mai sunt ${counted(quest.placesLeft, 'locuri')}.`
}

/**
 * The lines a mission needs besides its objective: its progress in words, how the server counts it
 * and how many places are left. Collect missions only get the places: their progress is the bar.
 */
export function QuestKindNote({ quest, demoLocation = false }: { quest: Quest; demoLocation?: boolean }) {
  const refusal = useQuestPositionRefusal()
  const running = quest.state === 'Accepted'
  const progress = running ? progressText(quest) : null
  const places = placesText(quest)

  return (
    <div className="flex flex-col gap-1 text-[13px] leading-snug">
      {progress && <p className="font-mono text-[15px] font-bold tabular-nums">{progress}</p>}
      {quest.objectiveKind === 'Attend' && quest.state !== 'Completed' && (
        <p className="text-muted-foreground">Serverul numără minutele din pozițiile trimise de telefon, cât ai jocul deschis. Dacă ieși din zonă, numărătoarea o ia de la capăt.</p>
      )}
      {quest.objectiveKind === 'Steps' && quest.state !== 'Completed' && (
        <p className="text-muted-foreground">Pași estimați din distanța parcursă cât ai jocul deschis, nu de un pedometru.</p>
      )}
      {quest.objectiveKind === 'Steps' && running && demoLocation && (
        <p className="font-semibold text-warn">Locația demo nu se numără la pași: merg doar pașii făcuți cu GPS-ul pornit.</p>
      )}
      {countsPositions(quest) && refusal && <p className="font-semibold text-warn">{refusal}</p>}
      {places && <p className={quest.placesLeft <= 0 ? 'font-semibold text-warn' : 'text-muted-foreground'}>{places}</p>}
    </div>
  )
}
