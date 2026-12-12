using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>Where an entry of the token ledger came from.</summary>
public enum TokenSource
{
    Chest,
    Quest,
    Duel,

    /// <summary>Tokens exchanged for prizes at the organizer's stand.</summary>
    Exchange,

    /// <summary>Prepared with a demo account (not collected): its kit, given once when the account was made.</summary>
    Prepared,
}

/// <summary>
/// One entry of the player's token ledger. <c>Value</c> is the number of tokens: positive when
/// received (a chest, a quest, a duel won), negative when given away (a duel lost, an exchange for prizes).
/// </summary>
public sealed record OwnedItemView(
    Guid Id, string ItemKey, string Name, int Value, string AssetKey, DateTime AcquiredUtc, TokenSource Source);

/// <summary>
/// One real-world prize a player holds (a voucher, an object). It is not counted in tokens; it is
/// picked up once, at the named zone. <c>IsDemo</c>: a fictional prize, labelled as such in the
/// interface. <c>OnHold</c>: staked in a duel that is not settled or waiting in an exchange at the
/// stand, so it cannot be used for anything else right now.
/// </summary>
public sealed record OwnedPrizeView(
    Guid Id,
    string PrizeKey,
    string Name,
    string Sponsor,
    string PickupZoneName,
    bool IsDemo,
    DateTime GrantedUtc,
    bool PickedUp,
    string AssetKey,
    bool OnHold);

/// <summary>
/// Everything a player owns. <c>Wealth</c> is the number of tokens: the sum of the item values,
/// computed when read.
/// </summary>
public sealed record InventoryResponse(IReadOnlyList<OwnedItemView> Items, IReadOnlyList<OwnedPrizeView> Prizes, int Wealth);

/// <summary>Whose inventory to look at.</summary>
public sealed record PlayerInventoryRequest(Guid PlayerId);

/// <summary>Another participant's inventory, as every participant of the festival can see it.</summary>
public sealed record PlayerInventoryResponse(
    Guid PlayerId, string Nickname, AvatarLook? Avatar, IReadOnlyList<OwnedItemView> Items, IReadOnlyList<OwnedPrizeView> Prizes, int Wealth);

/// <summary>One row of the leaderboard. <c>Wealth</c> is the player's number of tokens; <c>Avatar</c> is null until they made one.</summary>
public sealed record LeaderboardEntry(int Rank, Guid PlayerId, string Nickname, int Wealth, AvatarLook? Avatar);

/// <summary>The players of the festival, richest first, and the caller's own row even when it is not in the list.</summary>
public sealed record LeaderboardResponse(IReadOnlyList<LeaderboardEntry> Top, LeaderboardEntry? Me, int Players);

public static class InventoryEndpoints
{
    /// <summary>Everybody at a demo; at a real festival the list is cut here and the caller still gets their own row.</summary>
    private const int TopSize = 100;

    public static void MapInventory(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/inventory", GetInventory).WithName("GetInventory").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/players/inventory", GetPlayerInventory).WithName("GetPlayerInventory").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapGet("/api/leaderboard", GetLeaderboard).WithName("GetLeaderboard").RequireAuthorization(AuthNames.PlayerPolicy);
    }

    private static async Task<Results<Ok<InventoryResponse>, UnauthorizedHttpResult>> GetInventory(
        ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        return TypedResults.Ok(await ReadInventoryAsync(db, festivalId, playerId, cancellation));
    }

    /// <summary>
    /// What another participant of the same festival owns. Only what the game gave: the nickname,
    /// tokens and prizes. Pick-up codes are never part of it.
    /// </summary>
    private static async Task<Results<Ok<PlayerInventoryResponse>, NotFound<ApiError>, UnauthorizedHttpResult>> GetPlayerInventory(
        PlayerInventoryRequest request, ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (user.PlayerId() is null || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        return await ReadPlayerInventoryAsync(db, festivalId, request.PlayerId, cancellation) is { } inventory
            ? TypedResults.Ok(inventory)
            : TypedResults.NotFound(ApiError.Of(ApiErrorCode.PlayerNotFound, "Jucătorul nu e în acest festival."));
    }

    /// <summary>
    /// One participant of the festival with what they own; null when they are not in this festival.
    /// The same answer for another participant and for the organizer.
    /// </summary>
    public static async Task<PlayerInventoryResponse?> ReadPlayerInventoryAsync(
        AppDbContext db, Guid festivalId, Guid playerId, CancellationToken cancellation)
    {
        var player = await db.Players.AsNoTracking().SingleOrDefaultAsync(
            p => p.Id == playerId && p.FestivalId == festivalId, cancellation);
        if (player is null)
        {
            return null;
        }

        var inventory = await ReadInventoryAsync(db, festivalId, player.Id, cancellation);
        return new PlayerInventoryResponse(
            player.Id, player.Nickname, player.Look(), inventory.Items, inventory.Prizes, inventory.Wealth);
    }

    private static async Task<Results<Ok<LeaderboardResponse>, UnauthorizedHttpResult>> GetLeaderboard(
        ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var ranking = await RankAsync(db, festivalId, cancellation);
        return TypedResults.Ok(new LeaderboardResponse(
            ranking.Take(TopSize).ToList(),
            ranking.FirstOrDefault(entry => entry.PlayerId == playerId),
            ranking.Count));
    }

    private static async Task<InventoryResponse> ReadInventoryAsync(
        AppDbContext db, Guid festivalId, Guid playerId, CancellationToken cancellation)
    {
        var items = await db.InventoryItems.AsNoTracking()
            .Where(item => item.PlayerId == playerId)
            .OrderBy(item => item.AcquiredUtc)
            .ToListAsync(cancellation);
        var prizes = await db.PrizeGrants.AsNoTracking()
            .Where(grant => grant.PlayerId == playerId)
            .OrderBy(grant => grant.GrantedUtc)
            .ToListAsync(cancellation);
        var zones = await ZoneNamesAsync(db, festivalId, cancellation);

        return new InventoryResponse(
            items.Select(ToView).ToList(),
            prizes.Select(grant => ToView(grant, zones)).OfType<OwnedPrizeView>().ToList(),
            items.Sum(item => item.Value));
    }

    /// <summary>
    /// Every player of the festival, richest first. Wealth is summed from the inventory here; players
    /// with the same wealth are ordered by who joined first, so the order never flickers.
    /// </summary>
    public static async Task<List<LeaderboardEntry>> RankAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation)
    {
        var players = await db.Players.AsNoTracking()
            .Where(player => player.FestivalId == festivalId)
            .ToListAsync(cancellation);
        var wealth = await db.InventoryItems
            .Where(item => item.FestivalId == festivalId)
            .GroupBy(item => item.PlayerId)
            .Select(group => new { PlayerId = group.Key, Tokens = group.Sum(item => item.Value) })
            .ToDictionaryAsync(row => row.PlayerId, row => row.Tokens, cancellation);

        return players
            .Select(player => (Player: player, Wealth: wealth.GetValueOrDefault(player.Id)))
            .OrderByDescending(row => row.Wealth)
            .ThenBy(row => row.Player.CreatedUtc)
            .ThenBy(row => row.Player.Id)
            .Select((row, index) => new LeaderboardEntry(index + 1, row.Player.Id, row.Player.Nickname, row.Wealth, row.Player.Look()))
            .ToList();
    }

    public static Task<int> WealthAsync(AppDbContext db, Guid playerId, CancellationToken cancellation) =>
        db.InventoryItems.Where(item => item.PlayerId == playerId).SumAsync(item => item.Value, cancellation);

    public static Task<Dictionary<string, string>> ZoneNamesAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation) =>
        db.Zones.AsNoTracking()
            .Where(zone => zone.FestivalId == festivalId)
            .ToDictionaryAsync(zone => zone.Key, zone => zone.Name, cancellation);

    public static OwnedItemView ToView(InventoryItem item)
    {
        var isToken = item.ItemKey == Catalog.TokenKey;
        return new OwnedItemView(
            item.Id,
            item.ItemKey,
            isToken ? Catalog.TokenName : item.ItemKey,
            item.Value,
            isToken ? Catalog.TokenAssetKey : item.ItemKey,
            item.AcquiredUtc,
            item.DuelId is not null ? TokenSource.Duel
                : item.RedemptionId is not null ? TokenSource.Exchange
                : item.QuestId is not null ? TokenSource.Quest
                : item.ClaimId is not null ? TokenSource.Chest
                : TokenSource.Prepared);
    }

    /// <summary>Null when the prize is no longer in the catalog: such a row is simply not shown.</summary>
    public static OwnedPrizeView? ToView(PrizeGrant grant, IReadOnlyDictionary<string, string> zoneNames) =>
        Catalog.FindPrize(grant.PrizeKey) is { } prize
            ? new OwnedPrizeView(
                grant.Id,
                prize.Key,
                prize.Name,
                prize.Sponsor,
                zoneNames.GetValueOrDefault(prize.PickupZoneKey, prize.PickupZoneKey),
                prize.IsDemo,
                grant.GrantedUtc,
                grant.PickedUpUtc is not null,
                prize.AssetKey,
                grant.HeldByDuelId is not null || grant.HeldByRedemptionId is not null)
            : null;
}
