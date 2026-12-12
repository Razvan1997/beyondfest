using System.Security.Cryptography;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>
/// Writes what a player receives: tokens and real-world prizes. It never opens a transaction and
/// never decides whether the player deserves it: the caller (a claim, later a quest) does both, so the
/// "once" rule and the grant are saved together.
/// </summary>
public static class Rewards
{
    // No 0/O or 1/I: the code is read aloud at the prize point.
    private const string CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private const int CodeLength = 6;

    /// <summary>Adds tokens to the player's inventory, as one entry. Saved by the caller.</summary>
    public static InventoryItem AddTokens(
        AppDbContext db, Guid festivalId, Guid playerId, int tokens, Guid? claimId, DateTime now)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(tokens);
        var row = new InventoryItem
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            PlayerId = playerId,
            ItemKey = Catalog.TokenKey,
            // The amount is the server's (what the organizer put in the chest), never a request's.
            Value = tokens,
            ClaimId = claimId,
            AcquiredUtc = now,
        };
        db.InventoryItems.Add(row);
        return row;
    }

    /// <summary>
    /// Takes one piece of the prize from the stock, if any is left, and records it for the player.
    /// Returns false when the stock is used up: the caller then gives only the tokens.
    /// Must run inside the caller's transaction.
    /// </summary>
    public static async Task<bool> TryGrantPrizeAsync(
        AppDbContext db, Guid festivalId, Guid playerId, PrizeDefinition prize, Guid? claimId, DateTime now,
        CancellationToken cancellation)
    {
        // A conditional update: the stock cannot go past its total, even with simultaneous claims.
        var taken = await db.PrizeStocks
            .Where(stock => stock.FestivalId == festivalId && stock.PrizeKey == prize.Key && stock.Granted < stock.Total)
            .ExecuteUpdateAsync(update => update.SetProperty(stock => stock.Granted, stock => stock.Granted + 1), cancellation);
        if (taken != 1)
        {
            return false;
        }

        db.PrizeGrants.Add(new PrizeGrant
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            PlayerId = playerId,
            PrizeKey = prize.Key,
            ClaimId = claimId,
            PickupCode = await NewPickupCodeAsync(db, festivalId, cancellation),
            GrantedUtc = now,
        });
        await db.SaveChangesAsync(cancellation);
        return true;
    }

    private static async Task<string> NewPickupCodeAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation)
    {
        while (true)
        {
            var code = string.Create(CodeLength, 0, static (span, _) =>
            {
                for (var index = 0; index < span.Length; index++)
                {
                    span[index] = CodeAlphabet[RandomNumberGenerator.GetInt32(CodeAlphabet.Length)];
                }
            });

            // The caller holds the write lock, so "free now" stays true until the insert.
            if (!await db.PrizeGrants.AnyAsync(grant => grant.FestivalId == festivalId && grant.PickupCode == code, cancellation))
            {
                return code;
            }
        }
    }
}
