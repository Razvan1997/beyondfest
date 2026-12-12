import { useState, type FormEvent } from 'react'
import { describeError } from '@/api/client'
import { useRemoveOffer, useSaveOffer, type AdminExchange, type AdminOffer } from '@/admin/exchange/adminExchange'
import { cn } from '@/lib/utils'
import { PrizeArt } from '@/play/exchange/PrizeArt'
import { PrimaryButton } from '@/shared/ui'

const pictureNames: Record<string, string> = {
  voucher: 'Voucher',
  tshirt: 'Tricou',
  cap: 'Șapcă',
  wristband: 'Brățară',
  drink: 'Băutură',
}

/**
 * "Scara premiilor": what the organizer gives for tokens. Each prize is a card with its cost, its
 * stock and its switch; adding and editing happen in a form on the same page. The server checks
 * every field and answers with the reason when it refuses.
 */
export function LadderEditor({ overview }: { overview: AdminExchange }) {
  const save = useSaveOffer()
  const remove = useRemoveOffer()
  // The offer being edited, 'new' for the empty form, or nothing.
  const [editing, setEditing] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const { offers, rules, pictureKeys } = overview
  const nextOrder = Math.min(rules.maxSortOrder, offers.reduce((highest, offer) => Math.max(highest, offer.sortOrder), 0) + 10)
  const full = offers.length >= rules.maxOffers

  const toggle = (offer: AdminOffer) =>
    save.mutate({
      offerId: offer.id,
      name: offer.name,
      costTokens: offer.costTokens,
      stock: offer.stock,
      isActive: !offer.isActive,
      sortOrder: offer.sortOrder,
      pictureKey: offer.pictureKey,
    })

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Scrii ce primește un festivalier pentru jetoanele lui: „pentru 10 jetoane o brățară, pentru 20 o băutură”. Premiile din demo sunt fictive și apar
        peste tot cu eticheta „premiu demo”.
      </p>

      {editing === 'new' ? (
        <OfferForm nextOrder={nextOrder} onDone={() => setEditing(null)} pictureKeys={pictureKeys} rules={rules} />
      ) : (
        <PrimaryButton disabled={full} onClick={() => setEditing('new')} type="button">
          <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeWidth="2.8" viewBox="0 0 24 24" width="20">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Adaugă un premiu
        </PrimaryButton>
      )}
      {full && <p className="text-sm text-muted-foreground">Scara are cel mult {rules.maxOffers} de premii. Șterge unul ca să adaugi altul.</p>}

      {offers.length === 0 && editing !== 'new' && (
        <p className="rounded-2xl bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          Scara e goală. Adaugă primul premiu: festivalierii îl văd imediat în ecranul „Premii”.
        </p>
      )}

      {save.isError && editing === null && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(save.error)}
        </p>
      )}
      {remove.isError && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(remove.error)}
        </p>
      )}

      <ul className="flex flex-col gap-2.5">
        {offers.map((offer) =>
          editing === offer.id ? (
            <li key={offer.id}>
              <OfferForm nextOrder={nextOrder} offer={offer} onDone={() => setEditing(null)} pictureKeys={pictureKeys} rules={rules} />
            </li>
          ) : (
            <li className={cn('rounded-3xl border border-border bg-card p-3', !offer.isActive && 'opacity-70')} key={offer.id}>
              <div className="flex items-center gap-3">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
                  <PrizeArt pictureKey={offer.pictureKey} size={42} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base leading-tight font-bold">{offer.name}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="flex items-center gap-1">
                      <span aria-hidden className="size-3 rounded-full bg-wealth shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]" />
                      <span className="font-mono text-base font-bold text-wealth tabular-nums">{offer.costTokens}</span>
                      <span className="text-[12px] text-muted-foreground">jetoane</span>
                    </span>
                    {offer.isDemo && (
                      <span className="inline-flex h-[18px] items-center rounded-full border border-warn/60 px-1.5 text-[10px] font-bold tracking-wide text-warn uppercase">
                        premiu demo
                      </span>
                    )}
                  </p>
                </div>
                <button
                  aria-checked={offer.isActive}
                  aria-label={`${offer.name}: ${offer.isActive ? 'în ofertă' : 'scos din ofertă'}`}
                  className="flex h-11 shrink-0 items-center gap-2 rounded-full pr-1 pl-2 disabled:opacity-60"
                  disabled={save.isPending}
                  onClick={() => toggle(offer)}
                  role="switch"
                  type="button"
                >
                  <span className="hidden text-[12px] font-semibold text-muted-foreground sm:inline">{offer.isActive ? 'În ofertă' : 'Oprit'}</span>
                  <span className={cn('flex h-7 w-12 items-center rounded-full p-0.5 transition-colors', offer.isActive ? 'bg-primary' : 'bg-surface-3')}>
                    <span className={cn('size-6 rounded-full bg-white shadow transition-transform', offer.isActive && 'translate-x-5')} />
                  </span>
                </button>
              </div>

              <dl className="mt-3 grid grid-cols-4 gap-1.5 text-center">
                <Count label="Stoc" value={offer.stock} />
                <Count label="Rezervate" value={offer.reserved} />
                <Count label="Predate" value={offer.handedOver} />
                <Count highlight={offer.left === 0} label="Libere" value={offer.left} />
              </dl>

              {removing === offer.id ? (
                <div className="mt-3 flex flex-col gap-2 rounded-2xl bg-background p-3">
                  <p className="text-sm font-semibold">
                    Ștergi „{offer.name}” de pe scară?
                    {offer.reserved > 0 && ` ${offer.reserved} rezervate rămân de predat la stand.`}
                  </p>
                  <div className="flex gap-2">
                    <button
                      className="h-12 flex-1 rounded-2xl bg-destructive/15 text-sm font-bold text-destructive disabled:opacity-60"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(offer.id, { onSettled: () => setRemoving(null) })}
                      type="button"
                    >
                      {remove.isPending ? 'Se șterge…' : 'Da, șterge'}
                    </button>
                    <button className="h-12 flex-1 rounded-2xl bg-surface-2 text-sm font-bold" onClick={() => setRemoving(null)} type="button">
                      Păstrează
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button
                    className="h-12 flex-1 rounded-2xl bg-surface-2 text-sm font-bold"
                    onClick={() => {
                      save.reset()
                      setEditing(offer.id)
                    }}
                    type="button"
                  >
                    Editează
                  </button>
                  <button
                    className="h-12 flex-1 rounded-2xl border border-input text-sm font-bold text-muted-foreground"
                    onClick={() => {
                      remove.reset()
                      setRemoving(offer.id)
                    }}
                    type="button"
                  >
                    Șterge
                  </button>
                </div>
              )}
            </li>
          ),
        )}
      </ul>
    </div>
  )
}

function Count({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="rounded-xl bg-background px-1 py-1.5">
      <dd className={cn('font-mono text-lg leading-tight font-bold tabular-nums', highlight && 'text-warn')}>{value}</dd>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
    </div>
  )
}

const fieldClass =
  'h-[52px] w-full rounded-[14px] border border-border bg-surface-2 px-4 text-[17px] font-semibold text-foreground outline-none focus:border-primary'

/** The form of one prize: a new one, or an existing one with its values filled in. */
function OfferForm({
  offer,
  nextOrder,
  pictureKeys,
  rules,
  onDone,
}: {
  offer?: AdminOffer
  nextOrder: number
  pictureKeys: string[]
  rules: AdminExchange['rules']
  onDone: () => void
}) {
  const save = useSaveOffer()
  const [name, setName] = useState(offer?.name ?? '')
  const [cost, setCost] = useState(offer ? String(offer.costTokens) : '')
  const [stock, setStock] = useState(offer ? String(offer.stock) : '')
  const [order, setOrder] = useState(String(offer?.sortOrder ?? nextOrder))
  const [picture, setPicture] = useState<string | null>(offer?.pictureKey ?? null)
  const [active, setActive] = useState(offer?.isActive ?? true)

  const number = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN)
  const costTokens = number(cost)
  const stockPieces = number(stock)
  const sortOrder = number(order)
  const filled = name.trim() !== '' && !Number.isNaN(costTokens) && !Number.isNaN(stockPieces) && !Number.isNaN(sortOrder)

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!filled) return
    save.mutate(
      { offerId: offer?.id, name, costTokens, stock: stockPieces, isActive: active, sortOrder, pictureKey: picture },
      { onSuccess: onDone },
    )
  }

  return (
    <form className="bf-rise flex flex-col gap-3 rounded-3xl border border-primary/60 bg-card p-4" onSubmit={onSubmit}>
      <h3 className="text-lg font-extrabold">{offer ? 'Editezi premiul' : 'Premiu nou'}</h3>

      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-muted-foreground">Ce primește festivalierul</span>
        <input
          autoFocus
          className={fieldClass}
          maxLength={rules.maxNameLength}
          onChange={(event) => setName(event.target.value)}
          placeholder="Brățară de festival"
          value={name}
        />
      </label>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-muted-foreground">Preț în jetoane</span>
          <input className={cn(fieldClass, 'font-mono')} inputMode="numeric" onChange={(event) => setCost(event.target.value)} placeholder="10" value={cost} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-muted-foreground">Stoc (bucăți)</span>
          <input className={cn(fieldClass, 'font-mono')} inputMode="numeric" onChange={(event) => setStock(event.target.value)} placeholder="40" value={stock} />
          {offer && offer.reserved + offer.handedOver > 0 && (
            <span className="text-[12px] text-muted-foreground">Cel puțin {offer.reserved + offer.handedOver}: atâtea sunt rezervate sau predate.</span>
          )}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-muted-foreground">Locul pe scară</span>
          <input className={cn(fieldClass, 'font-mono')} inputMode="numeric" onChange={(event) => setOrder(event.target.value)} value={order} />
          <span className="text-[12px] text-muted-foreground">Numărul mai mic apare primul.</span>
        </label>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-semibold text-muted-foreground">Imagine</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {[null, ...pictureKeys].map((key) => (
            <button
              aria-pressed={picture === key}
              className={cn(
                'flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border bg-surface-2 p-2 text-[12px] font-semibold',
                picture === key ? 'border-primary text-foreground shadow-[0_0_0_1px_var(--primary)]' : 'border-transparent text-muted-foreground',
              )}
              key={key ?? 'none'}
              onClick={() => setPicture(key)}
              type="button"
            >
              <PrizeArt pictureKey={key} size={34} />
              {key === null ? 'Cadou' : (pictureNames[key] ?? key)}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex min-h-11 items-center gap-3">
        <input checked={active} className="size-5 accent-[var(--primary)]" onChange={(event) => setActive(event.target.checked)} type="checkbox" />
        <span className="text-sm font-semibold">În ofertă: festivalierii îl văd și îl pot cere</span>
      </label>

      {save.isError && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(save.error)}
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <PrimaryButton busy={save.isPending} className="sm:flex-1" disabled={!filled} type="submit">
          {offer ? 'Salvează' : 'Adaugă pe scară'}
        </PrimaryButton>
        <button className="h-14 rounded-2xl border border-input px-5 text-base font-bold sm:flex-1" onClick={onDone} type="button">
          Renunță
        </button>
      </div>
    </form>
  )
}
