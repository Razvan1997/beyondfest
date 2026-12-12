using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Quests;

/// <summary>
/// The limits the validator enforces on a quest draft, and how long the texts of a mission written
/// by the organizer may be.
/// </summary>
public sealed record QuestRules(
    int MinRewardTokens,
    int MaxRewardTokens,
    int MaxTargets,
    int MaxWindowHours,
    int MaxTitleLength,
    int MaxDialogueLength,
    int MaxDwellMinutes,
    int MaxWinners,
    int MaxQuestCost,
    int MinSteps,
    int MaxSteps,
    int MinStreak,
    int MaxStreak,
    int DefaultWinners);

/// <summary>
/// A quest proposal as the organizer sees it: the content, the names behind its keys and the
/// validator's verdict as it stands now (<c>Problems</c> empty: it can be approved).
/// <c>Source</c> says who wrote it: a prepared scenario (then <c>ScenarioId</c> names it) or the organizer.
/// </summary>
public sealed record QuestDraftView(
    Guid Id,
    string ScenarioId,
    string Intent,
    DraftStatus Status,
    QuestDraftContent Content,
    string? NpcName,
    string? ResourceName,
    string? ZoneName,
    string? RewardPrizeName,
    IReadOnlyList<DraftProblem> Problems,
    DateTime CreatedUtc,
    DateTime? DecidedUtc,
    DraftSource Source);

/// <summary>A published quest with its live numbers, counted from the saved rows when read.</summary>
public sealed record AdminQuestView(
    Guid Id,
    string ScenarioId,
    string Title,
    string NpcName,
    string ZoneName,
    string ResourceName,
    int TargetCount,
    int RewardTokens,
    string? RewardPrizeName,
    QuestStatus Status,
    bool IsOpen,
    DateTime StartsUtc,
    DateTime EndsUtc,
    DateTime PublishedUtc,
    int Accepted,
    int Completed,
    DraftSource Source,
    ObjectiveKind ObjectiveKind,
    int MaxWinners);

/// <summary>
/// Everything the Game Master panel shows. <c>Mode</c> says how drafts are produced
/// (<c>Demo</c>: prepared scenarios, no AI model); <c>Scenarios</c> are the requests it can answer.
/// </summary>
public sealed record AdminQuestsResponse(
    GeneratorMode Mode,
    IReadOnlyList<QuestScenario> Scenarios,
    IReadOnlyList<QuestDraftView> Drafts,
    IReadOnlyList<AdminQuestView> Quests,
    QuestRules Rules,
    DateTime ServerUtc);

/// <summary>
/// The organizer's request to the Game Master: a prepared scenario by its id, or its exact text.
/// Anything else is answered honestly with <c>ScenarioNotPrepared</c>.
/// </summary>
public sealed record GenerateDraftRequest(string? ScenarioId = null, string? Intent = null);

public sealed record DraftDecisionRequest(Guid DraftId);

public static class AdminQuestEndpoints
{
    private const int DraftsShown = 8;

    public static void MapAdminQuests(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapGet("/quests", GetQuests).WithName("GetAdminQuests");
        admin.MapPost("/quest-drafts", GenerateDraft).WithName("GenerateQuestDraft");
        admin.MapPost("/quest-drafts/manual", OrganizerDrafts.Write).WithName("WriteQuestDraft");
        admin.MapPost("/quest-drafts/approve", ApproveDraft).WithName("ApproveQuestDraft");
        admin.MapPost("/quest-drafts/reject", RejectDraft).WithName("RejectQuestDraft");
    }

    private static async Task<Results<Ok<AdminQuestsResponse>, UnauthorizedHttpResult>> GetQuests(
        ClaimsPrincipal user, AppDbContext db, IQuestGenerator generator, TimeProvider time, CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        return festival is null
            ? TypedResults.Unauthorized()
            : TypedResults.Ok(await SnapshotAsync(festival, db, generator, time.GetUtcNow().UtcDateTime, cancellation));
    }

    /// <summary>
    /// Asks the generator for a draft and saves it as a proposal. Nothing is published and nobody
    /// receives anything here; the draft comes back with the validator's verdict.
    /// </summary>
    private static async Task<Results<Ok<QuestDraftView>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> GenerateDraft(
        GenerateDraftRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        IQuestGenerator generator,
        TimeProvider time,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        // No improvising: a request that is not a prepared scenario gets the honest answer, at once.
        var scenario = generator.Match(request.ScenarioId, request.Intent);
        if (scenario is null)
        {
            return TypedResults.UnprocessableEntity(new ApiError(
                ApiErrorCode.ScenarioNotPrepared,
                "Mod demo: Game Master-ul răspunde doar la scenariile pregătite. Alege unul din listă.",
                generator.Scenarios.Select(prepared => prepared.Prompt).ToList()));
        }

        var now = time.GetUtcNow().UtcDateTime;
        var content = generator.Generate(scenario, new GeneratorContext(new LatLng(festival.CenterLat, festival.CenterLng), now));

        // A proposal of the same scenario that is still waiting is replaced, not piled up.
        await db.QuestDrafts
            .Where(d => d.FestivalId == festival.Id && d.ScenarioId == scenario.Id && d.Status == DraftStatus.Pending)
            .ExecuteDeleteAsync(cancellation);

        var draft = new QuestDraft
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            ScenarioId = scenario.Id,
            Intent = scenario.Prompt,
            ContentJson = QuestDrafts.Write(content),
            Status = DraftStatus.Pending,
            CreatedUtc = now,
        };
        db.QuestDrafts.Add(draft);
        await db.SaveChangesAsync(cancellation);

        return TypedResults.Ok(ToView(draft, festival, await DraftWorldAsync(db, festival, now, cancellation)));
    }

    /// <summary>
    /// Publishes a quest from a draft. The draft is validated again at this moment, against the
    /// festival as it is now; only then are the quest and its objects created, in one transaction.
    /// </summary>
    private static async Task<Results<Ok<AdminQuestsResponse>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> ApproveDraft(
        DraftDecisionRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        IQuestGenerator generator,
        TimeProvider time,
        WorldNotifier notifier,
        DuelStreaks streaks,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        // A streak won in the last seconds is paid before this approval can close its quest. Before
        // the write lock: the count takes it on its own.
        await streaks.CatchUpAsync(cancellation);

        var now = time.GetUtcNow().UtcDateTime;

        // The write lock is taken first, so two approvals of the same draft go through one by one.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        // The zones are read again under the lock: one switched off a moment ago must not get a quest.
        festival = await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleAsync(f => f.Id == festival.Id, cancellation);
        var draft = await db.QuestDrafts.SingleOrDefaultAsync(d => d.Id == request.DraftId && d.FestivalId == festival.Id, cancellation);
        if (draft is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.DraftNotFound, "Draftul nu mai există."));
        }

        if (draft.Status == DraftStatus.Rejected)
        {
            return TypedResults.Conflict(ApiError.Of(ApiErrorCode.DraftAlreadyDecided, "Draftul a fost deja respins."));
        }

        // Approving twice publishes once: the second request gets the current state.
        if (draft.Status == DraftStatus.Pending)
        {
            var content = QuestDrafts.Read(draft.ContentJson);
            var problems = QuestDraftValidator.Validate(content, await DraftWorldAsync(db, festival, now, cancellation));
            if (problems.Count > 0)
            {
                return TypedResults.Conflict(ApiError.Of(
                    ApiErrorCode.DraftInvalid, $"Draftul nu trece validarea și nu se publică. {problems[0].Message}"));
            }

            // The validator has just confirmed that each of these exists.
            var npc = await db.Spawns.AsNoTracking()
                .Where(s => s.FestivalId == festival.Id && s.Status == SpawnStatus.Published && s.ResourceKey == content.NpcKey)
                .OrderBy(s => s.PublishedUtc).ThenBy(s => s.CreatedUtc)
                .FirstAsync(cancellation);
            var zone = festival.Zones.Single(z => z.Key == content.Objective.ZoneKey);

            // A presence quest has no collectible and places nothing.
            var resource = content.Objective.Kind == ObjectiveKind.Collect ? Catalog.FindResource(content.Objective.ResourceKey)! : null;

            // An NPC offers one quest at a time: its earlier one closes and what it placed leaves the map.
            var earlier = await db.Quests
                .Where(q => q.NpcSpawnId == npc.Id && q.Status == QuestStatus.Published)
                .ToListAsync(cancellation);
            foreach (var old in earlier)
            {
                old.Status = QuestStatus.Ended;
            }

            if (earlier.Count > 0)
            {
                var earlierIds = earlier.Select(old => (Guid?)old.Id).ToList();
                await db.Spawns
                    .Where(s => earlierIds.Contains(s.QuestId))
                    .ExecuteUpdateAsync(update => update.SetProperty(s => s.Status, SpawnStatus.Disabled), cancellation);
            }

            var quest = new Quest
            {
                Id = Guid.NewGuid(),
                FestivalId = festival.Id,
                DraftId = draft.Id,
                ScenarioId = draft.ScenarioId,
                Title = content.Title,
                NpcSpawnId = npc.Id,
                NpcDialogue = content.NpcDialogue,
                Reasoning = content.Reasoning,
                ObjectiveKind = content.Objective.Kind,
                ResourceKey = resource?.Key ?? string.Empty,
                TargetCount = content.Objective.Count,
                ZoneId = zone.Id,
                StartsUtc = content.Window.StartsUtc,
                EndsUtc = content.Window.EndsUtc,
                RewardTokens = content.Reward.Tokens,
                RewardPrizeKey = content.Reward.PrizeKey,
                MaxWinners = content.Reward.MaxWinners,
                DifferentOpponents = content.Objective.DifferentOpponents,
                OnlyAgainstJson = content.Objective.OnlyAgainst is { Count: > 0 } only
                    ? System.Text.Json.JsonSerializer.Serialize(only.Distinct())
                    : null,
                Status = QuestStatus.Published,
                PublishedUtc = now,
            };
            db.Quests.Add(quest);

            // The quest's objects go on the map already published, tied to it; they hold what the catalog says.
            foreach (var position in content.Objective.Positions)
            {
                if (resource is null)
                {
                    break;
                }

                db.Spawns.Add(new Spawn
                {
                    Id = Guid.NewGuid(),
                    FestivalId = festival.Id,
                    ResourceKey = resource.Key,
                    Lat = position.Lat,
                    Lng = position.Lng,
                    RadiusMeters = resource.DefaultRadiusMeters,
                    Tokens = resource.DefaultTokens,
                    Status = SpawnStatus.Published,
                    ZoneId = zone.Id,
                    QuestId = quest.Id,
                    CreatedUtc = now,
                    PublishedUtc = now,
                });
            }

            draft.Status = DraftStatus.Approved;
            draft.DecidedUtc = now;
            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);

            // Told only after everything is saved.
            await notifier.WorldChangedAsync(festival.Id);
            await notifier.QuestsChangedAsync(festival.Id);
        }

        return TypedResults.Ok(await SnapshotAsync(festival, db, generator, now, cancellation));
    }

    private static async Task<Results<Ok<AdminQuestsResponse>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> RejectDraft(
        DraftDecisionRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        IQuestGenerator generator,
        TimeProvider time,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var draft = await db.QuestDrafts.SingleOrDefaultAsync(d => d.Id == request.DraftId && d.FestivalId == festival.Id, cancellation);
        if (draft is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.DraftNotFound, "Draftul nu mai există."));
        }

        if (draft.Status == DraftStatus.Approved)
        {
            return TypedResults.Conflict(ApiError.Of(ApiErrorCode.DraftAlreadyDecided, "Draftul a fost deja aprobat și publicat."));
        }

        if (draft.Status == DraftStatus.Pending)
        {
            draft.Status = DraftStatus.Rejected;
            draft.DecidedUtc = now;
            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
        }

        return TypedResults.Ok(await SnapshotAsync(festival, db, generator, now, cancellation));
    }

    /// <summary>The festival as it is now, for the validator: zones, NPCs on the map, prizes left.</summary>
    public static async Task<DraftWorld> DraftWorldAsync(AppDbContext db, Festival festival, DateTime now, CancellationToken cancellation)
    {
        var published = await db.Spawns.AsNoTracking()
            .Where(s => s.FestivalId == festival.Id && s.Status == SpawnStatus.Published)
            .Select(s => s.ResourceKey)
            .Distinct()
            .ToListAsync(cancellation);
        var prizesLeft = await db.PrizeStocks.AsNoTracking()
            .Where(stock => stock.FestivalId == festival.Id)
            .ToDictionaryAsync(stock => stock.PrizeKey, stock => stock.Total - stock.Granted, cancellation);

        var players = (await db.Players.AsNoTracking()
            .Where(p => p.FestivalId == festival.Id).Select(p => p.Id).ToListAsync(cancellation)).ToHashSet();

        return new DraftWorld(
            festival.Zones.ToList(),
            published.Where(key => Catalog.FindResource(key)?.Kind == ResourceKind.Npc).ToHashSet(),
            prizesLeft,
            festival.EndsUtc,
            now,
            players);
    }

    private static async Task<AdminQuestsResponse> SnapshotAsync(
        Festival festival, AppDbContext db, IQuestGenerator generator, DateTime now, CancellationToken cancellation)
    {
        var world = await DraftWorldAsync(db, festival, now, cancellation);

        var drafts = (await db.QuestDrafts.AsNoTracking().Where(d => d.FestivalId == festival.Id).ToListAsync(cancellation))
            .OrderBy(d => d.Status == DraftStatus.Pending ? 0 : 1)
            .ThenByDescending(d => d.DecidedUtc ?? d.CreatedUtc)
            .Take(DraftsShown)
            .Select(d => ToView(d, festival, world))
            .ToList();

        var quests = (await db.Quests.AsNoTracking().Where(q => q.FestivalId == festival.Id).ToListAsync(cancellation))
            .OrderByDescending(q => q.PublishedUtc)
            .ToList();
        var questIds = quests.Select(q => q.Id).ToList();
        var accepted = await db.QuestAcceptances.AsNoTracking()
            .Where(a => questIds.Contains(a.QuestId))
            .GroupBy(a => a.QuestId)
            .Select(group => new { QuestId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.QuestId, row => row.Count, cancellation);
        var completed = await db.QuestCompletions.AsNoTracking()
            .Where(c => questIds.Contains(c.QuestId))
            .GroupBy(c => c.QuestId)
            .Select(group => new { QuestId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.QuestId, row => row.Count, cancellation);
        var npcIds = quests.Select(q => q.NpcSpawnId).Distinct().ToList();
        var npcKeys = await db.Spawns.AsNoTracking()
            .Where(s => npcIds.Contains(s.Id))
            .ToDictionaryAsync(s => s.Id, s => s.ResourceKey, cancellation);
        var zoneNames = festival.Zones.ToDictionary(zone => zone.Id, zone => zone.Name);

        return new AdminQuestsResponse(
            generator.Mode,
            generator.Scenarios,
            drafts,
            quests.Select(quest => new AdminQuestView(
                quest.Id,
                quest.ScenarioId,
                quest.Title,
                Catalog.FindResource(npcKeys.GetValueOrDefault(quest.NpcSpawnId) ?? string.Empty)?.Name ?? "Personaj",
                zoneNames.GetValueOrDefault(quest.ZoneId) ?? string.Empty,
                Catalog.FindResource(quest.ResourceKey)?.Name ?? quest.ResourceKey,
                quest.TargetCount,
                quest.RewardTokens,
                Catalog.FindPrize(quest.RewardPrizeKey)?.Name,
                quest.Status,
                quest.IsOpenAt(now),
                quest.StartsUtc,
                quest.EndsUtc,
                quest.PublishedUtc,
                accepted.GetValueOrDefault(quest.Id),
                completed.GetValueOrDefault(quest.Id),
                OrganizerDrafts.SourceOf(quest.ScenarioId),
                quest.ObjectiveKind,
                quest.MaxWinners)).ToList(),
            new QuestRules(
                QuestDraftValidator.MinRewardTokens,
                QuestDraftValidator.MaxRewardTokens,
                QuestDraftValidator.MaxTargets,
                (int)QuestDraftValidator.MaxWindow.TotalHours,
                OrganizerDrafts.MaxTitleLength,
                OrganizerDrafts.MaxDialogueLength,
                QuestDraftValidator.MaxDwellMinutes,
                QuestDraftValidator.MaxWinners,
                QuestDraftValidator.MaxQuestCost,
                QuestDraftValidator.MinSteps,
                QuestDraftValidator.MaxSteps,
                QuestDraftValidator.MinStreak,
                QuestDraftValidator.MaxStreak,
                DraftReward.DefaultWinners),
            now);
    }

    internal static QuestDraftView ToView(QuestDraft draft, Festival festival, DraftWorld world)
    {
        var content = QuestDrafts.Read(draft.ContentJson);

        // An approved draft is history: it is not judged again against a festival that has moved on.
        IReadOnlyList<DraftProblem> problems = draft.Status == DraftStatus.Approved ? [] : QuestDraftValidator.Validate(content, world);

        return new QuestDraftView(
            draft.Id,
            draft.ScenarioId,
            draft.Intent,
            draft.Status,
            content,
            Catalog.FindResource(content.NpcKey)?.Name,
            Catalog.FindResource(content.Objective.ResourceKey)?.Name,
            festival.Zones.FirstOrDefault(zone => zone.Key == content.Objective.ZoneKey)?.Name,
            Catalog.FindPrize(content.Reward.PrizeKey)?.Name,
            problems,
            draft.CreatedUtc,
            draft.DecidedUtc,
            OrganizerDrafts.SourceOf(draft.ScenarioId));
    }
}
