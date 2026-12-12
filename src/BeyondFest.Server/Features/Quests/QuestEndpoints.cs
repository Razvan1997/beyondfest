using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BeyondFest.Server.Features.Quests;

public sealed record QuestsResponse(IReadOnlyList<QuestView> Quests, DateTime ServerUtc);

/// <summary>Which quest the participant takes, and where the phone says it is (it must be near the NPC).</summary>
public sealed record AcceptQuestRequest(Guid QuestId, PositionSample Position);

public static class QuestEndpoints
{
    public static void MapQuests(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/quests", GetQuests).WithName("GetQuests").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/quests/accept", AcceptQuest).WithName("AcceptQuest").RequireAuthorization(AuthNames.PlayerPolicy);
    }

    private static async Task<Results<Ok<QuestsResponse>, UnauthorizedHttpResult>> GetQuests(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, PresenceTracker presence, CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        return TypedResults.Ok(new QuestsResponse(
            await QuestProgress.ViewsAsync(db, festivalId, playerId, now, cancellation, presence: presence), now));
    }

    /// <summary>
    /// Takes a quest from its NPC. There is no route to finish one: a quest ends by itself, on the
    /// server, when the participant collects its last object.
    /// </summary>
    private static async Task<Results<Ok<QuestView>, NotFound<ApiError>, Conflict<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> AcceptQuest(
        AcceptQuestRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IOptions<GameSettings> settings,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var quest = await db.Quests.AsNoTracking().SingleOrDefaultAsync(
            q => q.Id == request.QuestId && q.FestivalId == festivalId, cancellation);
        if (quest is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.QuestNotFound, "Misiunea nu există."));
        }

        // A repeated request gets the same answer, wherever the participant is now.
        if (!await db.QuestAcceptances.AnyAsync(a => a.QuestId == quest.Id && a.PlayerId == playerId, cancellation))
        {
            var npc = await db.Spawns.AsNoTracking().SingleOrDefaultAsync(s => s.Id == quest.NpcSpawnId, cancellation);
            if (!quest.IsOpenAt(now) || npc is null || npc.Status != SpawnStatus.Published)
            {
                return TypedResults.Conflict(ApiError.Of(ApiErrorCode.QuestClosed, "Misiunea s-a încheiat."));
            }

            if (await db.QuestCompletions.CountAsync(c => c.QuestId == quest.Id, cancellation) >= quest.MaxWinners)
            {
                return TypedResults.Conflict(ApiError.Of(ApiErrorCode.QuestClosed, "S-au dus toate locurile: misiunea și-a găsit câștigătorii."));
            }

            var festival = await db.Festivals.AsNoTracking().SingleAsync(f => f.Id == festivalId, cancellation);
            if (Proximity.Check(request.Position, npc, festival, settings.Value) is { } refusal)
            {
                return TypedResults.UnprocessableEntity(refusal);
            }

            db.QuestAcceptances.Add(new QuestAcceptance
            {
                Id = Guid.NewGuid(),
                QuestId = quest.Id,
                PlayerId = playerId,
                AcceptedUtc = now,
            });
            try
            {
                await db.SaveChangesAsync(cancellation);
                await notifier.QuestsChangedAsync(festivalId);
            }
            catch (DbUpdateException exception) when (exception.IsUniqueViolation())
            {
                // A simultaneous request accepted it first: the answer is the same.
                db.ChangeTracker.Clear();
            }
        }

        return TypedResults.Ok((await QuestProgress.ViewAsync(db, festivalId, playerId, quest.Id, now, cancellation))!);
    }
}
