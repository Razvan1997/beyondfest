import { useEffect, useRef, useState } from 'react'
import { describeError } from '@/api/client'
import type { PlayerLocation } from '@/play/position'
import { PrimaryButton } from '@/shared/ui'
import type { MapSpawn } from '@/shared/world'
import './quests.css'
import { QuestKindNote } from './QuestKindNote'
import { placesGone } from './questKinds'
import { QuestPips, QuestProgress, QuestReward, QuestSeal, TimeLeft } from './QuestParts'
import {
  nextTargetId,
  objectiveText,
  questOf,
  timeLeftText,
  useAcceptQuest,
  useFestivalTimeZone,
  useQuests,
  useServerNow,
  type Quest,
} from './quests'

/**
 * How long "mission accepted" stays in view before the camera starts guiding to the first object,
 * in milliseconds. The server has already answered; this is only time to see the answer.
 */
const ACCEPTED_MS = 1300

const secondaryButton =
  'flex h-12 items-center justify-center gap-2 rounded-2xl border border-input px-3 text-sm font-bold active:bg-surface-2'

type NpcTalkProps = {
  /** The character the participant stands next to. */
  spawn: MapSpawn
  /** Everything on the participant's map: the mission's objects are among them once it is accepted. */
  spawns: MapSpawn[]
  location: PlayerLocation
  /** Makes the camera guide to this resource. */
  onGuide: (spawnId: string) => void
}

/**
 * Talking to a character, in the camera screen, when the participant is next to it: what it says,
 * the mission it offers and, once taken, how far the mission is. The words and the reward come
 * from the server; accepting sends only which mission and where the phone is.
 */
export function NpcTalk({ spawn, spawns, location, onGuide }: NpcTalkProps) {
  const quests = useQuests()
  const accept = useAcceptQuest()
  const now = useServerNow()
  const zone = useFestivalTimeZone()
  const [guideTo, setGuideTo] = useState<string | null>(null)
  const [justAccepted, setJustAccepted] = useState<string | null>(null)
  // The mission whose card the participant asked to see, after reading what the character says.
  const [opened, setOpened] = useState<string | null>(null)

  const guide = useRef(onGuide)
  useEffect(() => {
    guide.current = onGuide
  })
  useEffect(() => {
    if (!guideTo) return
    const timer = window.setTimeout(() => {
      setGuideTo(null)
      guide.current(guideTo)
    }, ACCEPTED_MS)
    return () => window.clearTimeout(timer)
  }, [guideTo])

  if (quests.isPending) {
    return <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted-foreground">Se încarcă ce are de spus…</p>
  }

  if (quests.isError) {
    return (
      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(quests.error)}
        </p>
        <button className={secondaryButton} onClick={() => void quests.refetch()} type="button">
          Încearcă din nou
        </button>
      </div>
    )
  }

  const quest = questOf(quests.data.quests, spawn.id)

  if (!quest) {
    return <p className="bf-quest-bubble">Salut! Acum n-am nicio misiune pentru tine. Mai treci pe la mine: organizatorul îmi dă mereu altele.</p>
  }

  if (quest.state === 'Completed') {
    return (
      <div className="flex flex-col gap-2.5">
        <p className="bf-quest-bubble">Mulțumesc! Ai dus misiunea până la capăt.</p>
        <div className="bf-quest-card flex items-center gap-3">
          <QuestSeal />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold tracking-[0.08em] text-wealth uppercase">Misiune îndeplinită</p>
            <h3 className="truncate leading-tight font-extrabold">{quest.title}</h3>
            <div className="mt-1.5">
              <QuestReward mode="received" quest={quest} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (quest.state === 'Accepted') {
    const next = nextTargetId(quest, spawns, location.position)
    const fresh = justAccepted === quest.id
    return (
      <div className="flex flex-col gap-2.5">
        <div className={`bf-quest-card flex flex-col gap-2 ${fresh ? 'bf-quest-accepted' : ''}`}>
          <MissionHead label={fresh ? 'Misiune acceptată' : 'Misiunea ta'} now={now} quest={quest} />
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <QuestProgress collected={quest.collected} targetCount={quest.targetCount} />
            </div>
            {quest.objectiveKind === 'Collect' && <QuestPips collected={quest.collected} targetCount={quest.targetCount} />}
          </div>
          <p className="text-sm text-muted-foreground">{objectiveText(quest, zone)}</p>
          <QuestKindNote demoLocation={location.position?.isDemo} quest={quest} />
        </div>
        {next && (
          <PrimaryButton
            className="h-[52px]!"
            onClick={() => {
              setGuideTo(null)
              onGuide(next)
            }}
            type="button"
          >
            {quest.collected === 0 ? 'Arată-mi primul' : 'Arată-mi următorul'}
          </PrimaryButton>
        )}
      </div>
    )
  }

  // Two short steps, so the character stays in view above the panel: first what it says, then the mission.
  if (opened !== quest.id) {
    return (
      <div className="flex flex-col gap-2.5">
        <p className="bf-quest-bubble">{quest.npcDialogue}</p>
        <PrimaryButton className="h-[52px]!" data-object-action onClick={() => setOpened(quest.id)} type="button">
          Vezi misiunea
        </PrimaryButton>
      </div>
    )
  }

  const position = location.position
  // Every winner is already there: the mission is still shown, but it can no longer be taken.
  if (placesGone(quest)) {
    return (
      <div className="bf-quest-card flex flex-col gap-1.5">
        <MissionHead label="Misiune" now={now} quest={quest} />
        <p className="text-sm">{objectiveText(quest, zone)}</p>
        <QuestKindNote quest={quest} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="bf-quest-card flex flex-col gap-1.5">
        <MissionHead label="Misiune" now={now} quest={quest} />
        <p className="text-sm">{objectiveText(quest, zone)}</p>
        <QuestKindNote quest={quest} />
        <QuestReward mode="promised" quest={quest} />
      </div>
      {accept.isError && (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {describeError(accept.error)}
        </p>
      )}
      {!position && <p className="text-sm text-muted-foreground">Nu știm unde ești acum, deci nu putem trimite acceptul. Pornește GPS-ul sau locația demo.</p>}
      <PrimaryButton
        busy={accept.isPending}
        className="h-[52px]!"
        disabled={!position}
        onClick={() => {
          if (!position) return
          accept.mutate(
            { questId: quest.id, position },
            {
              onSuccess: (accepted) => {
                setJustAccepted(accepted.id)
                // The map may not have the objects yet: the first id is enough to start guiding.
                setGuideTo(nextTargetId(accepted, spawns, position))
              },
            },
          )
        }}
        type="button"
      >
        Acceptă misiunea
      </PrimaryButton>
    </div>
  )
}

/** The top line of a mission's card: what it is, its title, and how long it still runs. */
function MissionHead({ quest, label, now }: { quest: Quest; label: string; now: number }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <p className="min-w-0">
        <span className="block text-[11px] font-bold tracking-[0.08em] text-primary uppercase">{label}</span>
        <span className="block truncate leading-tight font-extrabold">{quest.title}</span>
      </p>
      <TimeLeft text={timeLeftText(quest.endsUtc, now)} />
    </div>
  )
}
