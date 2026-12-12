import { useMutation } from '@tanstack/react-query'
import { LocateFixed, MapPinned, X } from 'lucide-react'
import { useState } from 'react'
import { apiPost, describeError } from '@/api/client'
import { accuracyLabel, PhonePositionError, readPhonePosition, type PhoneFix } from '@/admin/phonePosition'
import { withSession } from '@/shared/session'
import type { AdminWorld } from '@/shared/world'

/** A looser reading than this would set the whole festival down in the wrong place. */
const MAX_ACCURACY_METERS = 50

type Step =
  | { name: 'idle' }
  | { name: 'reading' }
  /** The reading waits here only until the organizer says yes or no; then it is dropped. */
  | { name: 'confirm'; fix: PhoneFix }
  | { name: 'refused'; text: string }

/**
 * "Bring the festival to where I am": moves the demo festival (perimeter, zones, everything placed)
 * so that its centre is at the organizer's phone. It asks first, because it moves everything, and it
 * does not send a reading that is too loose. The position goes into that one request and nowhere else.
 * On the map ("map"): one button at the bottom, "Creează festivalul la locația mea", with the same steps
 * in a card above it. It is the same prepared festival set down here, and the card says so.
 */
export function MoveFestival({ onMoved, variant = 'panel' }: { onMoved: (world: AdminWorld, accuracyMeters: number) => void; variant?: 'panel' | 'map' }) {
  const onMap = variant === 'map'
  const [step, setStep] = useState<Step>({ name: 'idle' })
  const move = useMutation({
    mutationFn: (fix: PhoneFix) => withSession('admin', (token) => apiPost('/api/admin/festival/move', { position: fix.position }, token)),
    onSuccess: (world, fix) => {
      setStep({ name: 'idle' })
      onMoved(world, fix.accuracyMeters)
    },
    onError: (error) => setStep({ name: 'refused', text: describeError(error) }),
  })

  // Called straight from the tap: a phone's browser gives the position only to a gesture.
  const read = async () => {
    setStep({ name: 'reading' })
    try {
      const fix = await readPhonePosition()
      setStep(
        fix.accuracyMeters > MAX_ACCURACY_METERS
          ? {
              name: 'refused',
              text: `Poziția telefonului e prea nesigură acum (${accuracyLabel(fix.accuracyMeters)}): festivalul s-ar așeza în alt loc decât ești. Ieși sub cerul liber, așteaptă câteva secunde și încearcă din nou.`,
            }
          : { name: 'confirm', fix },
      )
    } catch (error) {
      setStep({
        name: 'refused',
        text: error instanceof PhonePositionError ? error.message : 'Poziția telefonului nu a putut fi citită. Încearcă din nou.',
      })
    }
  }

  if (step.name === 'confirm') {
    return (
      <div
        className={
          onMap
            ? 'pointer-events-auto flex flex-col gap-3 rounded-2xl border border-warn/60 bg-popover/95 p-3 shadow-2xl'
            : 'flex flex-col gap-3 rounded-xl border border-warn/60 bg-background p-3'
        }
        role="alertdialog"
      >
        <p className="font-extrabold">{onMap ? 'Creezi festivalul aici?' : 'Muți tot festivalul aici?'}</p>
        <p className="text-sm leading-snug">
          {onMap ? 'Același festival demo — zonele, cuferele, personajele, scenariile — se așază' : 'Tot festivalul — zonele, cuferele, personajele — se mută'} cu centrul la poziția telefonului tău (
          <span className="font-mono font-bold tabular-nums">{accuracyLabel(step.fix.accuracyMeters)}</span>). Participanții {onMap ? 'îl văd acolo' : 'văd schimbarea'} imediat.
        </p>
        <p className="text-[13px] font-semibold text-warn">Festival demo: amplasament fictiv, adus la locația ta.</p>
        <div className="flex gap-2">
          <button
            className="h-12 flex-1 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-60"
            disabled={move.isPending}
            onClick={() => move.mutate(step.fix)}
            type="button"
          >
            {move.isPending ? (onMap ? 'Se creează…' : 'Se mută…') : onMap ? 'Creează festivalul aici' : 'Mută festivalul aici'}
          </button>
          <button
            className="h-12 rounded-xl border border-input px-4 text-sm font-bold disabled:opacity-60"
            disabled={move.isPending}
            onClick={() => setStep({ name: 'idle' })}
            type="button"
          >
            Renunță
          </button>
        </div>
      </div>
    )
  }

  const reading = step.name === 'reading'
  if (onMap) {
    return (
      <div className="flex flex-col items-center gap-2 lg:items-end">
        {step.name === 'refused' && (
          <div className="pointer-events-auto flex w-full items-start gap-2 rounded-2xl border border-destructive/50 bg-popover/95 p-3 shadow-2xl" role="alert">
            <p className="min-w-0 flex-1 text-[13px] leading-snug font-semibold text-destructive">{step.text}</p>
            <button aria-label="Închide" className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-secondary" onClick={() => setStep({ name: 'idle' })} type="button">
              <X aria-hidden className="size-4" />
            </button>
          </div>
        )}
        <button
          className="pointer-events-auto flex min-h-12 items-center justify-center gap-2 rounded-full border border-primary/60 bg-background/95 px-5 py-1.5 text-center text-sm leading-tight font-bold text-balance text-foreground shadow-lg disabled:opacity-60"
          disabled={reading}
          onClick={() => void read()}
          type="button"
        >
          {reading ? (
            <span aria-hidden className="bf-we-seek size-4 shrink-0 rounded-full border-2 border-foreground/25 border-t-foreground" />
          ) : (
            <MapPinned aria-hidden className="size-4 shrink-0 text-primary" />
          )}
          {reading ? 'Se citește poziția telefonului…' : step.name === 'refused' ? 'Încearcă din nou' : 'Creează festivalul la locația mea'}
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <button
        className="flex h-12 items-center justify-center gap-2 rounded-xl border border-input px-3 text-sm font-bold disabled:opacity-60 lg:h-10 lg:text-[13px]"
        disabled={reading}
        onClick={() => void read()}
        type="button"
      >
        {reading ? (
          <span aria-hidden className="bf-we-seek size-4 rounded-full border-2 border-foreground/25 border-t-foreground" />
        ) : (
          <LocateFixed aria-hidden className="size-4" />
        )}
        {reading ? 'Se citește poziția telefonului…' : step.name === 'refused' ? 'Încearcă din nou' : 'Adu festivalul la locația mea'}
      </button>
      {step.name === 'refused' ? (
        <p className="text-[13px] leading-snug font-semibold text-destructive" role="alert">
          {step.text}
        </p>
      ) : (
        <p className="text-[12px] leading-snug text-muted-foreground">
          Festival demo: amplasament fictiv. Îl aduci unde ești tu, cu zone și cufere cu tot, ca să-l încerci pe teren. Întâi îți cerem acordul.
        </p>
      )}
    </div>
  )
}
