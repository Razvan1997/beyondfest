/**
 * What tokens can be exchanged for, and the code shown at the prize stand.
 * Slot of the exchange slice: a placeholder until that slice fills it in.
 */
export default function ExchangeScreen({ onClose }: { onClose: () => void }) {
  return (
    <div aria-label="Premii" aria-modal className="fixed inset-0 z-[1900] flex items-end justify-center bg-black/55" role="dialog">
      <button aria-label="Închide" className="absolute inset-0 cursor-default" onClick={onClose} type="button" />
      <div className="bf-rise relative flex w-full max-w-md flex-col gap-3 rounded-t-3xl border border-b-0 border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 className="text-xl font-extrabold">Premii</h2>
        <p className="text-sm text-muted-foreground">Schimbul jetoanelor pe premii e în lucru.</p>
        <button className="h-12 rounded-2xl border border-input text-sm font-bold" onClick={onClose} type="button">
          Înapoi la joc
        </button>
      </div>
    </div>
  )
}
