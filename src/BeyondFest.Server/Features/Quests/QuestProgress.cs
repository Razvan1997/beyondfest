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
/// participant really collected; <c>RewardPrizeGranted</c> tells whether the prize was still in stock.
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
    IReadOnlyList<Guid> TargetSpawnIds);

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

        // Checked here, not left to the UNIQUE index: the claim around us must not fail because of it.
        if (collected < quest.TargetCount
            || await db.QuestCompletions.AnyAsync(c => c.QuestId == quest.Id && c.PlayerId == playerId, cancellation))
        {
            return;
        }

        db.QuestCompletions.Add(new QuestCompletion
        {
            Id = Guid.NewGuid(),
            FestivalId = quest.FestivalId,
            QuestId = quest.Id,
            PlayerId = playerId,
            RewardTokens = quest.RewardTokens,
            CompletedUtc = now,
        });
        Rewards.AddTokens(db, quest.FestivalId, playerId, quest.RewardTokens, claimId: null, now, questId: quest.Id);
        await db.SaveChangesAsync(cancellation);

        // When the stock is used up, the quest gives only its tokens.
        if (Catalog.FindPrize(quest.RewardPrizeKey) is { } prize)
        {
            await Rewards.TryGrantPrizeAsync(db, quest.FestivalId, playerId, prize, claimId: null, now, cancellation, questId: quest.Id);
        }
    }

    public static async Task<QuestView?> ViewAsync(
        AppDbContext db, Guid festivalId, Guid playerId, Guid questId, DateTime now, CancellationToken cancellation) =>
        (await ViewsAsync(db, festivalId, playerId, now, cancellation, questId)).SingleOrDefault(view => view.Id == questId);

    /// <summary>
    /// The quests a participant can see: the ones open now and the ones they finished. With
    /// <paramref name="alsoQuestId"/>, that quest is included whatever its state.
    /// </summary>
    public static async Task<List<QuestView>> ViewsAsync(
        AppDbContext db, Guid festivalId, Guid playerId, DateTime now, CancellationToken cancellation, Guid? alsoQuestId = null)
    {
        var accepted = (await db.QuestAcceptances.AsNoTracking()
            .Where(a => a.PlayerId == playerId).Select(a => a.QuestId).ToListAsync(cancellation)).ToHashSet();
        var completed = await db.QuestCompletions.AsNoTracking()
            .Where(c => c.PlayerId == playerId).ToDictionaryAsync(c => c.QuestId, c => c.CompletedUtc, cancellation);
        var prizeFrom = (await db.PrizeGrants.AsNoTracking()
            .Where(g => g.PlayerId == playerId && g.QuestId != null).Select(g => g.QuestId).ToListAsync(cancellation)).ToHashSet();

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
            Catalog.FindResource(quest.ResourceKey)?.Name ?? quest.ResourceKey,
            quest.TargetCount,
            Math.Min(collected.GetValueOrDefault(quest.Id), quest.TargetCount),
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
            targets[quest.Id].ToList())).ToList();
    }

    public static QuestPrizeView? ToPrizeView(string? prizeKey) =>
        Catalog.FindPrize(prizeKey) is { } prize ? new QuestPrizeView(prize.Key, prize.Name, prize.Sponsor, prize.IsDemo, prize.AssetKey) : null;
}
