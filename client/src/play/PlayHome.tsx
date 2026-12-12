import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiGet, describeError } from '@/api/client'
import JoinPage from '@/play/JoinPage'
import { clearSession, useSession, withSession } from '@/shared/session'
import { Wordmark } from '@/shared/ui'
import { zoneKindLabel } from '@/shared/zones'

/** Participant entry: the join screen until there is a session, then the festival. */
export default function PlayHome() {
  const session = useSession('player')
  return session ? <Lobby /> : <JoinPage />
}

/**
 * What the participant sees right after joining: who they are and the festival read from the
 * server. The AR explorer and the HUD take over this screen in the next slices.
 */
function Lobby() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => withSession('player', (token) => apiGet('/api/me', token)) })
  const world = useQuery({
    queryKey: ['world'],
    queryFn: () => withSession('player', (token) => apiGet('/api/world', token)),
  })

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pt-8 pb-8">
      <header className="flex items-center justify-between">
        <Wordmark className="text-2xl" />
        <button className="h-11 px-2 text-sm font-semibold text-muted-foreground" onClick={() => clearSession('player')} type="button">
          Ieși
        </button>
      </header>

      <section>
        <p className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {world.data ? world.data.festival.name : 'Festival'}
        </p>
        <h1 className="mt-1 text-3xl font-extrabold">{me.data ? `Salut, ${me.data.nickname}` : 'Se încarcă…'}</h1>
      </section>

      {(me.isError || world.isError) && (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive" role="alert">
          {describeError(me.error ?? world.error)}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Zonele festivalului</h2>
        {world.isPending && <p className="text-muted-foreground">Se încarcă zonele…</p>}
        {world.data && world.data.zones.length === 0 && <p className="text-muted-foreground">Nicio zonă deschisă acum.</p>}
        <ul className="flex flex-col gap-2">
          {world.data?.zones.map((zone) => (
            <li className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3" key={zone.id}>
              <span className="font-semibold">{zone.name}</span>
              <span className={zone.kind === 'Forbidden' ? 'text-sm font-semibold text-destructive' : 'text-sm font-semibold text-type-zone'}>
                {zoneKindLabel[zone.kind]}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <Link
        className="mt-auto flex h-14 items-center justify-center rounded-2xl bg-primary text-[17px] font-bold text-primary-foreground"
        to="/play/ar-test"
      >
        Test AR
      </Link>
    </main>
  )
}
