import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import { apiGet, describeError } from '@/api/client'
import { useWorldChanged } from '@/api/hub'
import JoinPage from '@/play/JoinPage'
import LeafletWorldMap from '@/shared/LeafletWorldMap'
import { clearSession, useSession, withSession } from '@/shared/session'
import { Wordmark } from '@/shared/ui'
import { markerHtml, resourceKindLabel } from '@/shared/world'

const WORLD_KEY = ['world'] as const

/** Participant entry: the join screen until there is a session, then the festival. */
export default function PlayHome() {
  const session = useSession('player')
  return session ? <Lobby /> : <JoinPage />
}

/**
 * What the participant sees after joining: who they are and the published festival, live.
 * The AR explorer and the HUD take over this screen in the next slices.
 */
function Lobby() {
  const queryClient = useQueryClient()
  const me = useQuery({ queryKey: ['me'], queryFn: () => withSession('player', (token) => apiGet('/api/me', token)) })
  const world = useQuery({
    queryKey: WORLD_KEY,
    queryFn: () => withSession('player', (token) => apiGet('/api/world', token)),
  })
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: WORLD_KEY }), [queryClient])
  const live = useWorldChanged('player', refresh)

  // Participants only ever receive published resources.
  const spawns = (world.data?.spawns ?? []).map((spawn) => ({ ...spawn, status: 'Published' as const }))
  const zoneName = (zoneId: string) => world.data?.zones.find((zone) => zone.id === zoneId)?.name ?? ''

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-6 pt-8 pb-8">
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
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Harta festivalului</h2>
          <span className="flex items-center gap-2 text-[12px] font-semibold text-muted-foreground" role="status">
            <span className={live === 'live' ? 'size-2 rounded-full bg-ok' : live === 'connecting' ? 'size-2 rounded-full bg-warn' : 'size-2 rounded-full bg-destructive'} />
            {live === 'live' ? 'Live' : live === 'connecting' ? 'Se conectează…' : 'Fără legătură live'}
          </span>
        </div>

        {world.isPending && <p className="text-muted-foreground">Se încarcă harta…</p>}
        {world.data && (
          <div className="relative h-72 overflow-hidden rounded-2xl border border-border bg-map">
            <LeafletWorldMap festival={world.data.festival} spawns={spawns} zones={world.data.zones} />
            <span className="pointer-events-none absolute top-2 right-2 z-[1000] rounded-full border border-warn/60 bg-background/85 px-2.5 py-0.5 text-[11px] font-bold text-warn">
              Locație demo
            </span>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Pe hartă acum</h2>
          <span className="font-mono text-sm text-muted-foreground tabular-nums">{spawns.length}</span>
        </div>
        {world.data && spawns.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Organizatorul n-a publicat încă nimic. Ce publică apare aici imediat, fără reîncărcare.
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {spawns.map((spawn) => (
            <li className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3" key={spawn.id}>
              <span aria-hidden className="inline-flex shrink-0" dangerouslySetInnerHTML={{ __html: markerHtml(spawn.kind, 'Published', false) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{spawn.name}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {resourceKindLabel[spawn.kind]} · {zoneName(spawn.zoneId)}
                </span>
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
