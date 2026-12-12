import { useState, type FormEvent } from 'react'
import { describeError } from '@/api/client'
import { limits, optionLetters, useCreateQuestion, useUpdateQuestion, type Question } from './questions'

const fieldClass =
  'w-full rounded-[14px] border border-border bg-surface-2 px-3.5 text-[17px] font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-primary'

/**
 * Writing or editing one question: the text, four options, which one is right, where it can be
 * checked. Made for a phone first: the whole screen, 17 px inputs (no zoom on focus) and "Salvează"
 * in the top bar, where the on-screen keyboard never covers it.
 */
export function QuestionForm({ question, onClose }: { question: Question | null; onClose: () => void }) {
  const create = useCreateQuestion()
  const update = useUpdateQuestion()
  const [text, setText] = useState(question?.text ?? '')
  const [options, setOptions] = useState<string[]>(question ? [...question.options] : ['', '', '', ''])
  const [correctIndex, setCorrectIndex] = useState<number | null>(question?.correctIndex ?? null)
  const [sourceUrl, setSourceUrl] = useState(question?.sourceUrl ?? '')
  const [isActive, setIsActive] = useState(question?.isActive ?? true)
  const [hint, setHint] = useState<string | null>(null)

  const saving = create.isPending || update.isPending
  const failed = create.error ?? update.error
  const message = hint ?? (failed ? describeError(failed) : null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (correctIndex === null) {
      setHint('Atinge litera variantei corecte, ca să o marchezi.')
      return
    }

    setHint(null)
    const draft = { text, options, correctIndex, sourceUrl: sourceUrl.trim() === '' ? null : sourceUrl, isActive }
    if (question) update.mutate({ ...draft, questionId: question.id }, { onSuccess: onClose })
    else create.mutate(draft, { onSuccess: onClose })
  }

  return (
    <div
      aria-label={question ? 'Editează întrebarea' : 'Întrebare nouă'}
      aria-modal
      className="fixed inset-0 z-[2000] flex flex-col bg-background md:items-center md:justify-center md:bg-black/70 md:p-6"
      role="dialog"
    >
      <form
        className="flex min-h-0 w-full flex-1 flex-col bg-background md:max-h-full md:max-w-xl md:flex-none md:rounded-3xl md:border md:border-border md:shadow-2xl"
        onSubmit={submit}
      >
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 pt-[env(safe-area-inset-top)]">
          <button className="h-11 rounded-xl px-3 text-[15px] font-bold text-muted-foreground" onClick={onClose} type="button">
            Renunță
          </button>
          <h2 className="min-w-0 flex-1 truncate text-center text-[15px] font-extrabold">{question ? 'Editează întrebarea' : 'Întrebare nouă'}</h2>
          <button className="h-11 rounded-xl bg-primary px-4 text-[15px] font-extrabold text-primary-foreground disabled:opacity-60" disabled={saving} type="submit">
            {saving ? 'Se salvează…' : 'Salvează'}
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]">
          {message && (
            <p className="rounded-2xl border border-destructive/60 bg-destructive/10 p-3 text-[15px] font-semibold text-destructive" role="alert">
              {message}
            </p>
          )}

          <div className="flex flex-col gap-2">
            <label className="flex items-baseline justify-between text-[13px] font-semibold text-muted-foreground" htmlFor="question-text">
              <span>Întrebarea</span>
              <span className="font-mono text-xs tabular-nums">
                {text.trim().length}/{limits.text}
              </span>
            </label>
            <textarea
              className={`${fieldClass} min-h-[104px] resize-y py-3 leading-snug`}
              id="question-text"
              maxLength={limits.text}
              onChange={(event) => setText(event.target.value)}
              placeholder="De exemplu: În ce an a avut loc prima ediție?"
              required
              rows={3}
              value={text}
            />
          </div>

          <fieldset className="flex flex-col gap-2.5">
            <legend className="mb-2 text-[13px] font-semibold text-muted-foreground">Cele patru variante · atinge litera celei corecte</legend>
            {optionLetters.map((letter, index) => (
              <div className="flex items-center gap-2" key={letter}>
                <button
                  aria-label={`Varianta ${letter} este cea corectă`}
                  aria-pressed={correctIndex === index}
                  className={`flex size-[52px] shrink-0 items-center justify-center rounded-[14px] border font-mono text-lg font-extrabold transition-colors ${
                    correctIndex === index ? 'border-ok bg-ok text-[#06210f]' : 'border-border bg-surface-2 text-foreground'
                  }`}
                  onClick={() => {
                    setCorrectIndex(index)
                    setHint(null)
                  }}
                  type="button"
                >
                  {correctIndex === index ? (
                    <svg aria-hidden fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.8" viewBox="0 0 16 16" width="22">
                      <path d="M3 8.5l3.2 3.2L13 5" />
                    </svg>
                  ) : (
                    letter
                  )}
                </button>
                <input
                  aria-label={`Varianta ${letter}`}
                  className={`${fieldClass} h-[52px] ${correctIndex === index ? 'border-ok' : ''}`}
                  maxLength={limits.option}
                  onChange={(event) => setOptions(options.map((option, other) => (other === index ? event.target.value : option)))}
                  placeholder={`Varianta ${letter}`}
                  required
                  value={options[index]}
                />
              </div>
            ))}
            <p className="text-[13px] text-muted-foreground">
              {correctIndex === null ? 'Nicio variantă marcată încă drept corectă.' : `Varianta corectă: ${optionLetters[correctIndex]}.`} Jucătorii nu o văd
              până nu răspund amândoi.
            </p>
          </fieldset>

          <div className="flex flex-col gap-2">
            <label className="text-[13px] font-semibold text-muted-foreground" htmlFor="question-source">
              Sursa, ca să poată fi verificată (opțional)
            </label>
            <input
              className={`${fieldClass} h-[52px]`}
              id="question-source"
              inputMode="url"
              onChange={(event) => setSourceUrl(event.target.value)}
              placeholder="https://…"
              type="url"
              value={sourceUrl}
            />
          </div>

          <ActiveSwitch checked={isActive} label="Activă: intră în duelurile noi" onChange={setIsActive} />

          <button className="h-14 w-full shrink-0 rounded-2xl bg-primary text-[17px] font-bold text-primary-foreground disabled:opacity-60" disabled={saving} type="submit">
            {saving ? 'Se salvează…' : 'Salvează întrebarea'}
          </button>
        </div>
      </form>
    </div>
  )
}

/** On / off, big enough for a thumb. */
export function ActiveSwitch({
  checked,
  onChange,
  label,
  disabled,
  compact,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  compact?: boolean
}) {
  return (
    <button
      aria-checked={checked}
      className={`flex min-h-11 items-center gap-3 text-left disabled:opacity-60 ${compact ? '' : 'w-full rounded-2xl border border-border bg-card px-3.5 py-2'}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      role="switch"
      type="button"
    >
      {!compact && <span className="min-w-0 flex-1 text-[15px] font-bold">{label}</span>}
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-surface-3'}`}>
        <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left] ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      {compact && <span className="text-[13px] font-bold">{label}</span>}
    </button>
  )
}
