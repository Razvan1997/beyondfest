using BeyondFest.Server.Features.World;

namespace BeyondFest.Server.Features.Ai;

/// <summary>How quest drafts are produced. <c>Demo</c>: prepared scenarios, no AI model at runtime.</summary>
public enum GeneratorMode
{
    Demo,
}

/// <summary>What a quest asks the participant to do.</summary>
public enum ObjectiveKind
{
    /// <summary>Take a number of collectibles the quest places in a zone.</summary>
    Collect,

    /// <summary>
    /// Be in a zone, inside the quest's window, for <c>Count</c> minutes in a row. The server decides
    /// from the positions the phone reports; it places nothing and keeps no position.
    /// </summary>
    Attend,

    /// <summary>
    /// Walk about <c>Count</c> steps in the festival inside the quest's window. The server estimates
    /// them from the distance between the positions the phone reports; it keeps only the last point
    /// in memory and only the count in the database.
    /// </summary>
    Steps,

    /// <summary>
    /// Win <c>Count</c> duels in a row inside the quest's window, counted from the moment the quest
    /// was accepted. A loss or a draw starts the series again; a duel that was never played changes
    /// nothing.
    /// </summary>
    DuelStreak,
}

/// <summary>
/// The task of a draft. <c>Collect</c>: which collectible, how many, in which zone and exactly where.
/// <c>Attend</c>: <c>Count</c> is the minutes to stay in the zone; no collectible, no positions.
/// <c>Steps</c>: <c>Count</c> is the steps to walk. <c>DuelStreak</c>: <c>Count</c> is the wins in a
/// row; <c>DifferentOpponents</c> asks for a new opponent for every win, and <c>OnlyAgainst</c>, when
/// it is not empty, names the only participants whose duels count.
/// </summary>
public sealed record DraftObjective(
    ObjectiveKind Kind,
    string ResourceKey,
    int Count,
    string ZoneKey,
    IReadOnlyList<LatLng> Positions,
    bool DifferentOpponents = true,
    IReadOnlyList<Guid>? OnlyAgainst = null);

/// <summary>When the quest can be played.</summary>
public sealed record DraftWindow(DateTime StartsUtc, DateTime EndsUtc);

/// <summary>
/// What finishing the quest gives: tokens and, optionally, one prize of the catalog, to the first
/// <c>MaxWinners</c> participants only. A draft that does not say gets the default cap.
/// </summary>
public sealed record DraftReward(int Tokens, string? PrizeKey = null, int MaxWinners = DraftReward.DefaultWinners)
{
    public const int DefaultWinners = 10;
}

/// <summary>
/// A quest as a generator proposes it. It is only a proposal: every field is checked by
/// <c>QuestDraftValidator</c> against the real festival, and nothing reaches participants before
/// the organizer approves it.
/// </summary>
public sealed record QuestDraftContent(
    string Title,
    string NpcKey,
    string NpcDialogue,
    string Reasoning,
    DraftObjective Objective,
    DraftWindow Window,
    DraftReward Reward);

/// <summary>One prepared scenario the organizer can pick: its id and the exact request it answers.</summary>
public sealed record QuestScenario(string Id, string Prompt);

/// <summary>What a generator may know about the festival: where it is and what time it is.</summary>
public sealed record GeneratorContext(LatLng Center, DateTime NowUtc);

/// <summary>
/// Produces quest drafts for the organizer. A generator never writes to the database and never
/// grants anything: its draft goes through <c>QuestDraftValidator</c> and the organizer's approval
/// before it is published. A language model could later stand behind this interface; today the
/// only implementation is <see cref="ScriptedQuestGenerator"/>.
/// </summary>
public interface IQuestGenerator
{
    GeneratorMode Mode { get; }

    /// <summary>The requests this generator can answer, in the order they are offered.</summary>
    IReadOnlyList<QuestScenario> Scenarios { get; }

    /// <summary>
    /// The scenario a request is for: by its id, or by its exact text. Null when the request is
    /// not one of the prepared scenarios; the caller then says so instead of making something up.
    /// </summary>
    QuestScenario? Match(string? scenarioId, string? intent);

    /// <summary>The draft of a scenario. The same scenario at the same time gives the same draft.</summary>
    QuestDraftContent Generate(QuestScenario scenario, GeneratorContext context);
}
