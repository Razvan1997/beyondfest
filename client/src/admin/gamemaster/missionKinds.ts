import type { components } from '@/api/schema'

export type ObjectiveKind = components['schemas']['ObjectiveKind']

/** What a mission's prefilled texts can mention. */
export type MissionWords = {
  zone: string
  count: number
  resource: string
  /** The window, on the festival's clock: "22:00", "00:00". */
  from: string
  to: string
  /** A duel streak asks for a new opponent for every win. */
  different: boolean
}

export type MissionKind = {
  kind: ObjectiveKind
  label: string
  /** One line under the label, in the picker. */
  hint: string
  title: (words: MissionWords) => string
  line: (words: MissionWords) => string
}

/** Romanian puts "de" between a number and its noun from 20 on: "5 minute", "500 de pași". */
export function counted(value: number, noun: string): string {
  const tail = Math.abs(value) % 100
  return `${value} ${value !== 0 && (tail === 0 || tail >= 20) ? 'de ' : ''}${noun}`
}

/**
 * The missions the organizer can give a character, each with texts already written. The organizer
 * picks one, fills only its numbers and may rewrite the texts. The server counts every kind.
 */
export const MISSION_KINDS: MissionKind[] = [
  {
    kind: 'Collect',
    label: 'Adună obiecte',
    hint: 'Serverul pune obiecte într-o zonă',
    title: ({ zone }) => `Comoara din ${zone}`,
    line: ({ zone, count, resource }) =>
      `Am pierdut ${count} × ${resource} prin ${zone}. Mi le aduci? Primești jetoane, pe care le schimbi la standul de premii.`,
  },
  {
    kind: 'Attend',
    label: 'Fii prezent',
    hint: 'Stă într-o zonă, între două ore',
    title: ({ zone }) => `Fii la ${zone}`,
    line: ({ zone, count, from, to }) =>
      `Vino la ${zone} între ${from} și ${to} și stai acolo cel puțin ${count === 1 ? 'un minut' : counted(count, 'minute')}. Primești jetoane, pe care le schimbi la standul de premii.`,
  },
  {
    kind: 'Steps',
    label: 'Pași',
    hint: 'Merge prin festival',
    title: () => 'Plimbarea festivalului',
    line: ({ count, to }) =>
      `Fă ~${counted(count, 'pași')} prin festival până la ${to}. Îi socotește serverul din drumul tău, cât ai jocul deschis. Primești jetoane, pe care le schimbi la standul de premii.`,
  },
  {
    kind: 'DuelStreak',
    label: 'Dueluri la rând',
    hint: 'Câștigă dueluri, unul după altul',
    title: ({ count }) => `${count} victorii la rând`,
    line: ({ count, to, different }) =>
      `Câștigă ${count} dueluri la rând${different ? ', cu adversari diferiți' : ''}, până la ${to}. Un duel pierdut sau egal o ia de la capăt. Primești jetoane, pe care le schimbi la standul de premii.`,
  },
]

/** What a mission asks, for the organizer's cards: "Adună 3 × Teanc de jetoane", "Stă 5 minute la rând". */
export function objectiveSummary(kind: ObjectiveKind, count: number, resourceName: string | null | undefined): string {
  switch (kind) {
    case 'Collect':
      return `Adună ${count} × ${resourceName ?? 'obiecte'}`
    case 'Attend':
      return `Stă ${count === 1 ? 'un minut' : counted(count, 'minute')} la rând în zonă`
    case 'Steps':
      return `Face ~${counted(count, 'pași')}`
    case 'DuelStreak':
      return `Câștigă ${count} dueluri la rând`
    default:
      return 'Obiectiv necunoscut'
  }
}
