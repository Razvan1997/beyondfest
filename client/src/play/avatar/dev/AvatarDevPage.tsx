import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiGet, describeError } from '@/api/client'
import { useAvatarOptions, type AvatarLook } from '@/play/avatar/avatar'
import AvatarEditor from '@/play/avatar/AvatarEditor'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'
import { useSession, withSession } from '@/shared/session'

/**
 * Development only: the avatar editor on its own, and a sheet of every part at the sizes the
 * product uses (32, 40, 64 px), to check that the drawing still reads when small.
 */
export default function AvatarDevPage() {
  const session = useSession('player')
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => withSession('player', (token) => apiGet('/api/me', token)),
    enabled: session !== null,
  })
  const [editing, setEditing] = useState<'first' | 'change' | null>('first')

  if (!session) {
    return (
      <main className="p-6">
        <p className="text-muted-foreground">Intră întâi în festival.</p>
        <Link className="mt-3 inline-block font-bold text-primary" to="/play?code=BF-DEMO">
          Deschide /play
        </Link>
      </main>
    )
  }

  if (me.isPending) return <p className="p-6 text-muted-foreground">Se încarcă…</p>
  if (me.isError) return <p className="p-6 text-destructive">{describeError(me.error)}</p>

  if (editing) {
    return <AvatarEditor firstTime={editing === 'first'} initial={me.data.avatar ?? null} nickname={me.data.nickname} onDone={() => setEditing(null)} />
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-extrabold">Avatar · {me.data.nickname}</h1>
        <button className="h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground" onClick={() => setEditing('first')} type="button">
          Editor (prima dată)
        </button>
        <button className="h-11 rounded-full bg-surface-2 px-5 text-sm font-bold" onClick={() => setEditing('change')} type="button">
          Editor (schimbare)
        </button>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold text-muted-foreground">Salvat pe server ({me.data.avatar ? 'are avatar' : 'fără avatar'})</h2>
        <div className="flex items-end gap-4 rounded-2xl bg-card p-4">
          {[32, 40, 64, 128].map((size) => (
            <AvatarPortrait key={size} look={me.data.avatar} size={size} />
          ))}
          <AvatarPortrait look={null} size={40} />
        </div>
        <pre className="overflow-x-auto rounded-xl bg-card p-3 font-mono text-xs" data-testid="saved-look">
          {JSON.stringify(me.data.avatar)}
        </pre>
      </section>

      <Sheet base={me.data.avatar ?? null} />
    </main>
  )
}

/** Every choice of every list applied to one look, at 32 and 64 px. */
function Sheet({ base }: { base: AvatarLook | null }) {
  const options = useAvatarOptions()
  if (!options.data) return null
  const look = base ?? options.data.default
  const rows: { title: string; looks: { key: string; look: AvatarLook }[] }[] = [
    { title: 'Piele', looks: options.data.skinColors.map((skinColor) => ({ key: skinColor, look: { ...look, skinColor } })) },
    { title: 'Păr', looks: options.data.hair.map((choice) => ({ key: choice.key, look: { ...look, hair: choice.key } })) },
    { title: 'Păr sub șapcă', looks: options.data.hair.map((choice) => ({ key: choice.key, look: { ...look, hair: choice.key, accessory: 'cap' } })) },
    { title: 'Culoarea părului', looks: options.data.hairColors.map((hairColor) => ({ key: hairColor, look: { ...look, hairColor } })) },
    { title: 'Ținută', looks: options.data.outfits.map((choice) => ({ key: choice.key, look: { ...look, outfit: choice.key } })) },
    { title: 'Culoarea ținutei', looks: options.data.outfitColors.map((outfitColor) => ({ key: outfitColor, look: { ...look, outfitColor } })) },
    { title: 'Accesoriu', looks: options.data.accessories.map((choice) => ({ key: choice.key, look: { ...look, accessory: choice.key } })) },
    { title: 'Cheie necunoscută', looks: [{ key: 'unknown', look: { ...look, hair: 'nope', outfit: 'nope', accessory: 'nope', hairColor: 'red' } }] },
  ]
  return (
    <section className="flex flex-col gap-4">
      {rows.map((row) => (
        <div className="flex flex-col gap-2" key={row.title}>
          <h2 className="text-sm font-bold text-muted-foreground">{row.title}</h2>
          <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-card p-3">
            {row.looks.map((entry) => (
              <span className="flex flex-col items-center gap-1" key={entry.key}>
                <span className="flex items-end gap-1.5">
                  <AvatarPortrait look={entry.look} size={64} />
                  <AvatarPortrait look={entry.look} size={32} />
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">{entry.key}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
