using System.Text.Json;
using System.Text.Json.Serialization;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Quests;

/// <summary>Where one participant stands with a quest.</summary>
public enum QuestPlayerState
{
    /// <summary>The NPC offers it; the participant has not taken it.</summary>
    Offered,

    Accepted,

    /// <summary>Finished and rewarded. Only the server sets this, when the last object is collected.</summary>
    Completed,
}

/// <summary>The prize a quest gives besides tokens, while stock lasts. <c>IsDemo</c>: fictional, labelled as such.</summary>
public sealed record QuestPrizeView(string Key, string Name, string Sponsor, bool IsDemo, string AssetKey);

/// <summary>
/// A quest as one participant sees it. <c>Collected</c> is counted by the server from what the
/// participant really collected (for a presence quest: the minutes of the stay under way);
/// <c>RewardPrizeGranted</c> tells whether the prize was still in stock when the quest was finished.
/// <c>PlacesLeft</c>: how many of the <c>MaxWinners</c> rewards are still to be won.
/// <c>TargetSpawnIds</c>: the quest's objects on the map, listed only once the participant has
/// accepted it (before that they are not there for them).
/// </summary>
public sealed record QuestView(
    Guid Id,
    string Title,
    Guid NpcSpawnId,
    string NpcName,
    string NpcDialogue,
    ObjectiveKind ObjectiveKind,
    string ResourceName,
    int TargetCount,
    int Collected,
    Guid ZoneId,
    string ZoneName,
    DateTime StartsUtc,
    DateTime EndsUtc,
    int RewardTokens,
    QuestPrizeView? RewardPrize,
    bool RewardPrizeGranted,
    QuestPlayerState State,
    DateTime? CompletedUtc,
    IReadOnlyList<Guid> TargetSpawnIds,
    int MaxWinners,
    int PlacesLeft,
    bool DifferentOpponents,
    IReadOnlyList<string> OnlyAgainst,
    string? ProgressNote);

/// <summary>Whether a participant may collect a placed resource, as far as quests are concerned.</summary>
public enum QuestGate
{
    Open,

    /// <summary>A quest's object, and the participant has not accepted that quest: for them it is not there.</summary>
    Hidden,

    /// <summary>The quest is over.</summary>
    Closed,
}

/// <summary>The stored form of a draft's content.</summary>
public static class QuestDrafts
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public static string Write(QuestDraftContent content) => JsonSerializer.Serialize(content, Options);

    public static QuestDraftContent Read(string json) =>
        JsonSerializer.Deserialize<QuestDraftContent>(json, Options) ?? throw new InvalidOperationException("Empty quest draft.");
}

/// <summary>
/// What a participant did in a quest, always read from saved rows: progress is the number of the
/// quest's own objects they collected, and "completed" exists only as a <see cref="QuestCompletion"/>.
/// </summary>
public static class QuestProgress
{
    public static async Task<(QuestGate Gate, Quest? Quest)> GateAsync(
        AppDbContext db, Spawn spawn, Guid playerId, DateTime now, CancellationToken cancellation)
    {
        if (spawn.QuestId is not { } questId)
        {
            return (QuestGate.Open, null);
        }

        var quest = await db.Quests.AsNoTracking().SingleOrDefaultAsync(q => q.Id == questId, cancellation);
        if (quest is null || !await db.QuestAcceptances.AnyAsync(a => a.QuestId == questId && a.PlayerId == playerId, cancellation))
        {
            return (QuestGate.Hidden, quest);
        }

        return (quest.IsOpenAt(now) ? QuestGate.Open : QuestGate.Closed, quest);
    }

    /// <summary>The quests whose objects this participant can see: accepted by them and open now.</summary>
    public static async Task<HashSet<Guid>> AcceptedOpenQuestIdsAsync(
        AppDbContext db, Guid playerId, DateTime now, CancellationToken cancellation) =>
        (await (from acceptance in db.QuestAcceptances.AsNoTracking()
                join quest in db.Quests.AsNoTracking() on acceptance.QuestId equals quest.Id
                where acceptance.PlayerId == playerId
                    && quest.Status == QuestStatus.Published && quest.StartsUtc <= now && quest.EndsUtc >= now
                select quest.Id).ToListAsync(cancellation)).ToHashSet();

    /// <summary>
    /// Grants the quest's reward if this participant has now collected everything and was not
    /// rewarded before. Must run inside the caller's transaction, after the claim is saved: the
    /// completion row, the tokens and the prize are saved together with that claim or not at all.
    /// </summary>
    public static async Task CompleteIfDoneAsync(
        AppDbContext db, Quest quest, Guid playerId, DateTime now, CancellationToken cancellation)
    {
        var collected = await db.Claims.CountAsync(
            claim => claim.PlayerId == playerId && db.Spawns.Any(spawn => spawn.Id == claim.SpawnId && spawn.QuestId == quest.Id),
            cancellation);

        if (collected >= quest.TargetCount)
        {
            await GrantOnceAsync(db, quest, playerId, now, cancellation);
        }
    }

    /// <summary>
    /// Records the quest as finished by this participant and gives its reward, unless that was done
    /// before. Returns whether it was granted now. Must run inside the caller's transaction, which
    /// holds the write lock: the completion row, the tokens and the prize are saved together.
    /// </summary>
    public static async Task<bool> GrantOnceAsync(
        AppDbContext db, Quest quest, Guid playerId, DateTime now, CancellationToken cancellation, DateTime? doneAtUtc = null)
    {
        // Read again here, under the caller's write lock: the organizer may have closed the quest since
        // the caller read it. The objective must have been met while the quest was open.
        var current = await db.Quests.AsNoTracking().SingleOrDefaultAsync(q => q.Id == quest.Id, cancellation);
        if (current is null || !current.IsOpenAt(doneAtUtc ?? now))
        {
            return false;
        }

        // Checked here, not left to the UNIQUE index: the request around us must not fail because of it.
        if (await db.QuestCompletions.AnyAsync(c => c.QuestId == quest.Id && c.PlayerId == playerId, cancellation))
        {
            return false;
        }

        // The organizer's cap, counted while nothing else can write: of the participants who finish at
        // the same moment, only as many as there are places left are rewarded.
        if (await db.QuestCompletions.CountAsync(c => c.QuestId == quest.Id, cancellation) >= quest.MaxWinners)
        {
            return false;
        }

        var completion = new QuestCompletion
        {
            Id = Guid.NewGuid(),
            FestivalId = quest.FestivalId,
            QuestId = quest.Id,
            PlayerId = playerId,
            RewardTokens = quest.RewardTokens,
            CompletedUtc = now,
        };
        db.QuestCompletions.Add(completion);
        Rewards.AddTokens(db, quest.FestivalId, playerId, quest.RewardTokens, claimId: null, now, questId: quest.Id);
        await db.SaveChangesAsync(cancellation);

        // When the stock is used up, the quest gives only its tokens.
        if (Catalog.FindPrize(quest.RewardPrizeKey) is { } prize
            && await Rewards.TryGrantPrizeAsync(db, quest.FestivalId, playerId, prize, claimId: null, now, cancellation, questId: quest.Id))
        {
            completion.PrizeKey = prize.Key;
            await db.SaveChangesAsync(cancellation);
        }

        return true;
    }

    public static async Task<QuestView?> ViewAsync(
        AppDbContext db, Guid festivalId, Guid playerId, Guid questId, DateTime now, CancellationToken cancellation,
        PresenceTracker? presence = null) =>
        (await ViewsAsync(db, festivalId, playerId, now, cancellation, questId, presence)).SingleOrDefault(view => view.Id == questId);

    /// <summary>
    /// The quests a participant can see: the ones open now and the ones they finished. With
    /// <paramref name="alsoQuestId"/>, that quest is included whatever its state. For a presence quest
    /// <c>Collected</c> is the whole minutes of the current stay, read from <paramref name="presence"/>.
    /// </summary>
    public static async Task<List<QuestView>> ViewsAsync(
        AppDbContext db, Guid festivalId, Guid playerId, DateTime now, CancellationToken cancellation, Guid? alsoQuestId = null,
        PresenceTracker? presence = null)
    {
        var accepted = (await db.QuestAcceptances.AsNoTracking()
            .Where(a => a.PlayerId == playerId).Select(a => a.QuestId).ToListAsync(cancellation)).ToHashSet();
        var completions = await db.QuestCompletions.AsNoTracking()
            .Where(c => c.PlayerId == playerId).ToListAsync(cancellation);
        var completed = completions.ToDictionary(c => c.QuestId, c => c.CompletedUtc);

        // What the quest gave, as written when it was finished: a prize lost later in a duel was still received.
        var prizeFrom = completions.Where(c => c.PrizeKey != null).Select(c => c.QuestId).ToHashSet();

        var quests = (await db.Quests.AsNoTracking().Where(q => q.FestivalId == festivalId).ToListAsync(cancellation))
            .Where(q => q.IsOpenAt(now) || completed.ContainsKey(q.Id) || q.Id == alsoQuestId)
            .OrderBy(q => q.PublishedUtc)
            .ToList();
        if (quests.Count == 0)
        {
            return [];
        }

        var collected = await (
            from claim in db.Claims.AsNoTracking()
            join spawn in db.Spawns.AsNoTracking() on claim.SpawnId equals spawn.Id
            where claim.PlayerId == playerId && spawn.QuestId != null
            group claim by spawn.QuestId into perQuest
            select new { QuestId = perQuest.Key, Count = perQuest.Count() }).ToDictionaryAsync(row => row.QuestId!.Value, row => row.Count, cancellation);

        var npcIds = quests.Select(q => q.NpcSpawnId).Distinct().ToList();
        var npcKeys = await db.Spawns.AsNoTracking()
            .Where(s => npcIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.ResourceKey, cancellation);
        var zoneNames = await db.Zones.AsNoTracking()
            .Where(z => z.FestivalId == festivalId).ToDictionaryAsync(z => z.Id, z => z.Name, cancellation);
        var questIds = quests.Select(q => q.Id).ToList();
        var walked = await db.QuestStepCounts.AsNoTracking()
            .Where(c => c.PlayerId == playerId && questIds.Contains(c.QuestId))
            .ToDictionaryAsync(c => c.QuestId, c => c.Meters, cancellation);
        var streaks = await db.QuestStreaks.AsNoTracking()
            .Where(s => s.PlayerId == playerId && questIds.Contains(s.QuestId))
            .ToDictionaryAsync(s => s.QuestId, cancellation);

        // The nicknames a duel streak names: the participants it counts against, and the last opponent.
        var namedIds = quests.Where(q => q.OnlyAgainstJson != null)
            .SelectMany(q => JsonSerializer.Deserialize<List<Guid>>(q.OnlyAgainstJson!) ?? [])
            .Concat(streaks.Values.Where(s => s.LastOpponentId != null).Select(s => s.LastOpponentId!.Value))
            .Distinct()
            .ToList();
        var nicknames = namedIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.Players.AsNoTracking().Where(p => namedIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Nickname, cancellation);

        var winners = await db.QuestCompletions.AsNoTracking()
            .Where(c => questIds.Contains(c.QuestId))
            .GroupBy(c => c.QuestId)
            .Select(group => new { QuestId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.QuestId, row => row.Count, cancellation);
        var mine = quests.Where(q => accepted.Contains(q.Id)).Select(q => (Guid?)q.Id).ToList();
        var targets = (await db.Spawns.AsNoTracking()
            .Where(s => mine.Contains(s.QuestId) && s.Status == SpawnStatus.Published)
            .OrderBy(s => s.CreatedUtc).ThenBy(s => s.Id)
            .Select(s => new { s.Id, s.QuestId })
            .ToListAsync(cancellation)).ToLookup(row => row.QuestId!.Value, row => row.Id);

        return quests.Select(quest => new QuestView(
            quest.Id,
            quest.Title,
            quest.NpcSpawnId,
            Catalog.FindResource(npcKeys.GetValueOrDefault(quest.NpcSpawnId) ?? string.Empty)?.Name ?? "Personaj",
            quest.NpcDialogue,
            quest.ObjectiveKind,
            Catalog.FindResource(quest.ResourceKey)?.Name ?? string.Empty,
            quest.TargetCount,
            completed.ContainsKey(quest.Id) ? quest.TargetCount : Math.Min(quest.ObjectiveKind switch
            {
                ObjectiveKind.Attend => (int)(presence?.Stay(quest.Id, playerId, now).TotalMinutes ?? 0),
                ObjectiveKind.Steps => StepTracker.StepsFor(walked.GetValueOrDefault(quest.Id)),
                ObjectiveKind.DuelStreak => streaks.GetValueOrDefault(quest.Id)?.Wins ?? 0,
                _ => collected.GetValueOrDefault(quest.Id),
            }, quest.TargetCount),
            quest.ZoneId,
            zoneNames.GetValueOrDefault(quest.ZoneId) ?? string.Empty,
            quest.StartsUtc,
            quest.EndsUtc,
            quest.RewardTokens,
            ToPrizeView(quest.RewardPrizeKey),
            prizeFrom.Contains(quest.Id),
            completed.ContainsKey(quest.Id) ? QuestPlayerState.Completed
                : accepted.Contains(quest.Id) ? QuestPlayerState.Accepted
                : QuestPlayerState.Offered,
            completed.TryGetValue(quest.Id, out var completedUtc) ? completedUtc : null,
            targets[quest.Id].ToList(),
            quest.MaxWinners,
            Math.Max(0, quest.MaxWinners - winners.GetValueOrDefault(quest.Id)),
            quest.DifferentOpponents,
            quest.OnlyAgainstJson is { } only
                ? (JsonSerializer.Deserialize<List<Guid>>(only) ?? []).Select(id => nicknames.GetValueOrDefault(id) ?? "?").ToList()
                : [],
            completed.ContainsKey(quest.Id) ? null : StreakNote(streaks.GetValueOrDefault(quest.Id), nicknames))).ToList();
    }

    /// <summary>One short line on why a duel streak last went back to zero or did not move, or null.</summary>
    private static string? StreakNote(QuestStreak? streak, IReadOnlyDictionary<Guid, string> nicknames)
    {
        if (streak is null || streak.LastBreak == StreakBreak.None)
        {
            return null;
        }

        var who = streak.LastOpponentId is { } id && nicknames.TryGetValue(id, out var name) ? name : "adversar";
        return streak.LastBreak switch
        {
            StreakBreak.Lost => $"Ai pierdut duelul cu {who}: seria a luat-o de la 0.",
            StreakBreak.Draw => $"Egal cu {who}: seria a luat-o de la 0.",
            StreakBreak.SameOpponent => $"Victoria cu {who} nu se mai numără: îți trebuie adversari diferiți.",
            StreakBreak.Forfeit => "Duelul câștigat prin abandon nu se numără la serie.",
            _ => null,
        };
    }

    public static QuestPrizeView? ToPrizeView(string? prizeKey) =>
        Catalog.FindPrize(prizeKey) is { } prize ? new QuestPrizeView(prize.Key, prize.Name, prize.Sponsor, prize.IsDemo, prize.AssetKey) : null;
}
