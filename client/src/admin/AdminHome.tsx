import { useQuery } from '@tanstack/react-query'
import { apiGet, describeError } from '@/api/client'
import AdminLogin from '@/admin/AdminLogin'
import { clearSession, useSession, withSession } from '@/shared/session'
import { zoneKindLabel } from '@/shared/zones'

/** Organizer entry: the sign-in screen until there is a session, then the console. */
export default function AdminHome() {
  const session = useSession('admin')
  return session ? <Console /> : <AdminLogin />
}

/**
 * The organizer console. For now it shows the festival and its zones as read from the server;
 * the map editor, the catalog and the Game Master panel arrive with the next slices.
 */
function Console() {
  const world = useQuery({
    queryKey: ['admin', 'world'],
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/world', token)),
  })

  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex h-[54px] shrink-0 items-center justify-between border-b border-border bg-card px-5">
        <span className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
          BeyondFest · {world.data?.festival.name ?? 'Organizator'}
        </span>
        <button className="text-sm font-semibold text-muted-foreground hover:text-foreground" onClick={() => clearSession('admin')} type="button">
          Ieși
        </button>
      </header>

      <section className="flex flex-col gap-4 p-5">
        <h1 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Zone</h1>

        {world.isPending && <p className="text-muted-foreground">Se încarcă festivalul…</p>}
        {world.isError && (
          <p className="text-sm text-destructive" role="alert">
            {describeError(world.error)}
          </p>
        )}

        {world.data && (
          <table className="w-full max-w-3xl border-separate border-spacing-0 overflow-hidden rounded-xl border border-border bg-card text-sm">
            <thead className="text-left text-[11px] tracking-[0.08em] text-muted-foreground uppercase">
              <tr>
                <th className="border-b border-border px-4 py-3 font-bold">Zonă</th>
                <th className="border-b border-border px-4 py-3 font-bold">Tip</th>
                <th className="border-b border-border px-4 py-3 font-bold">Stare</th>
                <th className="border-b border-border px-4 py-3 text-right font-bold">Vârfuri</th>
              </tr>
            </thead>
            <tbody>
              {world.data.zones.map((zone) => (
                <tr key={zone.id}>
                  <td className="border-b border-border/60 px-4 py-3 font-semibold">{zone.name}</td>
                  <td className={zone.kind === 'Forbidden' ? 'border-b border-border/60 px-4 py-3 text-destructive' : 'border-b border-border/60 px-4 py-3 text-type-zone'}>
                    {zoneKindLabel[zone.kind]}
                  </td>
                  <td className="border-b border-border/60 px-4 py-3">
                    {zone.isActive ? <span className="text-ok">Activă</span> : <span className="text-muted-foreground">Oprită</span>}
                  </td>
                  <td className="border-b border-border/60 px-4 py-3 text-right font-mono tabular-nums">{zone.polygon.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  )
}
