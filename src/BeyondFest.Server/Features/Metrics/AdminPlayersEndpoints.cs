using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Metrics;

/// <summary>
/// One participant as the organizer sees them: only what the game gave, counted when read.
/// <c>Wealth</c> is the number of tokens (the sum of the token ledger); <c>TokensOnHold</c> is the
/// part of it set aside in a duel or an exchange that is not settled. <c>Prizes</c> are the
/// real-world prizes they hold, <c>PrizesPickedUp</c> how many of those were handed over.
/// <c>Claims</c> counts everything taken from the map, <c>ChestsOpened</c> only the chests.
/// <c>DuelsWon</c> counts finished duels this participant won; a draw is nobody's win.
/// There is no position here, and none is kept.
/// </summary>
public sealed record AdminPlayerRow(
    int Rank,
    Guid PlayerId,
    string Nickname,
    AvatarLook? Avatar,
    int Wealth,
    int TokensOnHold,
    int Prizes,
    int PrizesPickedUp,
    int Claims,
    int ChestsOpened,
    int QuestsCompleted,
    int DuelsWon,
    DateTime JoinedUtc);

/// <summary>
/// The festival in numbers, all counted from saved rows when read. <c>TokensInPlay</c>: what all
/// participants hold now. <c>DemoLocationClaims</c>: claims unlocked with a position chosen on the
/// map, not read from the GPS. <c>PrizesGranted</c> / <c>PrizesInStock</c>: catalog prizes given by
/// chests and quests, and what is left of them. <c>HandedOverAtStand</c>: pieces given for tokens
/// at the organizer's stand. <c>DuelsPlayed</c>: duels played to the end, draws included.
/// </summary>
public sealed record FestivalTotals(
    int Participants,
    int TokensInPlay,
    int TokensOnHold,
    int Claims,
    int ChestsOpened,
    int DemoLocationClaims,
    int PrizesGranted,
    int PrizesInStock,
    int PrizesPickedUp,
    int HandedOverAtStand,
    int QuestsAccepted,
    int QuestsCompleted,
    int DuelsPlayed);

/// <summary>
/// The organizer's view of the participants: the totals and everybody, richest first, in the same
/// order as the participants' own leaderboard.
/// </summary>
public sealed record AdminPlayersResponse(FestivalTotals Totals, IReadOnlyList<AdminPlayerRow> Players, DateTime ServerUtc);

public static class AdminPlayersEndpoints
{
    public static void MapAdminPlayers(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapGet("/players", GetPlayers).WithName("GetAdminPlayers");
        admin.MapPost("/players/inventory", GetPlayerInventory).WithName("GetAdminPlayerInventory");
    }

    /// <summary>Read-only: nothing here grants, removes or edits anything.</summary>
    private static async Task<Results<Ok<AdminPlayersResponse>, UnauthorizedHttpResult>> GetPlayers(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        // The same ranking the participants see, so a position means the same thing on both screens.
        var ranking = await InventoryEndpoints.RankAsync(db, festivalId, cancellation);
        var joined = await db.Players.AsNoTracking()
            .Where(player => player.FestivalId == festivalId)
            .Select(player => new { player.Id, player.CreatedUtc })
            .ToDictionaryAsync(row => row.Id, row => row.CreatedUtc, cancellation);

        var holds = await db.TokenHolds.AsNoTracking()
            .Where(hold => hold.FestivalId == festivalId)
            .GroupBy(hold => hold.PlayerId)
            .Select(group => new { PlayerId = group.Key, Amount = group.Sum(hold => hold.Amount) })
            .ToDictionaryAsync(row => row.PlayerId, row => row.Amount, cancellation);

        // Only prizes still in the catalog, exactly what a participant's inventory shows.
        var knownPrizes = Catalog.Prizes.Select(prize => prize.Key).ToList();
        var prizes = (await db.PrizeGrants.AsNoTracking()
                .Where(grant => grant.FestivalId == festivalId && knownPrizes.Contains(grant.PrizeKey))
                .Select(grant => new { grant.PlayerId, PickedUp = grant.PickedUpUtc != null })
                .ToListAsync(cancellation))
            .GroupBy(grant => grant.PlayerId)
            .ToDictionary(group => group.Key, group => (Held: group.Count(), PickedUp: group.Count(grant => grant.PickedUp)));

        var chestKeys = Catalog.Resources
            .Where(resource => resource.Kind == ResourceKind.Chest)
            .Select(resource => resource.Key)
            .ToHashSet();
        var claims = await (
                from claim in db.Claims.AsNoTracking()
                join spawn in db.Spawns.AsNoTracking() on claim.SpawnId equals spawn.Id
                where claim.FestivalId == festivalId
                select new { claim.PlayerId, spawn.ResourceKey, claim.ViaDemoLocation })
            .ToListAsync(cancellation);
        var claimsByPlayer = claims
            .GroupBy(claim => claim.PlayerId)
            .ToDictionary(
                group => group.Key,
                group => (All: group.Count(), Chests: group.Count(claim => chestKeys.Contains(claim.ResourceKey))));

        var completions = await db.QuestCompletions.AsNoTracking()
            .Where(completion => completion.FestivalId == festivalId)
            .GroupBy(completion => completion.PlayerId)
            .Select(group => new { PlayerId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(row => row.PlayerId, row => row.Count, cancellation);
        var accepted = await db.QuestAcceptances.AsNoTracking()
            .CountAsync(
                acceptance => db.Quests.Any(quest => quest.Id == acceptance.QuestId && quest.FestivalId == festivalId),
                cancellation);

        // Only duels played to the end; the winner is null on a draw.
        var duelWinners = await db.Duels.AsNoTracking()
            .Where(duel => duel.FestivalId == festivalId && duel.Status == DuelStatus.Finished)
            .Select(duel => duel.WinnerId)
            .ToListAsync(cancellation);
        var duelsWon = duelWinners
            .Where(winner => winner is not null)
            .GroupBy(winner => winner!.Value)
            .ToDictionary(group => group.Key, group => group.Count());

        var stocks = await db.PrizeStocks.AsNoTracking()
            .Where(stock => stock.FestivalId == festivalId)
            .Select(stock => new { stock.Total, stock.Granted })
            .ToListAsync(cancellation);
        var handedOver = await db.ExchangeOffers.AsNoTracking()
            .Where(offer => offer.FestivalId == festivalId)
            .SumAsync(offer => offer.HandedOver, cancellation);

        var rows = ranking
            .Select(entry =>
            {
                var prize = prizes.GetValueOrDefault(entry.PlayerId);
                var claim = claimsByPlayer.GetValueOrDefault(entry.PlayerId);
                return new AdminPlayerRow(
                    entry.Rank,
                    entry.PlayerId,
                    entry.Nickname,
                    entry.Avatar,
                    entry.Wealth,
                    holds.GetValueOrDefault(entry.PlayerId),
                    prize.Held,
                    prize.PickedUp,
                    claim.All,
                    claim.Chests,
                    completions.GetValueOrDefault(entry.PlayerId),
                    duelsWon.GetValueOrDefault(entry.PlayerId),
                    joined.GetValueOrDefault(entry.PlayerId));
            })
            .ToList();

        var totals = new FestivalTotals(
            Participants: rows.Count,
            TokensInPlay: rows.Sum(row => row.Wealth),
            TokensOnHold: rows.Sum(row => row.TokensOnHold),
            Claims: claims.Count,
            ChestsOpened: claims.Count(claim => chestKeys.Contains(claim.ResourceKey)),
            DemoLocationClaims: claims.Count(claim => claim.ViaDemoLocation),
            PrizesGranted: stocks.Sum(stock => stock.Granted),
            PrizesInStock: stocks.Sum(stock => Math.Max(0, stock.Total - stock.Granted)),
            PrizesPickedUp: rows.Sum(row => row.PrizesPickedUp),
            HandedOverAtStand: handedOver,
            QuestsAccepted: accepted,
            QuestsCompleted: rows.Sum(row => row.QuestsCompleted),
            DuelsPlayed: duelWinners.Count);

        return TypedResults.Ok(new AdminPlayersResponse(totals, rows, time.GetUtcNow().UtcDateTime));
    }

    /// <summary>
    /// What one participant owns, exactly as other participants can see it: tokens and prizes.
    /// Pick-up codes are never part of it.
    /// </summary>
    private static async Task<Results<Ok<PlayerInventoryResponse>, NotFound<ApiError>, UnauthorizedHttpResult>> GetPlayerInventory(
        PlayerInventoryRequest request, ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        return await InventoryEndpoints.ReadPlayerInventoryAsync(db, festivalId, request.PlayerId, cancellation) is { } inventory
            ? TypedResults.Ok(inventory)
            : TypedResults.NotFound(ApiError.Of(ApiErrorCode.PlayerNotFound, "Jucătorul nu e în acest festival."));
    }
}
