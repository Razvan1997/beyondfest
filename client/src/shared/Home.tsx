import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchHealth } from '@/shared/health'

/** Entry page: where to go, and whether the server behind the public URL answers. */
export default function Home() {
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth, refetchInterval: 15_000 })

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <header>
        <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">RG Digital Technologies</p>
        <h1 className="text-4xl font-extrabold">BeyondFest</h1>
      </header>

      <nav className="flex flex-col gap-3">
        <Link className="rounded-xl bg-primary px-4 py-4 text-center font-bold text-primary-foreground" to="/play">
          Participant
        </Link>
        <Link className="rounded-xl border border-border bg-card px-4 py-4 text-center font-semibold" to="/admin">
          Organizator
        </Link>
        <Link className="rounded-xl border border-border bg-card px-4 py-4 text-center font-semibold" to="/play/ar-test">
          Test AR
        </Link>
      </nav>

      <p className="font-mono text-xs text-muted-foreground">
        {health.isPending && 'server: se verifică…'}
        {health.isError && <span className="text-destructive">server: nu răspunde</span>}
        {health.data && (
          <span>
            server: <span className="text-ok">{health.data.status}</span> · {health.data.version}
          </span>
        )}
      </p>
    </main>
  )
}
