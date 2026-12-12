using BeyondFest.Server.Features.Ai;

namespace BeyondFest.Server.Features.Quests;

public enum DraftStatus
{
    /// <summary>Waiting for the organizer's decision.</summary>
    Pending,

    /// <summary>Approved: a quest was published from it.</summary>
    Approved,

    Rejected,
}

/// <summary>
/// A quest proposal waiting for the organizer. Saved by the endpoint that asked the generator, never
/// by the generator. It gives nothing to anybody: only an approved draft becomes a <see cref="Quest"/>,
/// and it is validated again at that moment.
/// </summary>
public sealed class QuestDraft
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    /// <summary>The prepared scenario it came from (S1…S4).</summary>
    public required string ScenarioId { get; set; }

    /// <summary>The organizer's request, as text.</summary>
    public required string Intent { get; set; }

    /// <summary>The proposal itself, as JSON. Read back only through <c>QuestDrafts.Read</c>.</summary>
    public required string ContentJson { get; set; }

    public DraftStatus Status { get; set; }

    public DateTime CreatedUtc { get; set; }

    public DateTime? DecidedUtc { get; set; }
}

public enum QuestStatus
{
    Published,

    /// <summary>Closed before its time: by the organizer, or by a newer quest of the same NPC.</summary>
    Ended,
}

/// <summary>
/// A published quest: an NPC offers it, the participant accepts it and collects what it placed.
/// Every value was checked by the validator when the organizer approved the draft.
/// </summary>
public sealed class Quest
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    /// <summary>The approved draft it was published from (UNIQUE: a draft is published once).</summary>
    public Guid DraftId { get; set; }

    public required string ScenarioId { get; set; }

    public required string Title { get; set; }

    /// <summary>The placed NPC that offers it.</summary>
    public Guid NpcSpawnId { get; set; }

    public required string NpcDialogue { get; set; }

    public required string Reasoning { get; set; }

    public ObjectiveKind ObjectiveKind { get; set; }

    /// <summary>Key of the collectible the quest placed.</summary>
    public required string ResourceKey { get; set; }

    /// <summary>How many of the quest's own collectibles finish it.</summary>
    public int TargetCount { get; set; }

    public Guid ZoneId { get; set; }

    public DateTime StartsUtc { get; set; }

    public DateTime EndsUtc { get; set; }

    public int RewardTokens { get; set; }

    public string? RewardPrizeKey { get; set; }

    /// <summary>Only the first this many participants who finish it are rewarded.</summary>
    public int MaxWinners { get; set; }

    /// <summary>A duel streak asks for a different opponent for every win.</summary>
    public bool DifferentOpponents { get; set; }

    /// <summary>A duel streak counts only duels against these participants (JSON list of ids); null for anybody.</summary>
    public string? OnlyAgainstJson { get; set; }

    public QuestStatus Status { get; set; }

    public DateTime PublishedUtc { get; set; }

    public bool IsOpenAt(DateTime nowUtc) => Status == QuestStatus.Published && nowUtc >= StartsUtc && nowUtc <= EndsUtc;
}

/// <summary>A participant took the quest from its NPC. One row per quest and player (UNIQUE).</summary>
public sealed class QuestAcceptance
{
    public Guid Id { get; set; }

    public Guid QuestId { get; set; }

    public Guid PlayerId { get; set; }

    public DateTime AcceptedUtc { get; set; }
}

/// <summary>
/// How far a participant has walked for a steps quest, as a running total of the counted segments.
/// One row per quest and player (UNIQUE). Only the total: no point, no route.
/// </summary>
public sealed class QuestStepCount
{
    public Guid Id { get; set; }

    public Guid QuestId { get; set; }

    public Guid PlayerId { get; set; }

    public double Meters { get; set; }

    public DateTime UpdatedUtc { get; set; }
}

/// <summary>Why a participant's duel streak last went back to zero, or did not move.</summary>
public enum StreakBreak
{
    None,
    Lost,
    Draw,

    /// <summary>A win against somebody already beaten in this series: it does not count again.</summary>
    SameOpponent,

    /// <summary>A win the other side gave up, or lost without one real answer: it neither counts nor breaks the series.</summary>
    Forfeit,
}

/// <summary>
/// Where a participant's duel streak stands for a quest. One row per quest and player (UNIQUE).
/// </summary>
public sealed class QuestStreak
{
    public Guid Id { get; set; }

    public Guid QuestId { get; set; }

    public Guid PlayerId { get; set; }

    /// <summary>Wins in a row in the current series.</summary>
    public int Wins { get; set; }

    /// <summary>The opponents beaten in the current series (JSON list of ids).</summary>
    public required string BeatenJson { get; set; }

    public StreakBreak LastBreak { get; set; }

    /// <summary>The opponent of the duel that last broke or held the series, for the participant's note.</summary>
    public Guid? LastOpponentId { get; set; }

    public DateTime UpdatedUtc { get; set; }
}

/// <summary>
/// A finished duel already counted for a participant's streak. UNIQUE (quest, player, duel): the
/// same duel is never counted twice, however often the streak is brought up to date.
/// </summary>
public sealed class QuestStreakDuel
{
    public Guid Id { get; set; }

    public Guid QuestId { get; set; }

    public Guid PlayerId { get; set; }

    public Guid DuelId { get; set; }

    public DateTime CountedUtc { get; set; }
}

/// <summary>
/// The quest was finished and its reward granted. One row per quest and player (UNIQUE), written in
/// the same transaction as the reward: this row is what makes the reward a one-time thing.
/// </summary>
public sealed class QuestCompletion
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid QuestId { get; set; }

    public Guid PlayerId { get; set; }

    /// <summary>The tokens granted, as they were when it happened.</summary>
    public int RewardTokens { get; set; }

    /// <summary>
    /// The prize granted with it, or null when the stock was used up. Written once: the prize may
    /// later change owner in a duel, and the quest was still rewarded with it.
    /// </summary>
    public string? PrizeKey { get; set; }

    public DateTime CompletedUtc { get; set; }
}
