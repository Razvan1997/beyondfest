using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Identity;

/// <summary>
/// A prepared demo account: who it is and what it gets the first time somebody enters as it
/// (<c>Prizes</c> are names, fictional demo prizes).
/// </summary>
public sealed record DemoAccountView(string Key, string Nickname, AvatarLook Avatar, int Tokens, IReadOnlyList<string> Prizes);

/// <summary>Which festival's prepared accounts to list (the event code typed on the join page).</summary>
public sealed record DemoAccountsRequest(string EventCode);

/// <summary>Entering the demo festival as one of its prepared accounts.</summary>
public sealed record DemoJoinRequest(string EventCode, string Account);

/// <summary>
/// After a reset: the accounts as they are now (fresh kits). <c>SetAside</c> is how many used accounts were
/// renamed out of the way ("Ana_Demo-r1"); they keep what they hold, and a phone still in one must enter again.
/// </summary>
public sealed record DemoAccountsResetResponse(int SetAside, IReadOnlyList<DemoAccountView> Accounts);

/// <summary>
/// Two prepared accounts of the demo festival, so a duel between two phones can be shown at once
/// without collecting first. Entering as one gives a normal participant session. The first entry
/// creates the account with a prepared kit (tokens and two fictional prizes, taken from the prize
/// stock like any other); the kit is written in the transaction that creates the player, so the
/// UNIQUE nickname makes it once. Later entries only open the account, with whatever it holds now.
/// Only in the seeded demo festival, and the interface labels them as demo accounts.
/// </summary>
public static class DemoAccounts
{
    private sealed record Account(string Key, string Nickname, AvatarLook Look, int Tokens, IReadOnlyList<string> PrizeKeys);

    private static readonly IReadOnlyList<Account> All =
    [
        new("ana", "Ana_Demo", new AvatarLook("#f2c9a5", "long", "#b5462f", "jacket", "#8b6cf0", "sunglasses"), 150,
            ["festival_tshirt", "coffee_voucher"]),
        new("radu", "Radu_Demo", new AvatarLook("#a86f47", "curly", "#1d1b1a", "hoodie", "#f2c14e", "headphones"), 150,
            ["festival_cap", "soft_drink"]),
    ];

    public static void MapDemoAccounts(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/demo-accounts", List).WithName("GetDemoAccounts");
        app.MapPost("/api/join/demo", Join).WithName("JoinDemoAccount");
        app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy)
            .MapPost("/demo-accounts/reset", Reset).WithName("ResetDemoAccounts");
    }

    /// <summary>
    /// Fresh demo accounts before the jury, after rehearsals (or anybody with the link) used them: the used
    /// accounts are renamed out of the way, with whatever they hold (nothing is deleted from a ledger), and
    /// the two accounts are made again with their kits. Only the organizer, only in the demo festival.
    /// </summary>
    private static async Task<Results<Ok<DemoAccountsResetResponse>, NotFound<ApiError>, UnauthorizedHttpResult>> Reset(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier, CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        if (!IsDemoFestival(festival.EventCode))
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.EventNotFound, "Conturile demo există doar în festivalul demo."));
        }

        var setAside = 0;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            var names = await db.Players.Where(p => p.FestivalId == festival.Id).Select(p => p.NormalizedNickname).ToListAsync(cancellation);
            var used = names.ToHashSet();
            foreach (var account in All)
            {
                Nicknames.TryNormalize(account.Nickname, out _, out var normalized);
                var player = await db.Players.SingleOrDefaultAsync(p => p.FestivalId == festival.Id && p.NormalizedNickname == normalized, cancellation);
                if (player is null)
                {
                    continue;
                }

                for (var round = 1; ; round++)
                {
                    if (Nicknames.TryNormalize($"{account.Nickname}-r{round}", out var renamed, out var renamedNormalized) && used.Add(renamedNormalized))
                    {
                        player.Nickname = renamed;
                        player.NormalizedNickname = renamedNormalized;
                        setAside++;
                        break;
                    }
                }
            }

            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
        }

        var now = time.GetUtcNow().UtcDateTime;
        foreach (var account in All)
        {
            Nicknames.TryNormalize(account.Nickname, out var nickname, out var normalized);
            await CreateAsync(db, festival.Id, account, nickname, normalized, now, cancellation);
        }

        await notifier.LeaderboardChangedAsync(festival.Id);
        return TypedResults.Ok(new DemoAccountsResetResponse(setAside, List(new DemoAccountsRequest(festival.EventCode)).Value!));
    }

    private static bool IsDemoFestival(string? eventCode) =>
        string.Equals(eventCode?.Trim(), FestivalSeed.EventCode, StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// True for a demo account's nickname or a lookalike of it ("Ana.Demo", "ana-demo2": same letters at the
    /// start) in the demo festival: the normal join refuses it.
    /// </summary>
    public static bool IsReserved(string eventCode, string normalized) =>
        IsDemoFestival(eventCode) && All.Any(account => Letters(normalized).StartsWith(Letters(account.Nickname), StringComparison.Ordinal));

    private static string Letters(string nickname) => new string([.. nickname.Where(char.IsLetter)]).ToLowerInvariant();

    /// <summary>The prepared accounts of this festival: none outside the demo festival.</summary>
    private static Ok<IReadOnlyList<DemoAccountView>> List(DemoAccountsRequest request) =>
        TypedResults.Ok<IReadOnlyList<DemoAccountView>>(IsDemoFestival(request.EventCode)
            ? [.. All.Select(account => new DemoAccountView(
                account.Key, account.Nickname, account.Look, account.Tokens,
                [.. account.PrizeKeys.Select(key => Catalog.FindPrize(key)?.Name ?? key)]))]
            : []);

    private static async Task<Results<Ok<JoinResponse>, NotFound<ApiError>>> Join(
        DemoJoinRequest request, AppDbContext db, TokenService tokens, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        var festival = IsDemoFestival(request.EventCode)
            ? await db.Festivals.AsNoTracking().SingleOrDefaultAsync(f => f.EventCode == FestivalSeed.EventCode, cancellation)
            : null;
        if (festival is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.EventNotFound, "Conturile demo există doar în festivalul demo."));
        }

        var account = All.FirstOrDefault(candidate => candidate.Key == request.Account?.Trim().ToLowerInvariant());
        if (account is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.UnknownResource, "Contul demo nu există."));
        }

        if (!Nicknames.TryNormalize(account.Nickname, out var nickname, out var normalized))
        {
            throw new InvalidOperationException($"The demo nickname {account.Nickname} is not a valid nickname.");
        }

        var player = await db.Players.SingleOrDefaultAsync(
            p => p.FestivalId == festival.Id && p.NormalizedNickname == normalized, cancellation);
        if (player is null)
        {
            player = await CreateAsync(db, festival.Id, account, nickname, normalized, time.GetUtcNow().UtcDateTime, cancellation)
                ?? await db.Players.SingleAsync(p => p.FestivalId == festival.Id && p.NormalizedNickname == normalized, cancellation);
            await notifier.LeaderboardChangedAsync(festival.Id);
        }

        var token = tokens.IssueForPlayer(player.Id, festival.Id);
        return TypedResults.Ok(new JoinResponse(token.Value, token.ExpiresUtc, IdentityEndpoints.ToProfile(player)));
    }

    /// <summary>
    /// The account and its kit, in one transaction; null when somebody created it at the same moment
    /// (the UNIQUE nickname refused this one, and nothing of it was written).
    /// </summary>
    private static async Task<Player?> CreateAsync(
        AppDbContext db, Guid festivalId, Account account, string nickname, string normalized, DateTime now, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var player = new Player
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            Nickname = nickname,
            NormalizedNickname = normalized,
            CreatedUtc = now,
        };
        player.SetAvatar(account.Look);
        db.Players.Add(player);
        try
        {
            await db.SaveChangesAsync(cancellation);
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            db.Entry(player).State = EntityState.Detached;
            await transaction.RollbackAsync(cancellation);
            return null;
        }

        // Prepared, not collected: no claim, so the organizer's collection counters do not count it.
        Rewards.AddTokens(db, festivalId, player.Id, account.Tokens, claimId: null, now);
        foreach (var prize in account.PrizeKeys.Select(Catalog.FindPrize).OfType<PrizeDefinition>())
        {
            // From the stock like any prize; skipped when none is left.
            await Rewards.TryGrantPrizeAsync(db, festivalId, player.Id, prize, claimId: null, now, cancellation);
        }

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);
        return player;
    }
}
