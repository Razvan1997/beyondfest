using System.Security.Cryptography;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>
/// One step of the organizer's prize ladder: "for this many tokens you get this". The organizer
/// writes it; a participant exchanges tokens for it at the prize stand. A piece is never given
/// past the stock: <c>Reserved</c> (set aside for exchanges that wait at the stand) plus
/// <c>HandedOver</c> never pass <c>Stock</c> (a CHECK in the database).
/// </summary>
public sealed class ExchangeOffer
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public required string Name { get; set; }

    public int CostTokens { get; set; }

    /// <summary>How many pieces the organizer has in all.</summary>
    public int Stock { get; set; }

    public int Reserved { get; set; }

    public int HandedOver { get; set; }

    /// <summary>An inactive offer is not shown to participants and cannot be exchanged.</summary>
    public bool IsActive { get; set; }

    public int SortOrder { get; set; }

    /// <summary>One of <see cref="ExchangeRules.PictureKeys"/>, or null for the neutral picture.</summary>
    public string? PictureKey { get; set; }

    /// <summary>A fictional prize, labelled as such in every interface.</summary>
    public bool IsDemo { get; set; }

    /// <summary>Taken off the ladder by the organizer. The row stays: past exchanges point at it.</summary>
    public bool IsRemoved { get; set; }

    public DateTime CreatedUtc { get; set; }
}

public enum ExchangeStatus
{
    /// <summary>Waits at the stand: tokens on hold, pieces set aside, objects locked.</summary>
    Pending,

    /// <summary>The stand handed the prizes over: tokens taken once, objects marked as picked up.</summary>
    Confirmed,

    /// <summary>The participant gave it up: everything was released.</summary>
    Cancelled,

    /// <summary>The stand refused it: everything was released.</summary>
    Rejected,
}

/// <summary>
/// What a participant wants to pick up at the prize stand: offers of the ladder (paid in tokens)
/// and objects they already hold. Its short code is what the stand scans or types. The total is
/// computed by the server when it is made and never changes.
/// </summary>
public sealed class PrizeExchange
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid PlayerId { get; set; }

    /// <summary>Short and unique in the festival. Shown only to its owner and to the stand that looks it up.</summary>
    public required string Code { get; set; }

    public ExchangeStatus Status { get; set; }

    public int TotalTokens { get; set; }

    public DateTime CreatedUtc { get; set; }

    public DateTime? DecidedUtc { get; set; }

    public List<ExchangeLine> Lines { get; set; } = [];
}

/// <summary>
/// One line of an exchange: pieces of an offer, with the name and the cost as they were when the
/// exchange was made, or one object the participant already holds (it costs nothing).
/// </summary>
public sealed class ExchangeLine
{
    public Guid Id { get; set; }

    public Guid ExchangeId { get; set; }

    public Guid? OfferId { get; set; }

    public Guid? PrizeGrantId { get; set; }

    public required string Name { get; set; }

    public string? PictureKey { get; set; }

    public int Quantity { get; set; }

    public int UnitCost { get; set; }

    public bool IsDemo { get; set; }
}

/// <summary>The limits of the prize ladder and of one exchange.</summary>
public static class ExchangeRules
{
    public const int MinNameLength = 2;
    public const int MaxNameLength = 40;
    public const int MaxCostTokens = 10_000;
    public const int MaxStock = 10_000;
    public const int MaxSortOrder = 999;
    public const int MaxOffers = 24;

    /// <summary>Pieces of one offer in one exchange.</summary>
    public const int MaxQuantity = 10;

    /// <summary>Lines (offers and objects together) in one exchange.</summary>
    public const int MaxLines = 12;

    /// <summary>The pictures an offer can be shown with: the same keys as the objects in the catalog.</summary>
    public static readonly IReadOnlyList<string> PictureKeys = ["voucher", "tshirt", "cap", "wristband", "drink"];
}

/// <summary>What happened when an exchange was asked to leave the "waiting" state.</summary>
public enum ExchangeOutcome
{
    Done,
    NotFound,
    AlreadyDecided,
}

/// <summary>
/// The rules of an exchange, in one place. Every method that changes something runs in one
/// transaction and moves the exchange out of "waiting" with a conditional update, so it happens once.
/// </summary>
public static class PrizeExchanges
{
    // No 0/O and 1/I: the code is read aloud and typed by hand at the stand.
    private const string CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    public const int CodeLength = 6;

    /// <summary>
    /// The code as it is stored, from what was scanned or typed: upper-case, without spaces or
    /// dashes. Null when it cannot be a code at all.
    /// </summary>
    public static string? NormalizeCode(string? typed)
    {
        if (typed is null)
        {
            return null;
        }

        var code = new string(typed.Where(c => !char.IsWhiteSpace(c) && c != '-').Select(char.ToUpperInvariant).ToArray());
        return code.Length == CodeLength && code.All(c => CodeAlphabet.Contains(c)) ? code : null;
    }

    /// <summary>A code no exchange of the festival has. The caller holds the write lock, so "free now" stays true until the insert.</summary>
    public static async Task<string> NewCodeAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation)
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

            if (!await db.Exchanges.AnyAsync(e => e.FestivalId == festivalId && e.Code == code, cancellation))
            {
                return code;
            }
        }
    }

    /// <summary>
    /// The stand hands the prizes over. One transaction that happens once: the exchange leaves
    /// "waiting" by a conditional update, the hold goes, the tokens leave the ledger as one negative
    /// entry (UNIQUE (RedemptionId, PlayerId) is the net), the pieces move from reserved to handed
    /// over and the objects are marked as picked up.
    /// </summary>
    public static async Task<ExchangeOutcome> ConfirmAsync(
        AppDbContext db, Guid festivalId, Guid exchangeId, DateTime now, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        try
        {
            var changed = await db.Exchanges
                .Where(e => e.Id == exchangeId && e.FestivalId == festivalId && e.Status == ExchangeStatus.Pending)
                .ExecuteUpdateAsync(
                    update => update
                        .SetProperty(e => e.Status, ExchangeStatus.Confirmed)
                        .SetProperty(e => e.DecidedUtc, (DateTime?)now),
                    cancellation);
            if (changed != 1)
            {
                await transaction.RollbackAsync(cancellation);
                return await WhyNotAsync(db, festivalId, exchangeId, cancellation);
            }

            var exchange = await db.Exchanges.AsNoTracking().Include(e => e.Lines).SingleAsync(e => e.Id == exchangeId, cancellation);
            await db.TokenHolds.Where(hold => hold.RedemptionId == exchangeId).ExecuteDeleteAsync(cancellation);

            // An exchange of objects only costs nothing: there is nothing to take.
            if (exchange.TotalTokens > 0)
            {
                Rewards.TakeTokens(db, festivalId, exchange.PlayerId, exchange.TotalTokens, now, redemptionId: exchangeId);
            }

            foreach (var line in exchange.Lines.Where(line => line.OfferId is not null))
            {
                await db.ExchangeOffers
                    .Where(offer => offer.Id == line.OfferId)
                    .ExecuteUpdateAsync(
                        update => update
                            .SetProperty(offer => offer.Reserved, offer => offer.Reserved - line.Quantity)
                            .SetProperty(offer => offer.HandedOver, offer => offer.HandedOver + line.Quantity),
                        cancellation);
            }

            // The objects locked for this exchange are handed over now, each once, and unlocked.
            await db.PrizeGrants
                .Where(grant => grant.HeldByRedemptionId == exchangeId && grant.PickedUpUtc == null)
                .ExecuteUpdateAsync(
                    update => update
                        .SetProperty(grant => grant.PickedUpUtc, (DateTime?)now)
                        .SetProperty(grant => grant.HeldByRedemptionId, (Guid?)null),
                    cancellation);

            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
            return ExchangeOutcome.Done;
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            // The ledger already has this exchange's entry: it was paid before, whatever led here.
            await transaction.RollbackAsync(cancellation);
            return ExchangeOutcome.AlreadyDecided;
        }
    }

    /// <summary>
    /// The participant gives the exchange up or the stand refuses it: one transaction that happens
    /// once and gives everything back (the hold, the pieces set aside, the locks on the objects).
    /// <paramref name="playerId"/> limits it to that participant's own exchange.
    /// </summary>
    public static async Task<ExchangeOutcome> ReleaseAsync(
        AppDbContext db, Guid festivalId, Guid exchangeId, ExchangeStatus closedAs, DateTime now,
        CancellationToken cancellation, Guid? playerId = null)
    {
        if (closedAs is not (ExchangeStatus.Cancelled or ExchangeStatus.Rejected))
        {
            throw new ArgumentOutOfRangeException(nameof(closedAs), "An exchange is released as cancelled or as rejected.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var changed = await db.Exchanges
            .Where(e => e.Id == exchangeId && e.FestivalId == festivalId && e.Status == ExchangeStatus.Pending
                && (playerId == null || e.PlayerId == playerId))
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(e => e.Status, closedAs)
                    .SetProperty(e => e.DecidedUtc, (DateTime?)now),
                cancellation);
        if (changed != 1)
        {
            await transaction.RollbackAsync(cancellation);
            return await WhyNotAsync(db, festivalId, exchangeId, cancellation, playerId);
        }

        await db.TokenHolds.Where(hold => hold.RedemptionId == exchangeId).ExecuteDeleteAsync(cancellation);

        var lines = await db.ExchangeLines.AsNoTracking()
            .Where(line => line.ExchangeId == exchangeId && line.OfferId != null)
            .ToListAsync(cancellation);
        foreach (var line in lines)
        {
            await db.ExchangeOffers
                .Where(offer => offer.Id == line.OfferId)
                .ExecuteUpdateAsync(
                    update => update.SetProperty(offer => offer.Reserved, offer => offer.Reserved - line.Quantity),
                    cancellation);
        }

        await Rewards.ReleasePrizesAsync(db, cancellation, redemptionId: exchangeId);
        await transaction.CommitAsync(cancellation);
        return ExchangeOutcome.Done;
    }

    private static async Task<ExchangeOutcome> WhyNotAsync(
        AppDbContext db, Guid festivalId, Guid exchangeId, CancellationToken cancellation, Guid? playerId = null) =>
        await db.Exchanges.AnyAsync(
            e => e.Id == exchangeId && e.FestivalId == festivalId && (playerId == null || e.PlayerId == playerId), cancellation)
            ? ExchangeOutcome.AlreadyDecided
            : ExchangeOutcome.NotFound;
}

/// <summary>
/// The fictional prize ladder of the demo festival. Written once, when the festival has no offer
/// at all: what the organizer changed or removed afterwards is never put back by a restart.
/// </summary>
public static class ExchangeSeed
{
    private static readonly (string Key, string Name, int Cost, int Stock, string Picture)[] Ladder =
    [
        ("wristband", "Brățară de festival", 10, 40, "wristband"),
        ("drink", "Băutură răcoritoare", 20, 30, "drink"),
        ("coffee", "Voucher de cafea", 30, 20, "voucher"),
        ("cap", "Șapcă de festival", 50, 15, "cap"),
        ("tshirt", "Tricou de festival", 100, 10, "tshirt"),
    ];

    public static void Apply(AppDbContext db, Guid festivalId)
    {
        if (db.ExchangeOffers.Any(offer => offer.FestivalId == festivalId))
        {
            return;
        }

        var now = DateTime.UtcNow;
        for (var index = 0; index < Ladder.Length; index++)
        {
            var step = Ladder[index];
            db.ExchangeOffers.Add(new ExchangeOffer
            {
                Id = SeedIds.For($"exchange-offer:{step.Key}"),
                FestivalId = festivalId,
                Name = step.Name,
                CostTokens = step.Cost,
                Stock = step.Stock,
                IsActive = true,
                SortOrder = (index + 1) * 10,
                PictureKey = step.Picture,
                IsDemo = true,
                CreatedUtc = now,
            });
        }

        db.SaveChanges();
    }
}
