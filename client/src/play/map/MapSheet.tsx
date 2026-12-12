import type { ReactNode } from 'react'
import { SpawnArt } from '@/play/map/SpawnArt'
import { resourceKindLabel, type MapSpawn } from '@/shared/world'

/** A light tile behind each picture, like the map: the dark chests would vanish on the dark sheet. */
const artTile = 'flex shrink-0 items-center justify-center bg-[#e9edf3]'

type SelectedSpawnCardProps = {
  spawn: MapSpawn
  zoneName: string
  onClose: () => void
  /** What the participant can do with it (open, talk…). Empty until those slices land. */
  actions?: ReactNode
}

/** The resource the participant tapped: what it is, where it is, and what can be done with it. */
export function SelectedSpawnCard({ spawn, zoneName, onClose, actions }: SelectedSpawnCardProps) {
  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-1">
      <div className="flex items-center gap-3">
        <span className={`size-16 rounded-2xl ${artTile}`}>
          <SpawnArt assetKey={spawn.assetKey} claimed={spawn.claimed} kind={spawn.kind} size={56} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold">{spawn.name}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {resourceKindLabel[spawn.kind]} · {zoneName}
            {state(spawn)}
          </span>
        </span>
        <button
          aria-label="Închide"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground"
          onClick={onClose}
          type="button"
        >
          <svg aria-hidden fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 24 24" width="18">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {spawn.closed ? (
        <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted-foreground">
          {spawn.closed === 'notYet' ? (
            <>
              <span className="font-semibold text-foreground">Încă nu a apărut: {spawn.note}.</span> Fii lângă el atunci ca să-l deschizi.
            </>
          ) : (
            <>
              <span className="font-semibold text-foreground">Epuizat.</span> L-au deschis deja toți participanții pentru care era. Caută altul pe hartă.
            </>
          )}
        </p>
      ) : (
        actions
      )}
    </div>
  )
}

/** What is written after a resource's kind and zone: taken, not here yet, used up. */
function state(spawn: MapSpawn): string {
  if (spawn.claimed) return ' · luat deja'
  return spawn.note ? ` · ${spawn.note}` : ''
}

type NowOnMapProps = {
  spawns: MapSpawn[]
  zoneName: (spawn: MapSpawn) => string
  open: boolean
  onToggle: () => void
  onSelect: (spawnId: string) => void
  /** False while the world is still loading: the empty text would be a lie. */
  ready: boolean
}

/** The list of everything published, folded into a handle until the participant pulls it up. */
export function NowOnMap({ spawns, zoneName, open, onToggle, onSelect, ready }: NowOnMapProps) {
  return (
    <div className="flex flex-col">
      <button
        aria-controls="now-on-map"
        aria-expanded={open}
        className="flex min-h-14 flex-col items-center gap-1.5 px-4 pt-2 pb-2"
        onClick={onToggle}
        type="button"
      >
        <span aria-hidden className="h-1 w-10 rounded-full bg-border" />
        <span className="flex w-full items-center justify-between">
          <span className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">Pe hartă acum</span>
          <span className="flex items-center gap-2 font-mono text-sm text-foreground tabular-nums">
            {spawns.length}
            <svg
              aria-hidden
              className={open ? 'rotate-180 text-muted-foreground' : 'text-muted-foreground'}
              fill="none"
              height="16"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              width="16"
            >
              <path d="m6 15 6-6 6 6" />
            </svg>
          </span>
        </span>
      </button>

      {open && (
        <div className="max-h-[42dvh] overflow-y-auto px-4 pb-2" id="now-on-map">
          {ready && spawns.length === 0 && (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              Organizatorul n-a publicat încă nimic. Ce publică apare aici imediat, fără reîncărcare.
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {spawns.map((spawn) => (
              <li key={spawn.id}>
                <button
                  className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left"
                  onClick={() => onSelect(spawn.id)}
                  type="button"
                >
                  <span className={`size-12 rounded-xl ${artTile}`}>
                    <SpawnArt assetKey={spawn.assetKey} claimed={spawn.claimed} kind={spawn.kind} size={44} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{spawn.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {resourceKindLabel[spawn.kind]} · {zoneName(spawn)}
                      {state(spawn)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
