import { describeError } from '@/api/client'
import { glass, QuestIcon } from '@/play/explore/Hud'
import { PrimaryButton } from '@/shared/ui'
import type { MapSpawn, PlayerPosition } from '@/shared/world'
import './quests.css'
import { QuestKindNote } from './QuestKindNote'
import { QuestPips, QuestProgress, QuestReward, QuestSeal, TimeLeft } from './QuestParts'
import { nextTargetId, objectiveText, questBadge, timeLeftText, useFestivalTimeZone, useQuests, useServerNow, type Quest } from './quests'

/**
 * The round quest button of the camera screen. Its pill shows how far the running mission is;
 * a lime dot says a character has a mission the participant has not taken yet.
 */
export function QuestButton({ onOpen }: { onOpen: () => void }) {
  const quests = useQuests()
  const { pill, offered } = questBadge(quests.data?.quests)
  const label = pill ? `Misiuni · în curs ${pill.replace('/', ' din ')}` : offered ? 'Misiuni · una nouă' : 'Misiuni'
  return (
    <button aria-label={label} className={`pointer-events-auto relative flex size-12 items-center justify-center rounded-full ${glass}`} onClick={onOpen} type="button">
      <QuestIcon />
      {pill ? <span className="bf-quest-pill">{pill}</span> : offered ? <span aria-hidden className="bf-quest-dot" /> : null}
    </button>
  )
}

type QuestSheetProps = {
  /** Everything on the participant's map, to find a mission's next object. */
  spawns: MapSpawn[]
  position: PlayerPosition | null
  /** Makes the camera guide to this resource (a character or a mission's object). */
  onGuide: (spawnId: string) => void
  onClose: () => void
}

const order: Record<Quest['state'], number> = { Accepted: 0, Offered: 1, Completed: 2 }

/**
 * The participant's missions, over the camera screen: the running ones, the ones characters offer,
 * the finished ones. Nothing is accepted or collected from here: a mission is taken from its
 * character and its objects are collected where they stand. This list only shows the way.
 */
export function QuestSheet({ spawns, position, onGuide, onClose }: QuestSheetProps) {
  const quests = useQuests()
  const now = useServerNow()
  const list = [...(quests.data?.quests ?? [])].sort((a, b) => order[a.state] - order[b.state])
  const go = (spawnId: string) => {
    onGuide(spawnId)
    onClose()
  }

  return (
    <div aria-label="Misiunile tale" aria-modal className="fixed inset-0 z-[1900] flex items-end justify-center bg-black/55" role="dialog">
      <button aria-label="Închide" className="absolute inset-0 cursor-default" onClick={onClose} type="button" />
      <div className="bf-rise relative flex max-h-[82dvh] w-full max-w-md flex-col rounded-t-3xl border border-b-0 border-border bg-card">
        <div className="flex items-center gap-3 p-4 pb-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <QuestIcon />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl leading-tight font-extrabold">Misiuni</h2>
            <p className="truncate text-[13px] text-muted-foreground">Ți le dau personajele festivalului.</p>
          </div>
          <button aria-label="Închide" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground" onClick={onClose} type="button">
            <svg aria-hidden fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" viewBox="0 0 24 24" width="20">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {quests.isPending && <p className="py-6 text-center text-sm text-muted-foreground">Se încarcă misiunile…</p>}

          {quests.isError && (
            <div className="flex flex-col gap-2.5 py-2">
              <p className="text-sm font-semibold text-destructive" role="alert">
                {describeError(quests.error)}
              </p>
              <PrimaryButton onClick={() => void quests.refetch()} type="button">
                Încearcă din nou
              </PrimaryButton>
            </div>
          )}

          {quests.isSuccess && list.length === 0 && (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
                <QuestIcon />
              </span>
              <p className="max-w-[18rem] text-sm text-muted-foreground">
                <span className="block text-base font-bold text-foreground">Nicio misiune acum.</span>
                Personajele de pe hartă îți dau misiuni când organizatorul le publică.
              </p>
            </div>
          )}

          {list.map((quest) => (
            <QuestRow key={quest.id} next={nextTargetId(quest, spawns, position)} now={now} onGo={go} quest={quest} />
          ))}
        </div>
      </div>
    </div>
  )
}

const rowButton = 'flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold'

function QuestRow({ quest, next, now, onGo }: { quest: Quest; next: string | null; now: number; onGo: (spawnId: string) => void }) {
  const zone = useFestivalTimeZone()
  if (quest.state === 'Completed') {
    return (
      <article className="flex items-center gap-3 rounded-2xl border border-wealth/30 bg-surface-2 p-3">
        <QuestSeal />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold tracking-[0.08em] text-wealth uppercase">Îndeplinită · {quest.npcName}</p>
          <h3 className="truncate leading-tight font-extrabold">{quest.title}</h3>
          <div className="mt-1.5">
            <QuestReward mode="received" quest={quest} />
          </div>
        </div>
      </article>
    )
  }

  const running = quest.state === 'Accepted'
  return (
    <article className="bf-quest-card flex flex-col gap-2.5 p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0">
          <span className="block text-[11px] font-bold tracking-[0.08em] text-primary uppercase">
            {running ? 'În curs' : 'Nouă'} · {quest.npcName}
          </span>
          <span className="block truncate text-lg leading-tight font-extrabold">{quest.title}</span>
        </p>
        <TimeLeft text={timeLeftText(quest.endsUtc, now)} />
      </div>
      <p className="text-sm">{objectiveText(quest, zone)}</p>
      <QuestKindNote quest={quest} />
      {running ? (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <QuestProgress collected={quest.collected} targetCount={quest.targetCount} />
          </div>
          {quest.objectiveKind === 'Collect' && <QuestPips collected={quest.collected} targetCount={quest.targetCount} />}
        </div>
      ) : (
        <QuestReward mode="promised" quest={quest} />
      )}
      {running ? (
        next && (
          <button className={`${rowButton} bg-primary text-primary-foreground`} onClick={() => onGo(next)} type="button">
            {quest.collected === 0 ? 'Arată-mi primul' : 'Arată-mi următorul'}
          </button>
        )
      ) : (
        <button className={`${rowButton} bg-primary text-primary-foreground`} onClick={() => onGo(quest.npcSpawnId)} type="button">
          Du-mă la {quest.npcName}
        </button>
      )}
      {!running && <p className="text-[12px] text-muted-foreground">Misiunea o accepți la personaj, când ești lângă el.</p>}
    </article>
  )
}
