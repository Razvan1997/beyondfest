import { useState } from 'react'
import { describeError } from '@/api/client'
import { useAdminExchange } from '@/admin/exchange/adminExchange'
import { LadderEditor } from '@/admin/exchange/LadderEditor'
import { StandView } from '@/admin/exchange/StandView'
import { cn } from '@/lib/utils'
import '@/play/exchange/exchange.css'

type View = 'stand' | 'ladder'

/**
 * The organizer's "Premii" tab: the stand view (scan or type a participant's code and hand the
 * prizes over) and the prize ladder (what tokens can be exchanged for). Laid out for a phone
 * held in one hand first; on a wide screen the same column sits in the middle.
 */
export default function ExchangePanel() {
  const overview = useAdminExchange()
  const [view, setView] = useState<View>('stand')
  const counters = overview.data?.counters

  return (
    <section className="bf-exchange-panel mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-extrabold">Premii și ridicare</h1>
        <p className="text-sm text-muted-foreground">Festivalierii își schimbă jetoanele pe premii la standul tău. Premiile din demo sunt fictive.</p>
      </header>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Counter label="Așteaptă la stand" lime value={counters?.waiting} />
        <Counter label="Schimburi predate" value={counters?.handedOver} />
        <Counter gold label="Jetoane schimbate" value={counters?.tokensExchanged} />
        <Counter gold label="Jetoane puse deoparte" value={counters?.tokensWaiting} />
      </dl>

      <div aria-label="Ce vezi" className="flex gap-1 rounded-2xl bg-card p-1" role="tablist">
        <Tab active={view === 'stand'} label="Ridicare premii" onClick={() => setView('stand')} />
        <Tab active={view === 'ladder'} label="Scara premiilor" onClick={() => setView('ladder')} />
      </div>

      {overview.isPending && <p className="py-6 text-sm text-muted-foreground">Se încarcă…</p>}
      {overview.isError && !overview.data && (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-destructive" role="alert">
            {describeError(overview.error)}
          </p>
          <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={() => void overview.refetch()} type="button">
            Încearcă din nou
          </button>
        </div>
      )}

      {overview.data &&
        (view === 'stand' ? (
          <StandView recent={overview.data.recent} stamp={overview.dataUpdatedAt} />
        ) : (
          <LadderEditor overview={overview.data} />
        ))}
    </section>
  )
}

function Tab({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      aria-selected={active}
      className={cn(
        'h-12 flex-1 rounded-xl text-sm font-bold transition-colors',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
      )}
      onClick={onClick}
      role="tab"
      type="button"
    >
      {label}
    </button>
  )
}

function Counter({ label, value, gold, lime }: { label: string; value: number | undefined; gold?: boolean; lime?: boolean }) {
  return (
    <div className="rounded-2xl bg-card px-3 py-2.5">
      <dd
        className={cn(
          'bf-exchange-bump font-mono text-2xl leading-tight font-bold tabular-nums',
          gold && 'text-wealth',
          lime && value !== undefined && value > 0 && 'text-primary',
        )}
        key={value}
      >
        {value ?? '—'}
      </dd>
      <dt className="text-[12px] leading-tight text-muted-foreground">{label}</dt>
    </div>
  )
}
