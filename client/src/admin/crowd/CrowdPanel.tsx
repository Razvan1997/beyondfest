import { ChevronDown, ChevronUp, Megaphone, Minus, Plus, Send, Users } from 'lucide-react'
import { useState } from 'react'
import { describeError } from '@/api/client'
import type { Zone } from '@/shared/zones'
import { festivalClock, shortDuration, useStartWave, useStopWave, type CrowdView, type WaveView } from './crowd'

type Props = {
  crowd: CrowdView | undefined
  failed: boolean
  zones: Zone[]
  timeZoneId: string
  onNotice: (notice: { tone: 'ok' | 'error'; text: string }) => void
}

/**
 * "Mulțimea acum": how many festival-goers with the app open are in each zone (numbers only, from the
 * last 90 s), a button that sends the public to a zone with a wave of chests and an announcement, and
 * what happened after each wave, measured on the server.
 */
export default function CrowdPanel({ crowd, failed, zones, timeZoneId, onNotice }: Props) {
  const [open, setOpen] = useState(true)
  const [sendingTo, setSendingTo] = useState<string | null>(null)
  const stop = useStopWave()

  const rows = zones
    .filter((zone) => zone.isActive)
    .map((zone) => {
      const count = crowd?.zones.find((entry) => entry.zoneId === zone.id)
      return { zone, active: count?.active ?? null, demo: count?.demo ?? 0, hidden: count !== undefined && count.active === null }
    })
    .sort((a, b) => (b.active ?? 0.5) - (a.active ?? 0.5) || a.zone.name.localeCompare(b.zone.name))
  const most = Math.max(1, ...rows.map((row) => row.active ?? 0))
  const threshold = crowd?.anonymityThreshold ?? 1

  return (
    <div className="pointer-events-auto flex max-h-[calc(100%-1.5rem)] w-[320px] flex-col overflow-hidden rounded-2xl border border-border bg-popover/95 shadow-2xl backdrop-blur">
      <button
        aria-expanded={open}
        className="flex items-center gap-2 border-b border-border px-3 py-2.5 text-left hover:bg-secondary/60"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <Users aria-hidden className="size-4 text-primary" />
        <span className="flex-1 text-sm font-bold">Mulțimea acum</span>
        <span className="flex items-center gap-1.5 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
          <span className={`size-1.5 rounded-full ${failed ? 'bg-destructive' : 'animate-pulse bg-primary'}`} />
          {failed ? 'Fără date' : 'LIVE'}
        </span>
        <span className="font-mono text-sm font-bold tabular-nums">{crowd?.total ?? '–'}</span>
        {open ? <ChevronUp aria-hidden className="size-4 text-muted-foreground" /> : <ChevronDown aria-hidden className="size-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3">
          <p className="text-xs text-muted-foreground">
            <span className="font-bold text-foreground">{crowd?.total ?? 0} festivalieri</span> cu aplicația deschisă
            {crowd && crowd.totalDemo > 0 && <span className="text-warn"> · {crowd.totalDemo} cu locație demo</span>}
            {crowd && crowd.betweenZones !== null && crowd.betweenZones !== undefined && crowd.betweenZones > 0 && <> · {crowd.betweenZones} între zone</>}
          </p>

          {crowd && crowd.waves.length > 0 && (
            <section className="flex flex-col gap-2 border-b border-border pb-3">
              <h3 className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Valuri trimise · după val</h3>
              {crowd.waves.map((wave) => (
                <WaveCard
                  busy={stop.isPending}
                  key={wave.id}
                  onStop={() =>
                    stop.mutate(wave.id, {
                      onSuccess: () => onNotice({ tone: 'ok', text: `Valul din ${wave.zoneName} s-a oprit: cuferele neatinse au ieșit de pe hartă.` }),
                      onError: (error) => onNotice({ tone: 'error', text: describeError(error) }),
                    })
                  }
                  timeZoneId={timeZoneId}
                  wave={wave}
                />
              ))}
            </section>
          )}
          <ul className="flex flex-col gap-1.5">
            {rows.map(({ zone, active, demo, hidden }) => {
              const canSend = zone.kind !== 'Forbidden'
              return (
                <li key={zone.id}>
                  <div className="flex items-center gap-2">
                    <span className="w-[7.5rem] truncate text-[13px] font-semibold" title={zone.name}>
                      {zone.name}
                    </span>
                    <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                      <span
                        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary to-[#ff8a3d] transition-[width] duration-700"
                        style={{ width: `${((active ?? 0) / most) * 100}%` }}
                      />
                    </span>
                    <span className="w-9 text-right font-mono text-sm font-bold tabular-nums" title={hidden ? `Sub pragul de anonimat (${threshold})` : undefined}>
                      {hidden ? `<${threshold}` : (active ?? 0)}
                    </span>
                    {canSend ? (
                      <button
                        aria-label={`Trimite publicul la ${zone.name}`}
                        className={
                          sendingTo === zone.id
                            ? 'flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground'
                            : 'flex size-8 shrink-0 items-center justify-center rounded-lg border border-input text-primary hover:bg-primary hover:text-primary-foreground'
                        }
                        onClick={() => setSendingTo((current) => (current === zone.id ? null : zone.id))}
                        title="Trimite publicul aici"
                        type="button"
                      >
                        <Send aria-hidden className="size-4" />
                      </button>
                    ) : (
                      <span className="size-8 shrink-0" />
                    )}
                  </div>
                  {demo > 0 && <p className="pl-[7.5rem] text-[11px] text-warn">din care {demo} cu locație demo</p>}
                  {sendingTo === zone.id && (
                    <WaveForm
                      onCancel={() => setSendingTo(null)}
                      onSent={(text) => {
                        setSendingTo(null)
                        onNotice({ tone: 'ok', text })
                      }}
                      zone={zone}
                    />
                  )}
                </li>
              )
            })}
          </ul>

          <p className="text-[11px] leading-snug text-muted-foreground">
            Doar numere pe zonă, din ultimele {crowd?.windowSeconds ?? 90} s. Serverul nu ține poziții și nici istoric. Prag de anonimat: {threshold}
            {threshold <= 1 ? ' (demo; la festival, cel puțin 5)' : ''}.
          </p>

        </div>
      )}
    </div>
  )
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (next: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1">
        <button
          aria-label={`Mai puțin: ${label}`}
          className="flex size-7 items-center justify-center rounded-md border border-input disabled:opacity-40"
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          type="button"
        >
          <Minus aria-hidden className="size-3.5" />
        </button>
        <span className="w-8 text-center font-mono text-sm font-bold tabular-nums">{value}</span>
        <button
          aria-label={`Mai mult: ${label}`}
          className="flex size-7 items-center justify-center rounded-md border border-input disabled:opacity-40"
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          type="button"
        >
          <Plus aria-hidden className="size-3.5" />
        </button>
      </span>
    </div>
  )
}

/** The wave for one zone: how many chests, what each holds, and the announcement every phone gets. */
function WaveForm({ zone, onSent, onCancel }: { zone: Zone; onSent: (text: string) => void; onCancel: () => void }) {
  const start = useStartWave()
  const [chests, setChests] = useState(3)
  const [tokens, setTokens] = useState(10)
  const [places, setPlaces] = useState(3)
  const [text, setText] = useState(`Cufere noi la ${zone.name}! Primii ajunși le deschid.`)
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-xl border border-primary/50 bg-background/70 p-3">
      <p className="text-xs font-bold">Trimite publicul la {zone.name}</p>
      <Stepper label="Cufere" max={6} min={1} onChange={setChests} value={chests} />
      <Stepper label="Jetoane în fiecare" max={50} min={1} onChange={setTokens} value={tokens} />
      <Stepper label="Deschideri per cufăr" max={20} min={1} onChange={setPlaces} value={places} />
      <label className="flex flex-col gap-1">
        <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
          <Megaphone aria-hidden className="size-3.5" /> Anunțul de pe telefoane
        </span>
        <textarea
          className="min-h-[3.25rem] rounded-md border border-input bg-background px-2 py-1.5 text-xs"
          maxLength={120}
          onChange={(event) => setText(event.target.value)}
          value={text}
        />
      </label>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
          disabled={start.isPending}
          onClick={() => {
            setError(null)
            start.mutate(
              { zoneId: zone.id, chests, tokens, claimsPerChest: places, text: text.trim() || null },
              {
                onSuccess: () => onSent(`Valul e live: ${chests} ${chests === 1 ? 'cufăr' : 'cufere'} în ${zone.name}, iar festivalierii au primit anunțul.`),
                onError: (failure) => setError(describeError(failure)),
              },
            )
          }}
          type="button"
        >
          <Send aria-hidden className="size-4" />
          {start.isPending ? 'Se trimite…' : 'Trimite acum'}
        </button>
        <button className="h-9 rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary" onClick={onCancel} type="button">
          Renunță
        </button>
      </div>
    </div>
  )
}

/** What happened after one wave: measured, not claimed as caused by it. */
function WaveCard({ wave, timeZoneId, busy, onStop }: { wave: WaveView; timeZoneId: string; busy: boolean; onStop: () => void }) {
  const state = wave.stoppedUtc ? 'Oprit' : wave.running ? 'Activ' : 'Terminat'
  return (
    <article className="flex flex-col gap-1.5 rounded-xl border border-border bg-background/60 p-3">
      <header className="flex items-center gap-2">
        <span className="flex-1 truncate text-[13px] font-bold">
          {wave.zoneName} · {festivalClock(wave.startedUtc, timeZoneId)}
        </span>
        <span
          className={
            state === 'Activ'
              ? 'rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary'
              : 'rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-muted-foreground'
          }
        >
          {state}
        </span>
      </header>
      <p className="text-[11px] text-muted-foreground">
        {wave.chests} {wave.chests === 1 ? 'cufăr' : 'cufere'} × {wave.tokens} jetoane · până la {wave.claimsPerChest} deschideri fiecare
      </p>
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <Stat label="deschideri" value={wave.opened ?? '<prag'} />
        <Stat label="festivalieri" value={wave.players ?? '<prag'} />
        <Stat label="primul după" value={wave.firstOpenSeconds === null || wave.firstOpenSeconds === undefined ? '–' : shortDuration(wave.firstOpenSeconds)} />
      </div>
      <p className="text-xs">
        În zonă: <span className="font-mono font-bold">{wave.activeBefore ?? '<prag'}</span> la pornire →{' '}
        <span className="font-mono font-bold text-primary">{wave.activeNow ?? '<prag'}</span> acum
      </p>
      {(wave.openedViaDemo ?? 0) > 0 && <p className="text-[11px] text-warn">{wave.openedViaDemo} din deschideri cu locație demo</p>}
      <p className="text-[10px] text-muted-foreground">Cifre măsurate pe server după val; nu spun singure că valul le-a adus.</p>
      {wave.running && (
        <button
          className="mt-1 h-8 rounded-lg border border-input text-xs font-bold hover:bg-secondary disabled:opacity-50"
          disabled={busy}
          onClick={onStop}
          type="button"
        >
          Oprește valul
        </button>
      )}
    </article>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg bg-secondary/70 px-1 py-1.5">
      <div className="font-mono text-base leading-none font-bold tabular-nums">{value}</div>
      <div className="mt-1 text-[10px] text-muted-foreground">{label}</div>
    </div>
  )
}
