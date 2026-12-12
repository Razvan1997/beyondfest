import { lazy, Suspense, useState } from 'react'
import AdminLogin from '@/admin/AdminLogin'
import WorldEditor from '@/admin/WorldEditor'
import { useSession } from '@/shared/session'

const GameMasterPanel = lazy(() => import('@/admin/gamemaster/GameMasterPanel'))
const QuestionsPanel = lazy(() => import('@/admin/questions/QuestionsPanel'))
const ExchangePanel = lazy(() => import('@/admin/exchange/ExchangePanel'))
const PlayersPanel = lazy(() => import('@/admin/players/PlayersPanel'))

const SECTIONS = [
  { key: 'world', label: 'Hartă' },
  { key: 'gamemaster', label: 'Game Master' },
  { key: 'questions', label: 'Întrebări duel' },
  { key: 'exchange', label: 'Premii' },
  { key: 'players', label: 'Festivalieri' },
] as const

type SectionKey = (typeof SECTIONS)[number]['key']

/** Organizer entry: the sign-in screen until there is a session, then the console. */
export default function AdminHome() {
  const session = useSession('admin')
  return session ? <Console /> : <AdminLogin />
}

/** The organizer's console: one section at a time under a row of tabs. */
function Console() {
  const [section, setSection] = useState<SectionKey>('world')

  return (
    <div className="flex h-dvh flex-col">
      {/* On a phone the sections do not fit in one row: the row scrolls sideways, the page never does. */}
      <nav
        aria-label="Secțiuni"
        className="flex h-12 shrink-0 items-stretch gap-1 overflow-x-auto overscroll-x-contain border-b border-border bg-background px-2 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden"
      >
        {SECTIONS.map((item) => (
          <button
            aria-current={section === item.key ? 'page' : undefined}
            className={
              section === item.key
                ? 'shrink-0 border-b-2 border-primary px-3 text-sm font-bold whitespace-nowrap text-foreground'
                : 'shrink-0 border-b-2 border-transparent px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground'
            }
            key={item.key}
            onClick={() => setSection(item.key)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </nav>
      {/* The map stays mounted while another section is open, so it is not loaded again on return. */}
      <div className={section === 'world' ? 'min-h-0 flex-1' : 'hidden'}>
        <WorldEditor />
      </div>
      {section !== 'world' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<p className="p-8 text-muted-foreground">Se încarcă…</p>}>
            {section === 'gamemaster' && <GameMasterPanel />}
            {section === 'questions' && <QuestionsPanel />}
            {section === 'exchange' && <ExchangePanel />}
            {section === 'players' && <PlayersPanel />}
          </Suspense>
        </div>
      )}
    </div>
  )
}
