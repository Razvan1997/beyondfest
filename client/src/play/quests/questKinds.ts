import type { Quest } from './quests'

/** Below this many places left, the card says how many. */
const FEW_PLACES = 5

/** Romanian puts "de" between a number and its noun from 20 on: "5 minute", "500 de pași". */
export function counted(value: number, noun: string): string {
  const tail = Math.abs(value) % 100
  return `${value} ${value !== 0 && (tail === 0 || tail >= 20) ? 'de ' : ''}${noun}`
}

/** What a mission's progress counts. `collected` means each of these, by kind. */
export function progressUnit(quest: Quest): string {
  switch (quest.objectiveKind) {
    case 'Attend':
      return 'minute'
    case 'Steps':
      return 'pași'
    case 'DuelStreak':
      return 'victorii la rând'
    default:
      return 'obiecte'
  }
}

/** How far the participant is, in the mission's own unit: "3 din 5 minute", "~340 din 500 de pași". */
export function progressText(quest: Quest): string {
  const approx = quest.objectiveKind === 'Steps' ? '~' : ''
  return `${approx}${quest.collected} din ${counted(quest.targetCount, progressUnit(quest))}`
}

/** The mission still runs, but its winners are all there: nobody else can be rewarded. */
export function placesGone(quest: Quest): boolean {
  return quest.state !== 'Completed' && quest.placesLeft <= 0
}

/** What the card says about the places: that they are gone, how many are left when few, or nothing. */
export function placesText(quest: Quest): string | null {
  if (quest.state === 'Completed') return null
  if (placesGone(quest)) {
    return quest.state === 'Accepted'
      ? 'Locurile s-au terminat: misiunea și-a găsit câștigătorii. Ce ai adunat rămâne al tău.'
      : 'Locurile s-au terminat: misiunea și-a găsit câștigătorii.'
  }
  if (quest.placesLeft > FEW_PLACES) return null
  return quest.placesLeft === 1 ? 'Mai e un singur loc.' : `Mai sunt ${counted(quest.placesLeft, 'locuri')}.`
}
