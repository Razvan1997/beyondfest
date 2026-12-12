import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { describeError } from '@/api/client'
import { randomLook, sameLook, useAvatarOptions, useSaveAvatar, type AvatarLook, type AvatarOptions } from '@/play/avatar/avatar'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { AvatarStage } from '@/play/avatar/AvatarStage'

type AvatarEditorProps = {
  nickname: string
  /** The saved look, or null when the participant has none yet. */
  initial: AvatarLook | null
  /** Right after joining: welcome copy, and skipping saves the server's default look. */
  firstTime: boolean
  /** After a successful save, or after closing without one. */
  onDone: () => void
}

type Category = 'skin' | 'hair' | 'outfit' | 'accessory'

const CATEGORIES: { key: Category; label: string; icon: ReactNode }[] = [
  { key: 'skin', label: 'Piele', icon: <path d="M12 3.2c3.9 0 6.6 2.9 6.6 7 0 5-3 10.6-6.6 10.6S5.4 15.2 5.4 10.2c0-4.1 2.7-7 6.6-7Z" /> },
  {
    key: 'hair',
    label: 'Păr',
    icon: <path d="M4.5 13.5C4 7 7.3 3 12 3s8 4 7.5 10.5l-2.3-4.3-3.4 1.9L10 7.8 7 11.4Zm3 1.2L10.3 11l3.6 3.4 2.5-1.3C16 17.6 14.3 20.5 12 20.5s-4-2.3-4.5-5.8Z" />,
  },
  { key: 'outfit', label: 'Ținută', icon: <path d="M8.3 3.5 3 6.7l2 4.4 2.3-1v10.4h9.4V10.1l2.3 1 2-4.4-5.3-3.2c-.9 1.5-2.1 2.2-3.7 2.2s-2.8-.7-3.7-2.2Z" /> },
  {
    key: 'accessory',
    label: 'Accesoriu',
    icon: <path d="M2 9h20v2.2h-1.3l-.6 3.6A3.8 3.8 0 0 1 16.4 18h-.5a3.8 3.8 0 0 1-3.7-2.9L12 14l-.2 1.1A3.8 3.8 0 0 1 8.1 18h-.5a3.8 3.8 0 0 1-3.7-3.2l-.6-3.6H2Z" />,
  },
]

const COLOUR_NAMES: Record<string, string> = {
  '#1d1b1a': 'negru',
  '#5a3b24': 'șaten',
  '#e3c06a': 'blond',
  '#b5462f': 'roșcat',
  '#cdf551': 'lime',
  '#f27ab0': 'roz',
  '#2a2d33': 'grafit',
  '#f2c14e': 'auriu',
  '#8b6cf0': 'mov',
  '#f4f4f0': 'alb',
  '#ff7a5c': 'corai',
}

/**
 * The avatar editor: the avatar on a stage, four categories, and tiles that each show the avatar
 * with that choice applied. Only the server's choices are offered and only they are saved.
 * Shown full screen, right after joining and later from the avatar badge.
 */
export default function AvatarEditor({ nickname, initial, firstTime, onDone }: AvatarEditorProps) {
  const options = useAvatarOptions()
  const save = useSaveAvatar()
  const [draft, setDraft] = useState<AvatarLook | null>(initial)
  const [category, setCategory] = useState<Category>('skin')

  // Until something is chosen, a new participant sees the server's starting look.
  const look = draft ?? options.data?.default ?? null
  const busy = save.isPending

  // A small pop each time the look changes. The stage itself stays mounted (it may hold a 3D canvas).
  const stage = useRef<HTMLDivElement>(null)
  const lookKey = look ? JSON.stringify(look) : ''
  useEffect(() => {
    if (!lookKey || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    stage.current?.animate(
      [
        { transform: 'scale(0.94)', opacity: 0.6 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' },
    )
  }, [lookKey])

  function change(part: Partial<AvatarLook>) {
    if (busy) return
    save.reset()
    // From the latest draft, so two quick taps (a style, then a colour) both count.
    setDraft((current) => {
      const from = current ?? options.data?.default
      return from ? { ...from, ...part } : current
    })
  }

  function shuffle() {
    if (!options.data || busy) return
    save.reset()
    let next = randomLook(options.data)
    if (look && sameLook(next, look)) next = randomLook(options.data)
    setDraft(next)
  }

  function finish(chosen: AvatarLook | null | undefined) {
    if (chosen && !busy) save.mutate(chosen, { onSuccess: onDone })
  }

  return (
    <main className="fixed inset-0 z-[2000] flex justify-center bg-background text-foreground">
      {/* One phone-wide column, also on a wide screen. */}
      <div className="flex h-full w-full max-w-lg flex-col">
        <header className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          {firstTime ? (
            <button
              className="h-12 min-w-24 rounded-full px-3 text-left text-sm font-semibold text-muted-foreground disabled:opacity-50"
              disabled={busy || !options.data}
              onClick={() => finish(options.data?.default)}
              type="button"
            >
              Sari peste
            </button>
          ) : (
            <button className="h-12 min-w-24 rounded-full px-3 text-left text-sm font-semibold text-muted-foreground" onClick={onDone} type="button">
              Închide
            </button>
          )}
          <h1 className="min-w-0 flex-1 truncate text-center text-[17px] font-extrabold">{firstTime ? 'Fă-ți avatarul' : 'Avatarul tău'}</h1>
          <div className="flex min-w-24 justify-end">
            <button
              className="flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-60"
              disabled={busy || !look}
              onClick={() => finish(look)}
              type="button"
            >
              {busy && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />}
              Gata
            </button>
          </div>
        </header>

        <section aria-label="Avatarul tău" className="bf-avatar-stage relative h-[42dvh] min-h-[210px] shrink-0 overflow-hidden">
          {firstTime && (
            <p className="absolute inset-x-0 top-3 z-10 px-6 text-center text-sm font-semibold text-white/80">Așa te văd ceilalți în clasament</p>
          )}
          <div aria-hidden className="bf-avatar-floor" />
          <div className="absolute inset-x-0 top-[11%] bottom-[15%] flex items-end justify-center">
            {look ? (
              <div className="flex h-full w-full origin-bottom items-end justify-center" ref={stage}>
                <AvatarStage look={look} />
              </div>
            ) : (
              <AvatarPortrait className="h-full w-auto max-w-full opacity-70" look={null} plain size={320} />
            )}
          </div>
          <span className="absolute bottom-2.5 left-1/2 max-w-[70%] -translate-x-1/2 truncate rounded-full border border-white/15 bg-black/50 px-4 py-1.5 text-sm font-bold text-white backdrop-blur">
            {nickname}
          </span>
          <button
            className="absolute top-[52%] right-3 flex -translate-y-1/2 flex-col items-center gap-1 text-[11px] font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
            disabled={busy || !options.data}
            onClick={shuffle}
            type="button"
          >
            <span className="flex size-14 items-center justify-center rounded-full border border-white/20 bg-black/50 shadow-lg backdrop-blur">
              <svg aria-hidden fill="none" height="28" viewBox="0 0 24 24" width="28">
                <rect fill="#cdf551" height="17" rx="4.2" width="17" x="3.5" y="3.5" />
                <circle cx="8.3" cy="8.3" fill="#14150f" r="1.7" />
                <circle cx="12" cy="12" fill="#14150f" r="1.7" />
                <circle cx="15.7" cy="15.7" fill="#14150f" r="1.7" />
              </svg>
            </span>
            Aleatoriu
          </button>
        </section>

        <nav aria-label="Categorii" className="flex shrink-0 border-b border-border bg-card">
          {CATEGORIES.map((entry) => {
            const active = entry.key === category
            return (
              <button
                aria-pressed={active}
                className={
                  active
                    ? 'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-bold text-foreground'
                    : 'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold text-muted-foreground'
                }
                key={entry.key}
                onClick={() => setCategory(entry.key)}
                type="button"
              >
                <svg aria-hidden fill="currentColor" height="22" viewBox="0 0 24 24" width="22">
                  {entry.icon}
                </svg>
                {entry.label}
                {active && <span aria-hidden className="absolute inset-x-5 bottom-0 h-[3px] rounded-t-full bg-primary" />}
              </button>
            )
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {save.isError && (
            <p className="mb-3 rounded-xl border border-destructive/40 p-3 text-sm text-destructive" role="alert">
              {describeError(save.error)}
            </p>
          )}

          {options.isPending && <p className="py-6 text-center text-sm text-muted-foreground">Se încarcă opțiunile…</p>}

          {options.isError && (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <p className="text-sm text-destructive" role="alert">
                {describeError(options.error)}
              </p>
              <button className="h-12 rounded-full bg-surface-2 px-6 text-sm font-bold" onClick={() => void options.refetch()} type="button">
                Încearcă din nou
              </button>
              {firstTime && (
                <button className="h-11 px-4 text-sm font-semibold text-muted-foreground" onClick={onDone} type="button">
                  Mai târziu
                </button>
              )}
            </div>
          )}

          {options.data && look && <Choices category={category} look={look} onChange={change} options={options.data} />}
        </div>
      </div>
    </main>
  )
}

type ChoicesProps = {
  category: Category
  look: AvatarLook
  options: AvatarOptions
  onChange: (part: Partial<AvatarLook>) => void
}

/** The choices of one category: a colour row where the part has colours, then the tiles. */
function Choices({ category, look, options, onChange }: ChoicesProps) {
  if (category === 'skin') {
    return (
      <div className="grid grid-cols-4 gap-2.5">
        {options.skinColors.map((colour, index) => (
          <Tile key={colour} label={`Ton de piele ${index + 1}`} onClick={() => onChange({ skinColor: colour })} selected={look.skinColor === colour}>
            <AvatarPortrait look={{ ...look, skinColor: colour }} size={64} />
          </Tile>
        ))}
      </div>
    )
  }

  if (category === 'hair') {
    return (
      <div className="flex flex-col gap-4">
        <Swatches colours={options.hairColors} label="Culoarea părului" onPick={(hairColor) => onChange({ hairColor })} selected={look.hairColor} />
        <div className="grid grid-cols-3 gap-2.5">
          {options.hair.map((choice) => (
            <Tile key={choice.key} name={choice.name} onClick={() => onChange({ hair: choice.key })} selected={look.hair === choice.key}>
              <AvatarPortrait look={{ ...look, hair: choice.key }} size={84} />
            </Tile>
          ))}
        </div>
      </div>
    )
  }

  if (category === 'outfit') {
    return (
      <div className="flex flex-col gap-4">
        <Swatches colours={options.outfitColors} label="Culoarea ținutei" onPick={(outfitColor) => onChange({ outfitColor })} selected={look.outfitColor} />
        <div className="grid grid-cols-3 gap-2.5">
          {options.outfits.map((choice) => (
            <Tile key={choice.key} name={choice.name} onClick={() => onChange({ outfit: choice.key })} selected={look.outfit === choice.key}>
              <AvatarPortrait look={{ ...look, outfit: choice.key }} size={84} />
            </Tile>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-3 gap-2.5">
      {options.accessories.map((choice) => (
        <Tile key={choice.key} name={choice.name} onClick={() => onChange({ accessory: choice.key })} selected={look.accessory === choice.key}>
          <AvatarPortrait look={{ ...look, accessory: choice.key }} size={84} />
        </Tile>
      ))}
    </div>
  )
}

type TileProps = {
  selected: boolean
  onClick: () => void
  /** Shown under the picture. */
  name?: string
  /** For a tile without a visible name. */
  label?: string
  children: ReactNode
}

function Tile({ selected, onClick, name, label, children }: TileProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={selected}
      className={
        selected
          ? 'flex min-h-12 flex-col items-center gap-1.5 rounded-2xl bg-primary/12 px-1 py-2.5 ring-2 ring-primary'
          : 'flex min-h-12 flex-col items-center gap-1.5 rounded-2xl bg-surface-2 px-1 py-2.5 ring-1 ring-transparent active:bg-surface-3'
      }
      onClick={onClick}
      type="button"
    >
      {children}
      {name && <span className="flex min-h-[2.3em] w-full items-center justify-center px-1 text-center text-[12.5px] leading-[1.15] font-semibold">{name}</span>}
    </button>
  )
}

type SwatchesProps = {
  label: string
  colours: string[]
  selected: string
  onPick: (colour: string) => void
}

function Swatches({ label, colours, selected, onPick }: SwatchesProps) {
  return (
    <div aria-label={label} className="flex items-center justify-between gap-1" role="group">
      {colours.map((colour, index) => {
        const active = colour === selected
        return (
          <button
            aria-label={`${label}: ${COLOUR_NAMES[colour] ?? `varianta ${index + 1}`}`}
            aria-pressed={active}
            className="flex size-12 shrink-0 items-center justify-center rounded-full"
            key={colour}
            onClick={() => onPick(colour)}
            type="button"
          >
            <span
              className={
                active
                  ? 'size-9 rounded-full ring-2 ring-primary ring-offset-[3px] ring-offset-card'
                  : 'size-9 rounded-full ring-1 ring-white/25'
              }
              style={{ background: colour }}
            />
          </button>
        )
      })}
    </div>
  )
}
