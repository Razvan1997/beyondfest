using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>
/// One step of the prize ladder, as a participant sees it. <c>Left</c>: pieces that can still be
/// asked for. <c>IsDemo</c>: a fictional prize, labelled as such.
/// </summary>
public sealed record ExchangeOfferView(Guid Id, string Name, int CostTokens, int Left, string? PictureKey, bool IsDemo);

/// <summary>
/// One line of an exchange: pieces of an offer (<c>OfferId</c>) or an object the participant
/// already held (<c>PrizeGrantId</c>, one piece, no cost). Name and cost are the ones from the
/// moment the exchange was made.
/// </summary>
public sealed record ExchangeLineView(
    Guid? OfferId, Guid? PrizeGrantId, string Name, string? PictureKey, int Quantity, int UnitCost, bool IsDemo);

/// <summary>An exchange as its owner sees it, with the code they show at the stand.</summary>
public sealed record ExchangeView(
    Guid Id,
    string Code,
    ExchangeStatus Status,
    int TotalTokens,
    IReadOnlyList<ExchangeLineView> Lines,
    DateTime CreatedUtc,
    DateTime? DecidedUtc);

/// <summary>What one exchange may hold: pieces of one offer and lines in all.</summary>
public sealed record ExchangeLimits(int MaxQuantity, int MaxLines);

/// <summary>
/// Everything the "Premii" screen shows. <c>FreeTokens</c> can be spent now; <c>HeldTokens</c> are
/// set aside for an exchange that waits at the stand or for a duel. <c>Prizes</c>: the objects the
/// participant holds and has not picked up. <c>Pending</c>: the exchange that waits at the stand,
/// if any. <c>History</c>: the latest exchanges that were decided, newest first.
/// </summary>
public sealed record ExchangeResponse(
    int FreeTokens,
    int HeldTokens,
    IReadOnlyList<ExchangeOfferView> Offers,
    IReadOnlyList<OwnedPrizeView> Prizes,
    ExchangeView? Pending,
    IReadOnlyList<ExchangeView> History,
    ExchangeLimits Limits,
    DateTime ServerUtc);

/// <summary>Pieces of one offer. The cost is the server's: a request carries only what and how many.</summary>
public sealed record ExchangeOfferPick(Guid OfferId, int Quantity);

/// <summary>What the participant wants to pick up: offers of the ladder and objects they hold, by id.</summary>
public sealed record CreateExchangeRequest(IReadOnlyList<ExchangeOfferPick> Offers, IReadOnlyList<Guid> PrizeGrantIds);

public sealed record ExchangeDecisionRequest(Guid ExchangeId);

public static class ExchangeEndpoints
{
    private const int HistoryShown = 5;

    public static void MapExchange(this IEndpointRouteBuilder app)
    {
        var exchange = app.MapGroup("/api/exchange").RequireAuthorization(AuthNames.PlayerPolicy);
        exchange.MapGet("", GetExchange).WithName("GetExchange");
        exchange.MapPost("", CreateExchange).WithName("CreateExchange");
        exchange.MapPost("/cancel", CancelExchange).WithName("CancelExchange");

        app.MapAdminExchange();
    }

    private static async Task<Results<Ok<ExchangeResponse>, UnauthorizedHttpResult>> GetExchange(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (await CallerAsync(user, db, cancellation) is not var (playerId, festivalId))
        {
            return TypedResults.Unauthorized();
        }

        return TypedResults.Ok(await ReadAsync(db, festivalId, playerId, time.GetUtcNow().UtcDateTime, cancellation));
    }

    private static async Task<Results<Ok<ExchangeResponse>, NotFound<ApiError>, Conflict<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>>
        CreateExchange(
            CreateExchangeRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
            CancellationToken cancellation)
    {
        if (await CallerAsync(user, db, cancellation) is not var (playerId, festivalId))
        {
            return TypedResults.Unauthorized();
        }

        // Only ids and quantities are read from the request: names, costs and the total are the server's.
        if (request.Offers.Any(pick => pick.Quantity < 1 || pick.Quantity > ExchangeRules.MaxQuantity))
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.ExchangeInvalid, $"Poți cere între 1 și {ExchangeRules.MaxQuantity} bucăți dintr-un premiu."));
        }

        var picks = request.Offers
            .GroupBy(pick => pick.OfferId)
            .Select(group => new ExchangeOfferPick(group.Key, group.Sum(pick => pick.Quantity)))
            .ToList();
        var prizeIds = request.PrizeGrantIds.Distinct().ToList();
        if (picks.Count == 0 && prizeIds.Count == 0)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.ExchangeEmpty, "Alege cel puțin un premiu."));
        }

        if (picks.Any(pick => pick.Quantity > ExchangeRules.MaxQuantity) || picks.Count + prizeIds.Count > ExchangeRules.MaxLines)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.ExchangeInvalid,
                $"Un schimb are cel mult {ExchangeRules.MaxLines} premii diferite și {ExchangeRules.MaxQuantity} bucăți din fiecare."));
        }

        var now = time.GetUtcNow().UtcDateTime;

        // One transaction: the pieces set aside, the tokens on hold, the objects locked and the
        // exchange itself are saved together or not at all. On SQLite it takes the write lock at
        // once, so simultaneous exchanges go through here one by one.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        try
        {
            if (await db.Exchanges.AnyAsync(e => e.PlayerId == playerId && e.Status == ExchangeStatus.Pending, cancellation))
            {
                await transaction.RollbackAsync(cancellation);
                return TypedResults.Conflict(AlreadyWaiting());
            }

            var exchange = new PrizeExchange
            {
                Id = Guid.NewGuid(),
                FestivalId = festivalId,
                PlayerId = playerId,
                Code = await PrizeExchanges.NewCodeAsync(db, festivalId, cancellation),
                Status = ExchangeStatus.Pending,
                CreatedUtc = now,
            };

            var offerIds = picks.Select(pick => pick.OfferId).ToList();
            var offers = await db.ExchangeOffers.AsNoTracking()
                .Where(offer => offer.FestivalId == festivalId && offerIds.Contains(offer.Id))
                .ToDictionaryAsync(offer => offer.Id, cancellation);

            var total = 0;
            foreach (var pick in picks)
            {
                if (!offers.TryGetValue(pick.OfferId, out var offer) || offer.IsRemoved || !offer.IsActive)
                {
                    await transaction.RollbackAsync(cancellation);
                    return TypedResults.NotFound(ApiError.Of(ApiErrorCode.OfferNotFound, "Un premiu ales nu mai e în ofertă."));
                }

                // A conditional update: what is set aside never passes the stock, even with simultaneous exchanges.
                var reserved = await db.ExchangeOffers
                    .Where(o => o.Id == offer.Id && o.IsActive && !o.IsRemoved && o.Stock - o.Reserved - o.HandedOver >= pick.Quantity)
                    .ExecuteUpdateAsync(update => update.SetProperty(o => o.Reserved, o => o.Reserved + pick.Quantity), cancellation);
                if (reserved != 1)
                {
                    await transaction.RollbackAsync(cancellation);
                    return TypedResults.Conflict(ApiError.Of(
                        ApiErrorCode.OfferOutOfStock, $"„{offer.Name}”: nu mai sunt destule bucăți în stoc."));
                }

                total += offer.CostTokens * pick.Quantity;
                exchange.Lines.Add(new ExchangeLine
                {
                    Id = Guid.NewGuid(),
                    OfferId = offer.Id,
                    Name = offer.Name,
                    PictureKey = offer.PictureKey,
                    Quantity = pick.Quantity,
                    UnitCost = offer.CostTokens,
                    IsDemo = offer.IsDemo,
                });
            }

            // An exchange of objects only costs nothing: there is nothing to hold.
            if (total > 0
                && !await Rewards.TryHoldTokensAsync(db, festivalId, playerId, total, now, cancellation, redemptionId: exchange.Id))
            {
                var free = await Rewards.AvailableTokensAsync(db, playerId, cancellation);
                await transaction.RollbackAsync(cancellation);
                return TypedResults.Conflict(ApiError.Of(
                    ApiErrorCode.ExchangeNotEnoughTokens, $"Nu ai destule jetoane libere: îți trebuie {total}, ai {free}."));
            }

            foreach (var prizeGrantId in prizeIds)
            {
                // True only when the object is theirs, was not handed over and is not in a duel or in another exchange.
                if (!await Rewards.TryHoldPrizeAsync(db, playerId, prizeGrantId, cancellation, redemptionId: exchange.Id))
                {
                    await transaction.RollbackAsync(cancellation);
                    return TypedResults.Conflict(ApiError.Of(
                        ApiErrorCode.ExchangePrizeUnavailable,
                        "Un obiect ales nu poate fi ridicat acum: e pus la bătaie într-un duel sau a fost deja ridicat."));
                }

                var grant = await db.PrizeGrants.AsNoTracking().SingleAsync(g => g.Id == prizeGrantId, cancellation);
                var prize = Catalog.FindPrize(grant.PrizeKey);
                exchange.Lines.Add(new ExchangeLine
                {
                    Id = Guid.NewGuid(),
                    PrizeGrantId = grant.Id,
                    Name = prize?.Name ?? grant.PrizeKey,
                    PictureKey = prize?.AssetKey,
                    Quantity = 1,
                    UnitCost = 0,
                    IsDemo = prize?.IsDemo ?? true,
                });
            }

            exchange.TotalTokens = total;
            db.Exchanges.Add(exchange);
            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            // The index "one waiting exchange per participant" caught what the check above did not.
            await transaction.RollbackAsync(cancellation);
            return TypedResults.Conflict(AlreadyWaiting());
        }

        await notifier.ExchangeChangedAsync(playerId);
        await notifier.ExchangeDeskChangedAsync(festivalId);
        return TypedResults.Ok(await ReadAsync(db, festivalId, playerId, now, cancellation));
    }

    private static async Task<Results<Ok<ExchangeResponse>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> CancelExchange(
        ExchangeDecisionRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (await CallerAsync(user, db, cancellation) is not var (playerId, festivalId))
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var outcome = await PrizeExchanges.ReleaseAsync(
            db, festivalId, request.ExchangeId, ExchangeStatus.Cancelled, now, cancellation, playerId);
        switch (outcome)
        {
            case ExchangeOutcome.NotFound:
                return TypedResults.NotFound(ApiError.Of(ApiErrorCode.ExchangeNotFound, "Schimbul nu există."));

            case ExchangeOutcome.AlreadyDecided:
                var status = await db.Exchanges.AsNoTracking()
                    .Where(e => e.Id == request.ExchangeId)
                    .Select(e => e.Status)
                    .SingleAsync(cancellation);

                // Giving up twice is the same as giving up once.
                if (status != ExchangeStatus.Cancelled)
                {
                    return TypedResults.Conflict(ApiError.Of(
                        ApiErrorCode.ExchangeAlreadyDecided,
                        status == ExchangeStatus.Confirmed
                            ? "Premiile au fost deja predate la stand."
                            : "Schimbul a fost deja închis la stand."));
                }

                break;

            default:
                await notifier.ExchangeChangedAsync(playerId);
                await notifier.ExchangeDeskChangedAsync(festivalId);
                break;
        }

        return TypedResults.Ok(await ReadAsync(db, festivalId, playerId, now, cancellation));
    }

    private static ApiError AlreadyWaiting() => ApiError.Of(
        ApiErrorCode.ExchangePending, "Ai deja un schimb care așteaptă la stand. Ridică-l sau renunță la el întâi.");

    /// <summary>The caller as a participant who still exists, or null (a session from a database that was recreated).</summary>
    private static async Task<(Guid PlayerId, Guid FestivalId)?> CallerAsync(
        ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return null;
        }

        return await db.Players.AnyAsync(player => player.Id == playerId && player.FestivalId == festivalId, cancellation)
            ? (playerId, festivalId)
            : null;
    }

    private static async Task<ExchangeResponse> ReadAsync(
        AppDbContext db, Guid festivalId, Guid playerId, DateTime now, CancellationToken cancellation)
    {
        var free = await Rewards.AvailableTokensAsync(db, playerId, cancellation);
        var held = await db.TokenHolds.Where(hold => hold.PlayerId == playerId).SumAsync(hold => (int?)hold.Amount, cancellation) ?? 0;

        var offers = await db.ExchangeOffers.AsNoTracking()
            .Where(offer => offer.FestivalId == festivalId && offer.IsActive && !offer.IsRemoved)
            .OrderBy(offer => offer.SortOrder).ThenBy(offer => offer.CostTokens).ThenBy(offer => offer.Name)
            .ToListAsync(cancellation);

        var zoneNames = await InventoryEndpoints.ZoneNamesAsync(db, festivalId, cancellation);
        var grants = await db.PrizeGrants.AsNoTracking()
            .Where(grant => grant.PlayerId == playerId && grant.PickedUpUtc == null)
            .OrderBy(grant => grant.GrantedUtc)
            .ToListAsync(cancellation);

        var pending = await db.Exchanges.AsNoTracking().Include(e => e.Lines)
            .SingleOrDefaultAsync(e => e.PlayerId == playerId && e.Status == ExchangeStatus.Pending, cancellation);
        var history = await db.Exchanges.AsNoTracking().Include(e => e.Lines)
            .Where(e => e.PlayerId == playerId && e.Status != ExchangeStatus.Pending)
            .OrderByDescending(e => e.DecidedUtc)
            .Take(HistoryShown)
            .ToListAsync(cancellation);

        return new ExchangeResponse(
            free,
            held,
            offers.Select(ToView).ToList(),
            grants.Select(grant => InventoryEndpoints.ToView(grant, zoneNames)).OfType<OwnedPrizeView>().ToList(),
            pending is null ? null : ToView(pending),
            history.Select(ToView).ToList(),
            new ExchangeLimits(ExchangeRules.MaxQuantity, ExchangeRules.MaxLines),
            now);
    }

    public static ExchangeOfferView ToView(ExchangeOffer offer) => new(
        offer.Id, offer.Name, offer.CostTokens, offer.Stock - offer.Reserved - offer.HandedOver, offer.PictureKey, offer.IsDemo);

    public static ExchangeView ToView(PrizeExchange exchange) => new(
        exchange.Id, exchange.Code, exchange.Status, exchange.TotalTokens, ToViews(exchange.Lines), exchange.CreatedUtc,
        exchange.DecidedUtc);

    /// <summary>The offers first, the cheapest first, then the objects.</summary>
    public static List<ExchangeLineView> ToViews(IEnumerable<ExchangeLine> lines) => lines
        .OrderBy(line => line.OfferId is null)
        .ThenBy(line => line.UnitCost)
        .ThenBy(line => line.Name)
        .Select(line => new ExchangeLineView(
            line.OfferId, line.PrizeGrantId, line.Name, line.PictureKey, line.Quantity, line.UnitCost, line.IsDemo))
        .ToList();
}
