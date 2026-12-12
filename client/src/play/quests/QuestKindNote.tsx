import { placesGone, placesText, progressText } from './questKinds'
import type { Quest } from './quests'
import { countsPositions, useQuestPositionRefusal } from './questPosition'

/**
 * The lines a mission needs besides its objective: its progress in its own unit, how the server
 * counts it, and the places left. A Collect mission's progress is its bar and pips, so it only gets
 * the places.
 */
export function QuestKindNote({ quest, demoLocation = false }: { quest: Quest; demoLocation?: boolean }) {
  const refusal = useQuestPositionRefusal()
  const running = quest.state === 'Accepted'
  const open = quest.state !== 'Completed' && !placesGone(quest)
  const places = placesText(quest)

  return (
    <div className="flex flex-col gap-1 text-[13px] leading-snug empty:hidden">
      {running && quest.objectiveKind !== 'Collect' && <p className="font-mono text-[15px] font-bold tabular-nums">{progressText(quest)}</p>}
      {open && quest.objectiveKind === 'Attend' && (
        <p className="text-muted-foreground">
          Serverul numără minutele din pozițiile trimise de telefon, cât ai jocul deschis. Dacă ieși din zonă, numărătoarea o ia de la capăt.
        </p>
      )}
      {open && running && quest.objectiveKind === 'Attend' && <p className="text-muted-foreground">Ține ecranul pornit cât stai aici.</p>}
      {open && quest.objectiveKind === 'Steps' && (
        <p className="text-muted-foreground">Pași estimați din distanța parcursă cât ai jocul deschis, nu de un pedometru.</p>
      )}
      {open && running && quest.objectiveKind === 'Steps' && demoLocation && (
        <p className="font-semibold text-warn">Locația demo nu se numără la pași: merg doar pașii făcuți cu GPS-ul pornit.</p>
      )}
      {open && quest.objectiveKind === 'DuelStreak' && (
        <p className="text-muted-foreground">Contează duelurile terminate de când ai acceptat. Un duel pierdut sau egal o ia de la 0.</p>
      )}
      {open && running && quest.progressNote && <p className="font-semibold text-warn">{quest.progressNote}</p>}
      {open && countsPositions(quest) && refusal && <p className="text-muted-foreground">{refusal}</p>}
      {places && <p className={placesGone(quest) ? 'font-semibold text-warn' : 'text-muted-foreground'}>{places}</p>}
    </div>
  )
}
