import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { apiGet, apiPost, describeError } from '@/api/client'
import { useWorldChanged, type LiveState } from '@/api/hub'
import LeafletWorldMap from '@/shared/LeafletWorldMap'
import { clearSession, withSession } from '@/shared/session'
import { Wordmark } from '@/shared/ui'
import {
  formatG,
  markerHtml,
  resourceKindLabel,
  spawnStatusLabel,
  type AdminSpawn,
  type AdminWorld,
  type CatalogEntry,
  type LatLng,
  type ResourceKind,
  type SpawnStatus,
} from '@/shared/world'

// Loaded only when a key is configured, so the Google Maps code stays out of the way otherwise.
const GoogleWorldMap = lazy(() => import('@/admin/GoogleWorldMap'))

const WORLD_KEY = ['admin', 'world'] as const
const googleMapsKey = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined)?.trim() || null
const kinds: ResourceKind[] = ['Chest', 'Collectible', 'Npc']

type Notice = { tone: 'error' | 'ok'; text: string }

function unpublishedLabel(count: number): string {
  if (count === 0) return 'Totul e publicat'
  return count === 1 ? '1 schimbare nepublicată' : `${count} schimbări nepublicate`
}

function clock(isoUtc: string): string {
  return new Date(isoUtc).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
}

function gives(entry: CatalogEntry): string {
  return entry.item ? `1 × ${entry.item.name} · ${formatG(entry.item.value)}` : 'Personaj'
}

/** The organizer's world editor: catalog on the left, the map in the middle, properties on the right. */
export default function WorldEditor() {
  const queryClient = useQueryClient()
  const world = useQuery({
    queryKey: WORLD_KEY,
    queryFn: () => withSession('admin', (token) => apiGet('/api/admin/world', token)),
  })
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: WORLD_KEY }), [queryClient])
  const live = useWorldChanged('admin', refresh)

  const [tab, setTab] = useState<ResourceKind>('Chest')
  const [placingKey, setPlacingKey] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [googleFailed, setGoogleFailed] = useState(false)
  const onGoogleUnavailable = useCallback(() => setGoogleFailed(true), [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!placingKey) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPlacingKey(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [placingKey])

  const setWorld = (next: AdminWorld) => queryClient.setQueryData(WORLD_KEY, next)
  const fail = (error: unknown) => setNotice({ tone: 'error', text: describeError(error) })

  const place = useMutation({
    mutationFn: (input: { resourceKey: string; position: LatLng }) =>
      withSession('admin', (token) => apiPost('/api/admin/spawns', input, token)),
    onSuccess: (spawn) => {
      // Shown at once; the count of unpublished changes comes from the server's next snapshot.
      queryClient.setQueryData<AdminWorld>(WORLD_KEY, (old) => (old ? { ...old, spawns: [...old.spawns, spawn] } : old))
      refresh()
      setPlacingKey(null)
      setSelectedId(spawn.id)
      setNotice(null)
    },
    onError: fail,
  })

  const publish = useMutation({
    mutationFn: () => withSession('admin', (token) => apiPost('/api/admin/world/publish', undefined, token)),
    onSuccess: (next) => {
      setWorld(next)
      setNotice({ tone: 'ok', text: 'Publicat. Participanții văd schimbările acum.' })
    },
    onError: fail,
  })

  const remove = useMutation({
    mutationFn: (spawnId: string) => withSession('admin', (token) => apiPost('/api/admin/spawns/remove', { spawnId }, token)),
    onSuccess: setWorld,
    onError: fail,
  })

  if (world.isPending) return <p className="p-6 text-muted-foreground">Se încarcă festivalul…</p>
  if (world.isError) {
    return (
      <p className="p-6 text-sm text-destructive" role="alert">
        {describeError(world.error)}
      </p>
    )
  }

  const { festival, zones, spawns, catalog, unpublishedChanges } = world.data
  const placing = catalog.find((entry) => entry.key === placingKey) ?? null
  const selected = spawns.find((spawn) => spawn.id === selectedId) ?? null
  const zoneName = (zoneId: string) => zones.find((zone) => zone.id === zoneId)?.name ?? '—'
  const useGoogle = googleMapsKey !== null && !googleFailed

  const mapProps = {
    festival,
    zones,
    spawns,
    selectedId,
    placing: placing ? { kind: placing.kind, radiusMeters: placing.defaultRadiusMeters } : null,
    onSelect: (spawnId: string) => {
      setPlacingKey(null)
      setSelectedId(spawnId)
    },
    onMapClick: (position: LatLng) => {
      if (placing) {
        if (!place.isPending) place.mutate({ resourceKey: placing.key, position })
      } else {
        setSelectedId(null)
      }
    },
  }

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex h-[54px] shrink-0 items-center gap-4 border-b border-border bg-card px-5">
        <Wordmark className="text-lg" />
        <span className="border-l border-border pl-4 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {festival.name}
        </span>
        <span className="rounded-lg bg-secondary px-3 py-1.5 text-sm font-semibold">Lume</span>

        <div className="ml-auto flex items-center gap-3">
          <LiveBadge state={live} />
          <span className="rounded-full border border-dashed border-input px-3 py-1 text-sm font-semibold">
            {unpublishedLabel(unpublishedChanges)}
          </span>
          <button
            className="h-9 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40"
            disabled={unpublishedChanges === 0 || publish.isPending}
            onClick={() => publish.mutate()}
            type="button"
          >
            {publish.isPending ? 'Se publică…' : 'Publică'}
          </button>
          <button className="text-sm font-semibold text-muted-foreground hover:text-foreground" onClick={() => clearSession('admin')} type="button">
            Ieși
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[292px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-border bg-card p-4">
          <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Catalog</h2>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background p-1">
            {kinds.map((kind) => (
              <button
                className={
                  kind === tab
                    ? 'h-9 rounded-lg bg-primary text-sm font-bold text-primary-foreground'
                    : 'h-9 rounded-lg text-sm font-semibold text-muted-foreground hover:text-foreground'
                }
                key={kind}
                onClick={() => setTab(kind)}
                type="button"
              >
                {resourceKindLabel[kind]}
              </button>
            ))}
          </div>

          {catalog
            .filter((entry) => entry.kind === tab)
            .map((entry) => {
              const active = entry.key === placingKey
              return (
                <button
                  aria-pressed={active}
                  className={
                    active
                      ? 'relative flex items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3 text-left'
                      : 'relative flex items-center gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-input'
                  }
                  key={entry.key}
                  onClick={() => {
                    setSelectedId(null)
                    setPlacingKey(active ? null : entry.key)
                  }}
                  type="button"
                >
                  <MarkerArt kind={entry.kind} status="Published" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{entry.name}</span>
                    <span className="block text-sm text-muted-foreground">{gives(entry)}</span>
                  </span>
                  {active && (
                    <span className="absolute -top-2 right-3 rounded-full bg-primary px-2 text-[11px] font-bold text-primary-foreground">
                      se plasează
                    </span>
                  )}
                </button>
              )
            })}
          <p className="text-sm text-muted-foreground">Alege o resursă, apoi dă click pe hartă.</p>

          <div className="mt-2 flex items-center justify-between border-t border-border pt-4">
            <h2 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Pe hartă</h2>
            <span className="font-mono text-sm text-muted-foreground tabular-nums">{spawns.length}</span>
          </div>
          {spawns.length === 0 && <p className="text-sm text-muted-foreground">Nimic plasat încă.</p>}
          <ul className="flex flex-col gap-1">
            {spawns.map((spawn) => (
              <li key={spawn.id}>
                <button
                  className={
                    spawn.id === selectedId
                      ? 'flex w-full items-center gap-1 rounded-lg bg-secondary px-2 py-1.5 text-left'
                      : 'flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60'
                  }
                  onClick={() => {
                    setPlacingKey(null)
                    setSelectedId(spawn.id)
                  }}
                  type="button"
                >
                  <MarkerArt kind={spawn.kind} small status={spawn.status} />
                  <span className={spawn.status === 'Disabled' ? 'min-w-0 flex-1 truncate font-semibold text-muted-foreground' : 'min-w-0 flex-1 truncate font-semibold'}>
                    {spawn.name}
                  </span>
                  <StatusBadge status={spawn.status} />
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="relative min-w-0 flex-1 bg-map">
          <div className="absolute inset-0">
            {useGoogle ? (
              <Suspense fallback={<p className="p-6 text-muted-foreground">Se încarcă harta…</p>}>
                <GoogleWorldMap apiKey={googleMapsKey} onUnavailable={onGoogleUnavailable} {...mapProps} />
              </Suspense>
            ) : (
              <LeafletWorldMap {...mapProps} />
            )}
          </div>

          <div className="pointer-events-none absolute top-3 right-3 z-[1000] flex flex-col items-end gap-2">
            <span
              className="rounded-full border border-warn/60 bg-background/85 px-3 py-1 text-[12px] font-bold text-warn"
              title="Festivalul și zonele sunt date de test, așezate peste un loc ales pentru demo."
            >
              Locație demo · zone fictive
            </span>
            {!useGoogle && (
              <span className="rounded-full bg-background/85 px-3 py-1 text-[12px] font-semibold text-muted-foreground">
                {googleMapsKey ? 'Google Maps nu a putut fi încărcat · hartă OpenStreetMap' : 'Hartă OpenStreetMap'}
              </span>
            )}
          </div>
          <div className="pointer-events-none absolute bottom-9 left-3 z-[1000]">
            <Legend />
          </div>

          {notice && (
            <p
              className={
                notice.tone === 'error'
                  ? 'absolute top-3 left-1/2 z-[1000] -translate-x-1/2 rounded-lg border border-destructive bg-background/95 px-4 py-2 text-sm font-semibold text-destructive'
                  : 'absolute top-3 left-1/2 z-[1000] -translate-x-1/2 rounded-lg border border-ok/60 bg-background/95 px-4 py-2 text-sm font-semibold text-ok'
              }
              role={notice.tone === 'error' ? 'alert' : 'status'}
            >
              {notice.text}
            </p>
          )}

          {placing && (
            <p className="pointer-events-none absolute bottom-8 left-1/2 z-[1000] -translate-x-1/2 rounded-lg border border-border bg-popover/95 px-4 py-2 text-sm font-semibold">
              {place.isPending ? 'Se verifică pe server…' : 'Click pe hartă pentru a plasa'}
              <span className="text-muted-foreground"> · </span>
              <kbd className="rounded border border-input px-1.5 py-0.5 font-mono text-[11px]">Esc</kbd> anulează
            </p>
          )}
        </section>

        <aside className="flex w-[320px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-border bg-card p-4">
          <h2 className="border-b border-border pb-3 font-bold">Proprietăți</h2>

          {placing && (
            <>
              <p className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Plasezi</p>
              <div className="flex items-center gap-3">
                <MarkerArt kind={placing.kind} status="Draft" />
                <span>
                  <span className="block text-lg font-extrabold">{placing.name}</span>
                  <span className="block text-sm text-muted-foreground">{gives(placing)}</span>
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-y-2 rounded-xl bg-background p-3 text-sm">
                <dt className="text-muted-foreground">Raza implicită</dt>
                <dd className="font-mono tabular-nums">{placing.defaultRadiusMeters} m</dd>
                <dt className="text-muted-foreground">Se creează ca</dt>
                <dd>Ciornă</dd>
              </dl>
              <p className="text-sm text-muted-foreground">
                Poți plasa doar în zonele festivalului. Serverul verifică poziția: în zonele neautorizate și în afara zonelor refuză.
              </p>
              <button
                className="mt-auto h-11 rounded-xl border border-input text-sm font-bold hover:bg-secondary"
                onClick={() => setPlacingKey(null)}
                type="button"
              >
                Anulează plasarea · Esc
              </button>
            </>
          )}

          {!placing && selected && (
            <SelectedSpawn busy={remove.isPending} onRemove={() => remove.mutate(selected.id)} spawn={selected} zoneName={zoneName(selected.zoneId)} />
          )}

          {!placing && !selected && (
            <p className="text-sm text-muted-foreground">Alege o resursă din catalog ca s-o plasezi, sau un marcaj de pe hartă ca să-i vezi detaliile.</p>
          )}
        </aside>
      </div>
    </main>
  )
}

function SelectedSpawn({ spawn, zoneName, busy, onRemove }: { spawn: AdminSpawn; zoneName: string; busy: boolean; onRemove: () => void }) {
  return (
    <>
      <div className="flex items-center gap-3">
        <MarkerArt kind={spawn.kind} status={spawn.status} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold">{spawn.name}</span>
          <span className="block text-sm text-muted-foreground">{resourceKindLabel[spawn.kind]}</span>
        </span>
        <StatusBadge status={spawn.status} />
      </div>
      <dl className="grid grid-cols-2 gap-y-2 rounded-xl bg-background p-3 text-sm">
        <dt className="text-muted-foreground">Zonă</dt>
        <dd>{zoneName}</dd>
        <dt className="text-muted-foreground">Rază</dt>
        <dd className="font-mono tabular-nums">{spawn.radiusMeters} m</dd>
        <dt className="text-muted-foreground">Poziție</dt>
        <dd className="font-mono text-[12px] tabular-nums">
          {spawn.position.lat.toFixed(5)}, {spawn.position.lng.toFixed(5)}
        </dd>
        <dt className="text-muted-foreground">Plasat la</dt>
        <dd className="font-mono tabular-nums">{clock(spawn.createdUtc)}</dd>
        {spawn.publishedUtc && (
          <>
            <dt className="text-muted-foreground">Publicat la</dt>
            <dd className="font-mono tabular-nums">{clock(spawn.publishedUtc)}</dd>
          </>
        )}
      </dl>
      {spawn.status === 'Draft' && <p className="text-sm text-muted-foreground">Participanții nu văd ciorna până nu apeși „Publică”.</p>}
      {spawn.status === 'Disabled' && <p className="text-sm text-muted-foreground">Scos de pe hartă. Participanții nu îl mai văd.</p>}
      {spawn.status !== 'Disabled' && (
        <button
          className="mt-auto h-11 rounded-xl border border-destructive/50 text-sm font-bold text-destructive hover:bg-destructive/10 disabled:opacity-40"
          disabled={busy}
          onClick={onRemove}
          type="button"
        >
          {spawn.status === 'Draft' ? 'Șterge ciorna' : 'Scoate de pe hartă'}
        </button>
      )}
    </>
  )
}

function MarkerArt({ kind, status, small = false }: { kind: ResourceKind; status: SpawnStatus; small?: boolean }) {
  return (
    <span aria-hidden className={small ? 'mr-2 inline-flex size-5 shrink-0 items-center justify-center' : 'inline-flex shrink-0'}>
      <span className={small ? 'inline-flex shrink-0 scale-[0.55]' : 'inline-flex'} dangerouslySetInnerHTML={{ __html: markerHtml(kind, status, false) }} />
    </span>
  )
}

function StatusBadge({ status }: { status: SpawnStatus }) {
  const tone =
    status === 'Published'
      ? 'border-ok/50 bg-ok/10 text-ok'
      : status === 'Draft'
        ? 'border-dashed border-input text-foreground'
        : 'border-border bg-secondary text-muted-foreground'
  return <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${tone}`}>{spawnStatusLabel[status]}</span>
}

function LiveBadge({ state }: { state: LiveState }) {
  const [dot, text] =
    state === 'live' ? ['bg-ok', 'Live'] : state === 'connecting' ? ['bg-warn', 'Se conectează…'] : ['bg-destructive', 'Fără legătură live']
  return (
    <span className="flex items-center gap-2 text-sm font-semibold" role="status">
      <span className={`size-2.5 rounded-full ${dot}`} />
      {text}
    </span>
  )
}

function Legend() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-border bg-background/85 px-3 py-2 text-[12px] font-semibold">
      {kinds.map((kind) => (
        <span className="flex items-center" key={kind}>
          <MarkerArt kind={kind} small status="Published" />
          {resourceKindLabel[kind]}
        </span>
      ))}
      <span className="flex items-center">
        <MarkerArt kind="Chest" small status="Draft" />
        Ciornă
      </span>
      <span className="flex items-center gap-2 text-type-zone">
        <span className="size-3 rounded-sm border-2 border-type-zone" />
        Zonă
      </span>
      <span className="flex items-center gap-2 text-destructive">
        <span className="size-3 rounded-sm border-2 border-destructive bg-destructive/40" />
        Neautorizată
      </span>
    </div>
  )
}
