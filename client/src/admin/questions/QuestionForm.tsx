import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { describeError } from '@/api/client'
import { limits, optionLetters, useCreateQuestion, useUpdateQuestion, type Question } from './questions'

const fieldClass =
  'w-full rounded-[14px] border bg-surface-2 px-3.5 text-[17px] font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/60'

/** The border of a field: red while it is wrong (focused or not), green for the option marked correct, lime when focused. */
const borderOf = (wrong: boolean, right = false) =>
  wrong ? 'border-destructive' : right ? 'border-ok focus:border-primary' : 'border-border focus:border-primary'

type Problems = { text?: string; options: (string | undefined)[]; correct?: string; source?: string }

/**
 * The same rules the server applies (it stays the judge), checked here first so each wrong field
 * says what is wrong under itself, in Romanian, instead of the browser's own bubble.
 */
function check(text: string, options: string[], correctIndex: number | null, sourceUrl: string): Problems {
  const problems: Problems = { options: [undefined, undefined, undefined, undefined] }
  const trimmed = text.trim()
  if (trimmed.length === 0) problems.text = 'Scrie întrebarea.'
  else if (trimmed.length < 5) problems.text = 'Întrebarea e prea scurtă: cel puțin 5 caractere.'
  else if (trimmed.length > limits.text) problems.text = `Întrebarea are cel mult ${limits.text} de caractere.`

  const cleaned = options.map((option) => option.trim().toLocaleLowerCase('ro'))
  cleaned.forEach((option, index) => {
    if (option.length === 0) problems.options[index] = `Completează varianta ${optionLetters[index]}.`
    else if (option.length > limits.option) problems.options[index] = `Varianta ${optionLetters[index]} are cel mult ${limits.option} de caractere.`
    else {
      const first = cleaned.indexOf(option)
      if (first < index) problems.options[index] = `Varianta ${optionLetters[index]} e la fel ca varianta ${optionLetters[first]}.`
    }
  })

  if (correctIndex === null) problems.correct = 'Atinge litera variantei corecte, ca să o marchezi.'

  const url = sourceUrl.trim()
  if (url !== '' && (url.length > 500 || !/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(url))) {
    problems.source = 'Sursa trebuie să fie o adresă web întreagă, care începe cu https://'
  }
  return problems
}

/**
 * The part of the screen the on-screen keyboard leaves free. iOS Safari (and Chrome on Android since
 * 108) shrink only the visual viewport for the keyboard, so a 100dvh dialog would keep its lower part,
 * and the field being typed in, under the keyboard. Following the visual viewport keeps the top bar
 * with "Salvează" and the focused field in view.
 */
function useVisibleArea(): { height: number; top: number } | null {
  const [area, setArea] = useState<{ height: number; top: number } | null>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => setArea({ height: Math.round(viewport.height), top: Math.round(viewport.offsetTop) })
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])
  return area
}

const count = (problems: Problems) =>
  [problems.text, ...problems.options, problems.correct, problems.source].filter((problem) => problem !== undefined).length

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
  // Problems are shown from the first "Salvează" on, and then follow every keystroke.
  const [checked, setChecked] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const optionRefs = useRef<(HTMLInputElement | null)[]>([])
  const correctRef = useRef<HTMLButtonElement>(null)
  const sourceRef = useRef<HTMLInputElement>(null)
  const area = useVisibleArea()

  const saving = create.isPending || update.isPending
  const failed = create.error ?? update.error
  const problems = checked ? check(text, options, correctIndex, sourceUrl) : { options: [] as (string | undefined)[] }
  const wrong = checked ? count(problems) : 0

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found = check(text, options, correctIndex, sourceUrl)
    if (count(found) > 0 || correctIndex === null) {
      setChecked(true)
      // The first wrong field, from the top: the keyboard opens on it, or the marked letter gets the focus.
      const firstOption = found.options.findIndex((problem) => problem !== undefined)
      const target = found.text
        ? textRef.current
        : firstOption >= 0
          ? optionRefs.current[firstOption]
          : found.correct
            ? correctRef.current
            : sourceRef.current
      target?.focus()
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }

    const draft = {
      text: text.trim(),
      options: options.map((option) => option.trim()),
      correctIndex,
      sourceUrl: sourceUrl.trim() === '' ? null : sourceUrl.trim(),
      isActive,
    }
    if (question) update.mutate({ ...draft, questionId: question.id }, { onSuccess: onClose })
    else create.mutate(draft, { onSuccess: onClose })
  }

  // "Next" on the phone's keyboard goes to the following option instead of sending the form.
  const nextOption = (index: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (index < 3) optionRefs.current[index + 1]?.focus()
    else sourceRef.current?.focus()
  }

  return (
    <div
      aria-label={question ? 'Editează întrebarea' : 'Întrebare nouă'}
      aria-modal
      className="fixed inset-x-0 top-0 z-[2000] flex h-dvh flex-col bg-background pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:items-center md:justify-center md:bg-black/70 md:p-6"
      role="dialog"
      style={area ? { height: area.height, top: area.top } : undefined}
    >
      <form
        className="flex min-h-0 w-full flex-1 flex-col bg-background md:max-h-full md:max-w-xl md:flex-none md:rounded-3xl md:border md:border-border md:shadow-2xl"
        noValidate
        onSubmit={submit}
      >
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-3 pt-[env(safe-area-inset-top)]">
          <button className="h-11 rounded-xl px-3 text-[15px] font-bold text-muted-foreground" onClick={onClose} type="button">
            Renunță
          </button>
          <h2 className="min-w-0 flex-1 truncate text-center text-[15px] font-extrabold">{question ? 'Editează întrebarea' : 'Întrebare nouă'}</h2>
          <button className="h-11 rounded-xl bg-primary px-4 text-[15px] font-extrabold text-primary-foreground disabled:opacity-60" disabled={saving} type="submit">
            {saving ? 'Se salvează…' : 'Salvează'}
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]">
          {wrong > 0 ? (
            <p className="rounded-2xl border border-destructive/60 bg-destructive/10 p-3 text-[15px] font-semibold text-destructive" role="alert">
              {wrong === 1 ? 'Mai e un lucru de corectat, marcat cu roșu.' : `Mai sunt ${wrong} lucruri de corectat, marcate cu roșu.`}
            </p>
          ) : (
            failed && (
              <p className="rounded-2xl border border-destructive/60 bg-destructive/10 p-3 text-[15px] font-semibold text-destructive" role="alert">
                {describeError(failed)}
              </p>
            )
          )}

          <div className="flex flex-col gap-2">
            <label className="flex items-baseline justify-between text-[13px] font-semibold text-muted-foreground" htmlFor="question-text">
              <span>Întrebarea</span>
              <span className="font-mono text-xs tabular-nums">
                {text.trim().length}/{limits.text}
              </span>
            </label>
            <textarea
              aria-describedby={problems.text ? 'question-text-problem' : undefined}
              aria-invalid={problems.text ? true : undefined}
              autoCapitalize="sentences"
              className={`${fieldClass} ${borderOf(!!problems.text)} min-h-[104px] resize-y py-3 leading-snug`}
              id="question-text"
              maxLength={limits.text}
              onChange={(event) => setText(event.target.value)}
              placeholder="De exemplu: În ce an a avut loc prima ediție?"
              ref={textRef}
              rows={3}
              value={text}
            />
            <Problem id="question-text-problem" text={problems.text} />
          </div>

          <fieldset className="flex flex-col gap-2.5">
            <legend className="mb-2 text-[13px] font-semibold text-muted-foreground">Cele patru variante · atinge litera celei corecte</legend>
            {optionLetters.map((letter, index) => (
              <div className="flex items-center gap-2" key={letter}>
                <button
                  aria-describedby={problems.correct ? 'question-correct-problem' : undefined}
                  aria-label={`Varianta ${letter} este cea corectă`}
                  aria-pressed={correctIndex === index}
                  className={`flex size-[52px] shrink-0 items-center justify-center rounded-[14px] border font-mono text-lg font-extrabold transition-colors ${
                    correctIndex === index ? 'border-ok bg-ok text-[#06210f]' : `${borderOf(!!problems.correct)} bg-surface-2 text-foreground`
                  }`}
                  onClick={() => setCorrectIndex(index)}
                  ref={index === 0 ? correctRef : undefined}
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
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <input
                    aria-describedby={problems.options[index] ? `question-option-${index}-problem` : undefined}
                    aria-invalid={problems.options[index] ? true : undefined}
                    aria-label={`Varianta ${letter}`}
                    className={`${fieldClass} ${borderOf(!!problems.options[index], correctIndex === index)} h-[52px]`}
                    enterKeyHint="next"
                    maxLength={limits.option}
                    onChange={(event) => setOptions(options.map((option, other) => (other === index ? event.target.value : option)))}
                    onKeyDown={nextOption(index)}
                    placeholder={`Varianta ${letter}`}
                    ref={(element) => {
                      optionRefs.current[index] = element
                    }}
                    value={options[index]}
                  />
                  <Problem id={`question-option-${index}-problem`} text={problems.options[index]} />
                </div>
              </div>
            ))}
            {problems.correct ? (
              <Problem id="question-correct-problem" text={problems.correct} />
            ) : (
              <p className="text-[13px] text-muted-foreground">
                {correctIndex === null ? 'Nicio variantă marcată încă drept corectă.' : `Varianta corectă: ${optionLetters[correctIndex]}.`} Jucătorii nu
                o văd până nu răspund amândoi.
              </p>
            )}
          </fieldset>

          <div className="flex flex-col gap-2">
            <label className="text-[13px] font-semibold text-muted-foreground" htmlFor="question-source">
              Sursa, ca să poată fi verificată (opțional)
            </label>
            <input
              aria-describedby={problems.source ? 'question-source-problem' : undefined}
              aria-invalid={problems.source ? true : undefined}
              autoCapitalize="off"
              autoCorrect="off"
              className={`${fieldClass} ${borderOf(!!problems.source)} h-[52px]`}
              enterKeyHint="done"
              id="question-source"
              inputMode="url"
              onChange={(event) => setSourceUrl(event.target.value)}
              placeholder="https://…"
              ref={sourceRef}
              spellCheck={false}
              type="url"
              value={sourceUrl}
            />
            <Problem id="question-source-problem" text={problems.source} />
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

/** What is wrong with one field, under it. */
function Problem({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null
  return (
    <p className="text-[14px] leading-snug font-semibold text-destructive" id={id}>
      {text}
    </p>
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
