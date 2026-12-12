import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { festivalHour, type AdminSpawn } from '@/shared/world'
import { DraftCard } from './GameMasterPanel'
import { useAdminWorld, useGameMaster, type GameMaster, type PublishedQuest } from './gamemaster'
import MissionForm from './MissionForm'
import { objectiveSummary } from './missionKinds'

const eyebrow = 'text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'

/** On the festival's clock, the one the organizer picked the hours on. */
function clock(isoUtc: string, timeZoneId: string): string {
  return festivalHour(isoUtc, timeZoneId)
}

/** The quests a character offers now or will offer: published and not over yet. */
function offeredNow(state: GameMaster): PublishedQuest[] {
  return state.quests.filter((quest) => quest.status === 'Published' && Date.parse(quest.endsUtc) > Date.parse(state.serverUtc))
}

/**
 * On the organizer's map, under a selected character: the mission it offers or waits to offer, and
 * the way to give it one. The mission is configured in a sheet over the map, from the catalogue.
 */
export function NpcMission({ spawn }: { spawn: AdminSpawn }) {
  const state = useGameMaster()
  const world = useAdminWorld()
  const zone = world.data?.festival.timeZoneId ?? 'Europe/Bucharest'
  const [open, setOpen] = useState(false)
  if (spawn.kind !== 'Npc') return null

  const data = state.data
  const current = data ? offeredNow(data).find((quest) => quest.npcName === spawn.name) : undefined
  const waiting = data?.drafts.find((draft) => draft.status === 'Pending' && draft.content.npcKey === spawn.resourceKey)
  const now = data ? Date.parse(data.serverUtc) : 0

  return (
    <section aria-label="Misiunea personajului" className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
      <h3 className={eyebrow}>Misiunea personajului</h3>
      {!data ? (
        <p className="text-sm text-muted-foreground">Se încarcă misiunile…</p>
      ) : current ? (
        <div className="flex flex-col gap-1">
          <p className="leading-tight font-extrabold">{current.title}</p>
          <p className="text-sm text-muted-foreground">
            {objectiveSummary(current.objectiveKind, current.targetCount, current.resourceName)} · {current.zoneName}
          </p>
          <p className={current.isOpen ? 'text-sm font-semibold text-ok' : 'text-sm font-semibold text-muted-foreground'}>
            {current.isOpen
              ? `Deschisă până la ${clock(current.endsUtc, zone)}`
              : Date.parse(current.startsUtc) > now
                ? `Programată ${clock(current.startsUtc, zone)} – ${clock(current.endsUtc, zone)}`
                : 'Încheiată'}
          </p>
          <p className="font-mono text-[13px] tabular-nums">
            {current.accepted} au acceptat · {current.completed} din {current.maxWinners} câștigători
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nu oferă nicio misiune acum.</p>
      )}
      {waiting && (
        <p className="text-[13px] leading-snug font-semibold text-warn">
          Un draft așteaptă decizia ta: „{waiting.content.title}”{waiting.problems.length > 0 ? ', cu reguli încălcate' : ''}.
        </p>
      )}
      {spawn.status !== 'Published' ? (
        <p className="text-[13px] text-muted-foreground">Publică personajul ca să-i poți da o misiune.</p>
      ) : (
        <button
          className="h-12 w-full rounded-xl bg-primary px-4 text-[15px] font-bold text-primary-foreground active:opacity-80 disabled:opacity-50"
          disabled={!data}
          onClick={() => setOpen(true)}
          type="button"
        >
          {waiting ? 'Vezi draftul sau scrie altă misiune' : current ? 'Configurează altă misiune' : 'Configurează misiunea'}
        </button>
      )}
      {open && data && <NpcMissionSheet onClose={() => setOpen(false)} spawn={spawn} state={data} waitingId={waiting?.id ?? null} />}
    </section>
  )
}

type NpcMissionSheetProps = {
  spawn: AdminSpawn
  state: GameMaster
  /** A draft for this character that already waits: shown first, so it is not written twice. */
  waitingId: string | null
  onClose: () => void
}

/**
 * Over the map: the catalogue form, already set to this character. Once the server has the draft,
 * the same card as in the Game Master tab shows the validator's verdict and the two decisions.
 */
function NpcMissionSheet({ spawn, state, waitingId, onClose }: NpcMissionSheetProps) {
  const world = useAdminWorld()
  const titleId = useId()
  const [draftId, setDraftId] = useState<string | null>(waitingId)
  const draft = draftId ? state.drafts.find((candidate) => candidate.id === draftId) : undefined
  const offered = offeredNow(state)

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  // On document.body: the map's bottom sheet moves with a transform, which would hold a fixed layer inside it.
  return createPortal(
    <div className="fixed inset-0 z-[2000] flex justify-center bg-black/60 lg:items-center lg:p-6">
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="flex h-full w-full max-w-xl flex-col bg-background lg:h-auto lg:max-h-full lg:rounded-2xl lg:border lg:border-border"
        role="dialog"
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <h2 className="min-w-0 flex-1 truncate text-[17px] font-extrabold" id={titleId}>
            Misiune pentru {spawn.name}
          </h2>
          <button
            aria-label="Închide"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl text-2xl text-muted-foreground active:bg-surface-2"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {!draftId ? (
            <MissionForm
              npcKey={spawn.resourceKey}
              nowUtc={state.serverUtc}
              offered={offered}
              onCreated={setDraftId}
              rules={state.rules}
              world={world.data}
            />
          ) : !draft ? (
            <p className="text-sm text-muted-foreground">Se verifică misiunea…</p>
          ) : draft.status === 'Pending' ? (
            <div className="flex flex-col gap-3">
              <DraftCard
                draft={draft}
                fresh={false}
                replaces={offered.find((quest) => quest.npcName === draft.npcName)}
                rules={state.rules}
                world={world.data}
              />
              <button
                className="h-12 rounded-xl border border-input text-[15px] font-bold active:bg-surface-2"
                onClick={() => setDraftId(null)}
                type="button"
              >
                Scrie altă misiune
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p
                className={
                  draft.status === 'Approved'
                    ? 'rounded-xl border border-ok/40 bg-ok/5 p-3.5 text-[15px] font-bold text-ok'
                    : 'rounded-xl border border-border bg-surface-2 p-3.5 text-[15px] font-bold text-muted-foreground'
                }
                role="status"
              >
                {draft.status === 'Approved'
                  ? `Publicată. ${spawn.name} oferă „${draft.content.title}” festivalierilor, în fereastra ei.`
                  : `Draftul „${draft.content.title}” a fost respins. Nimic nu s-a publicat.`}
              </p>
              <button
                className="h-12 rounded-xl bg-primary text-[15px] font-bold text-primary-foreground active:opacity-80"
                onClick={onClose}
                type="button"
              >
                Gata
              </button>
              <button
                className="h-12 rounded-xl border border-input text-[15px] font-bold active:bg-surface-2"
                onClick={() => setDraftId(null)}
                type="button"
              >
                Scrie altă misiune
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
