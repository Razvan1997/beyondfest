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

    /// <summary>
    /// What a player can stake in a duel or exchange for prizes right now: wealth minus the tokens
    /// on hold. Read it inside the transaction that is about to hold or take tokens.
    /// </summary>
    public static async Task<int> AvailableTokensAsync(AppDbContext db, Guid playerId, CancellationToken cancellation) =>
        await db.InventoryItems.Where(item => item.PlayerId == playerId).SumAsync(item => item.Value, cancellation)
        - await db.TokenHolds.Where(hold => hold.PlayerId == playerId).SumAsync(hold => hold.Amount, cancellation);

    /// <summary>
    /// Puts tokens on hold for a duel stake or an exchange, if the player has that many free.
    /// Returns false, and holds nothing, when they do not. Must run inside the caller's transaction;
    /// saved by the caller.
    /// </summary>
    public static async Task<bool> TryHoldTokensAsync(
        AppDbContext db, Guid festivalId, Guid playerId, int tokens, DateTime now, CancellationToken cancellation,
        Guid? duelId = null, Guid? redemptionId = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(tokens);
        if (await AvailableTokensAsync(db, playerId, cancellation) < tokens)
        {
            return false;
        }

        db.TokenHolds.Add(new TokenHold
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            PlayerId = playerId,
            Amount = tokens,
            DuelId = duelId,
            RedemptionId = redemptionId,
            CreatedUtc = now,
        });
        return true;
    }

    /// <summary>
    /// Takes tokens out of the player's wealth, as one negative entry: a duel lost or an exchange for
    /// prizes. The caller has checked, in the same transaction, that the player has them. Saved by the caller.
    /// </summary>
    public static InventoryItem TakeTokens(
        AppDbContext db, Guid festivalId, Guid playerId, int tokens, DateTime now, Guid? duelId = null, Guid? redemptionId = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(tokens);
        if ((duelId is null) == (redemptionId is null))
        {
            throw new ArgumentException("Tokens are taken for exactly one reason: a duel or an exchange.");
        }

        var row = new InventoryItem
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            PlayerId = playerId,
            ItemKey = Catalog.TokenKey,
            Value = -tokens,
            DuelId = duelId,
            RedemptionId = redemptionId,
            AcquiredUtc = now,
        };
        db.InventoryItems.Add(row);
        return row;
    }

    /// <summary>
    /// Locks one of the player's objects (a voucher, a cap…) as a duel stake or for an exchange.
    /// True only when the object is that player's, was not handed over and is not locked already:
    /// one conditional update, so the same object cannot be locked twice even by simultaneous requests.
    /// Runs at once (not saved by the caller); call it inside the caller's transaction.
    /// </summary>
    public static async Task<bool> TryHoldPrizeAsync(
        AppDbContext db, Guid playerId, Guid prizeGrantId, CancellationToken cancellation,
        Guid? duelId = null, Guid? redemptionId = null)
    {
        if ((duelId is null) == (redemptionId is null))
        {
            throw new ArgumentException("An object is locked for exactly one reason: a duel or an exchange.");
        }

        var locked = await db.PrizeGrants
            .Where(grant => grant.Id == prizeGrantId && grant.PlayerId == playerId && grant.PickedUpUtc == null
                && grant.HeldByDuelId == null && grant.HeldByRedemptionId == null)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(grant => grant.HeldByDuelId, duelId)
                    .SetProperty(grant => grant.HeldByRedemptionId, redemptionId),
                cancellation);
        return locked == 1;
    }

    /// <summary>Unlocks every object locked for a duel or for an exchange. Runs at once, inside the caller's transaction.</summary>
    public static Task<int> ReleasePrizesAsync(
        AppDbContext db, CancellationToken cancellation, Guid? duelId = null, Guid? redemptionId = null)
    {
        if ((duelId is null) == (redemptionId is null))
        {
            throw new ArgumentException("Objects are released for exactly one reason: a duel or an exchange.");
        }

        return duelId is not null
            ? db.PrizeGrants.Where(grant => grant.HeldByDuelId == duelId)
                .ExecuteUpdateAsync(update => update.SetProperty(grant => grant.HeldByDuelId, (Guid?)null), cancellation)
            : db.PrizeGrants.Where(grant => grant.HeldByRedemptionId == redemptionId)
                .ExecuteUpdateAsync(update => update.SetProperty(grant => grant.HeldByRedemptionId, (Guid?)null), cancellation);
    }

    /// <summary>
    /// Gives the objects one player staked in a duel to the other player and unlocks them. Returns
    /// how many changed owner. Runs at once, inside the transaction that settles the duel; a second
    /// call moves nothing, because the lock is gone.
    /// </summary>
    public static Task<int> TransferHeldPrizesAsync(
        AppDbContext db, Guid duelId, Guid fromPlayerId, Guid toPlayerId, CancellationToken cancellation) =>
        db.PrizeGrants
            .Where(grant => grant.HeldByDuelId == duelId && grant.PlayerId == fromPlayerId)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(grant => grant.PlayerId, toPlayerId)
                    .SetProperty(grant => grant.HeldByDuelId, (Guid?)null),
                cancellation);

    /// <summary>Adds tokens to the player's inventory, as one entry. Saved by the caller.</summary>
    public static InventoryItem AddTokens(
        AppDbContext db, Guid festivalId, Guid playerId, int tokens, Guid? claimId, DateTime now, Guid? questId = null,
        Guid? duelId = null)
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
            QuestId = questId,
            DuelId = duelId,
            AcquiredUtc = now,
        };
        db.InventoryItems.Add(row);
        return row;
    }

    /// <summary>
    /// Takes one piece of the prize from the stock, if any is left, and records it for the player.
    /// Returns false when the stock is used up or the player already holds this prize: the caller
    /// then gives only the tokens. Must run inside the caller's transaction.
    /// </summary>
    public static async Task<bool> TryGrantPrizeAsync(
        AppDbContext db, Guid festivalId, Guid playerId, PrizeDefinition prize, Guid? claimId, DateTime now,
        CancellationToken cancellation, Guid? questId = null)
    {
        // A chest or a quest gives one piece of each prize per participant, so one person cannot empty
        // a sponsor's stock; checked before the stock is touched, inside the caller's transaction.
        // A demo account's prepared kit (no claim, no quest) is not a chest's or a quest's piece and does not count.
        if (await db.PrizeGrants.AnyAsync(
                grant => grant.PlayerId == playerId && grant.PrizeKey == prize.Key && (grant.ClaimId != null || grant.QuestId != null),
                cancellation))
        {
            return false;
        }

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
            QuestId = questId,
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
