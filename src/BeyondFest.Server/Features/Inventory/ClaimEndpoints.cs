using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>Which placed resource the player takes, and where the phone says it is. Nothing else is accepted.</summary>
public sealed record ClaimRequest(Guid SpawnId, PositionSample Position);

/// <summary>
/// What the claim gave. <c>AlreadyClaimed</c> is true when this player had taken the resource before:
/// the same result is returned again and nothing new is granted.
/// <c>Quest</c>: when the resource belongs to a quest, where the player stands with it after this
/// claim; a quest's own reward is not part of <c>Items</c>, it is told by that state.
/// </summary>
public sealed record ClaimResponse(
    Guid ClaimId,
    Guid SpawnId,
    bool AlreadyClaimed,
    IReadOnlyList<OwnedItemView> Items,
    IReadOnlyList<OwnedPrizeView> Prizes,
    int Wealth,
    DateTime ClaimedUtc,
    QuestView? Quest);

public static class ClaimEndpoints
{
    public static void MapClaims(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/claims", ClaimSpawn).WithName("ClaimSpawn").RequireAuthorization(AuthNames.PlayerPolicy);
    }

    /// <summary>
    /// Opens a chest or picks up tokens, once per player. The grant is decided here alone: the
    /// tokens are what the organizer put in it, the prize comes from the remaining stock.
    /// </summary>
    private static async Task<Results<Ok<ClaimResponse>, BadRequest<ApiError>, NotFound<ApiError>, Conflict<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> ClaimSpawn(
        ClaimRequest request,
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

        // A draft is not there for participants: it is answered exactly like a resource that does not exist.
        var spawn = await db.Spawns.AsNoTracking().SingleOrDefaultAsync(
            s => s.Id == request.SpawnId && s.FestivalId == festivalId && s.Status != SpawnStatus.Draft, cancellation);
        var resource = spawn is null ? null : Catalog.FindResource(spawn.ResourceKey);
        if (spawn is null || resource is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.SpawnNotFound, "Resursa nu mai e pe hartă."));
        }

        // A quest's object is not there for a player who did not accept that quest.
        var now = time.GetUtcNow().UtcDateTime;
        var (gate, quest) = await QuestProgress.GateAsync(db, spawn, playerId, now, cancellation);
        if (gate == QuestGate.Hidden)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.SpawnNotFound, "Resursa nu mai e pe hartă."));
        }

        // A repeated request gets the first answer again, wherever the player is now.
        if (await FindClaimAsync(db, spawn.Id, playerId, cancellation) is { } earlier)
        {
            return TypedResults.Ok(await DescribeAsync(db, earlier, spawn.QuestId, alreadyClaimed: true, now, cancellation));
        }

        if (spawn.Status != SpawnStatus.Published)
        {
            return TypedResults.Conflict(Unavailable(resource));
        }

        if (gate == QuestGate.Closed)
        {
            return TypedResults.Conflict(ApiError.Of(ApiErrorCode.QuestClosed, "Misiunea s-a încheiat."));
        }

        if (resource.Kind == ResourceKind.Npc)
        {
            return TypedResults.BadRequest(ApiError.Of(ApiErrorCode.NotClaimable, "Cu un personaj vorbești, nu îl poți lua."));
        }

        var festival = await db.Festivals.AsNoTracking().SingleAsync(f => f.Id == festivalId, cancellation);

        // A chest with an hour gives nothing before it, by the server's clock, wherever the player stands.
        if (spawn.IsNotYetAvailable(now))
        {
            return TypedResults.Conflict(ApiError.Of(
                ApiErrorCode.SpawnNotYetAvailable,
                $"{resource.Name} apare {FestivalTime.At(festival.TimeZoneId, spawn.AvailableFromUtc!.Value, now)}."));
        }

        if (Proximity.Check(request.Position, spawn, festival, settings.Value) is { } refusal)
        {
            return TypedResults.UnprocessableEntity(refusal);
        }

        var claim = new SpawnClaim
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            SpawnId = spawn.Id,
            PlayerId = playerId,
            ClaimedUtc = now,
            ViaDemoLocation = request.Position.IsDemo,
        };

        // One transaction: the claim, the tokens and the prize are saved together or not at all.
        // On SQLite it takes the write lock at once, so simultaneous claims go through here one by one.
        var tookTheLastOpening = false;
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        try
        {
            // Checked again now that nothing else can write: a simultaneous request may have won.
            if (await FindClaimAsync(db, spawn.Id, playerId, cancellation) is { } raced)
            {
                await transaction.RollbackAsync(cancellation);
                return TypedResults.Ok(await DescribeAsync(db, raced, spawn.QuestId, alreadyClaimed: true, now, cancellation));
            }

            // The organizer may have taken it off the map in the meantime.
            if (!await db.Spawns.AnyAsync(s => s.Id == spawn.Id && s.Status == SpawnStatus.Published, cancellation))
            {
                await transaction.RollbackAsync(cancellation);
                return TypedResults.Conflict(Unavailable(resource));
            }

            // The organizer's limit, counted while nothing else can write: of the participants who
            // arrive at the same moment, only as many as are left get in.
            if (spawn.MaxClaims is { } limit)
            {
                var opened = await db.Claims.CountAsync(c => c.SpawnId == spawn.Id, cancellation);
                if (opened >= limit)
                {
                    await transaction.RollbackAsync(cancellation);
                    // The message carries no number: how many others opened it is not a participant's to know.
                    return TypedResults.Conflict(ApiError.Of(
                        ApiErrorCode.SpawnExhausted, $"{resource.Name} s-a epuizat: alții au ajuns înaintea ta."));
                }

                tookTheLastOpening = opened + 1 >= limit;
            }

            db.Claims.Add(claim);
            if (spawn.Tokens > 0)
            {
                Rewards.AddTokens(db, festivalId, playerId, spawn.Tokens, claim.Id, now);
            }

            await db.SaveChangesAsync(cancellation);

            // When the stock is used up, the chest gives only its tokens.
            if (Catalog.FindPrize(spawn.PrizeKey) is { } prize)
            {
                await Rewards.TryGrantPrizeAsync(db, festivalId, playerId, prize, claim.Id, now, cancellation);
            }

            // The last object of a quest finishes it here, in the same transaction: there is no
            // "I finished" request, and the reward cannot exist without the claims that earned it.
            if (quest is not null)
            {
                await QuestProgress.CompleteIfDoneAsync(db, quest, playerId, now, cancellation);
            }

            await transaction.CommitAsync(cancellation);
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            // The safety net under the check above: the UNIQUE index refused a second claim.
            await transaction.RollbackAsync(cancellation);
            db.ChangeTracker.Clear();
            if (await FindClaimAsync(db, spawn.Id, playerId, cancellation) is not { } winner)
            {
                throw;
            }

            return TypedResults.Ok(await DescribeAsync(db, winner, spawn.QuestId, alreadyClaimed: true, now, cancellation));
        }

        // Told only after the grant is saved.
        await notifier.LeaderboardChangedAsync(festivalId);
        if (quest is not null)
        {
            await notifier.QuestsChangedAsync(festivalId);
        }

        // The chest is used up for everybody else from now on: their maps must say so.
        if (tookTheLastOpening)
        {
            await notifier.WorldChangedAsync(festivalId);
        }

        return TypedResults.Ok(await DescribeAsync(db, claim, spawn.QuestId, alreadyClaimed: false, now, cancellation));
    }

    private static ApiError Unavailable(ResourceDefinition resource) =>
        ApiError.Of(ApiErrorCode.SpawnUnavailable, $"{resource.Name} nu mai e disponibil.");

    private static Task<SpawnClaim?> FindClaimAsync(AppDbContext db, Guid spawnId, Guid playerId, CancellationToken cancellation) =>
        db.Claims.AsNoTracking().SingleOrDefaultAsync(c => c.SpawnId == spawnId && c.PlayerId == playerId, cancellation);

    private static async Task<ClaimResponse> DescribeAsync(
        AppDbContext db, SpawnClaim claim, Guid? questId, bool alreadyClaimed, DateTime now, CancellationToken cancellation)
    {
        var items = await db.InventoryItems.AsNoTracking()
            .Where(item => item.ClaimId == claim.Id)
            .OrderBy(item => item.AcquiredUtc)
            .ToListAsync(cancellation);
        var prizes = await db.PrizeGrants.AsNoTracking()
            .Where(grant => grant.ClaimId == claim.Id)
            .ToListAsync(cancellation);
        var zones = await InventoryEndpoints.ZoneNamesAsync(db, claim.FestivalId, cancellation);

        return new ClaimResponse(
            claim.Id,
            claim.SpawnId,
            alreadyClaimed,
            items.Select(InventoryEndpoints.ToView).ToList(),
            prizes.Select(grant => InventoryEndpoints.ToView(grant, zones)).OfType<OwnedPrizeView>().ToList(),
            await InventoryEndpoints.WealthAsync(db, claim.PlayerId, cancellation),
            claim.ClaimedUtc,
            questId is null ? null : await QuestProgress.ViewAsync(db, claim.FestivalId, claim.PlayerId, questId.Value, now, cancellation));
    }
}
