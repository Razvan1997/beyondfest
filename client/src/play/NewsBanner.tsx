import { Megaphone, X } from 'lucide-react'
import { dismissFresh, useFreshAnnouncement } from '@/play/crowd'

/**
 * A new announcement from the organizer ("Cufere noi la Discovery Stage!"), across the top of whatever
 * screen is up, for a few seconds. The phone buzzes once when it arrives (see `noteAnnouncements`).
 */
export default function NewsBanner() {
  const fresh = useFreshAnnouncement()
  if (!fresh) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[2500] flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <button
        className="bf-rise pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border-2 border-primary bg-[#14150f]/95 p-3 text-left shadow-2xl"
        onClick={dismissFresh}
        type="button"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Megaphone aria-hidden className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold tracking-[0.08em] text-primary uppercase">Anunț de la organizator</span>
          <span className="block text-sm leading-snug font-semibold text-white" role="status">
            {fresh.text}
          </span>
        </span>
        <X aria-label="Închide" className="mt-0.5 size-4 shrink-0 text-white/60" />
      </button>
    </div>
  )
}
