using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>
/// One step of the prize ladder, as the organizer sees it. <c>Reserved</c>: pieces set aside for
/// exchanges that wait at the stand. <c>Left</c>: pieces that can still be asked for.
/// </summary>
public sealed record AdminOfferView(
    Guid Id,
    string Name,
    int CostTokens,
    int Stock,
    int Reserved,
    int HandedOver,
    int Left,
    bool IsActive,
    int SortOrder,
    string? PictureKey,
    bool IsDemo);

/// <summary>Numbers counted from the saved exchanges when read.</summary>
public sealed record ExchangeCounters(int Waiting, int HandedOver, int TokensExchanged, int TokensWaiting);

/// <summary>The limits the server enforces on an offer.</summary>
public sealed record OfferRules(int MinNameLength, int MaxNameLength, int MaxCostTokens, int MaxStock, int MaxSortOrder, int MaxOffers);

/// <summary>A handover that happened at the stand. It carries no code.</summary>
public sealed record HandoverView(Guid ExchangeId, string Nickname, AvatarLook? Avatar, int TotalTokens, int Pieces, DateTime DecidedUtc);

/// <summary>Everything the organizer's "Premii" tab shows: the ladder, the numbers and the latest handovers.</summary>
public sealed record AdminExchangeResponse(
    IReadOnlyList<AdminOfferView> Offers,
    ExchangeCounters Counters,
    IReadOnlyList<HandoverView> Recent,
    IReadOnlyList<string> PictureKeys,
    OfferRules Rules,
    DateTime ServerUtc);

/// <summary>An offer as the organizer writes it. Without <c>OfferId</c> it is a new one.</summary>
public sealed record SaveOfferRequest(
    string Name, int CostTokens, int Stock, bool IsActive, int SortOrder, string? PictureKey = null, Guid? OfferId = null);

public sealed record OfferRequest(Guid OfferId);

/// <summary>The code the stand scanned or typed.</summary>
public sealed record ExchangeLookupRequest(string Code);

/// <summary>
/// An exchange as the stand sees it after looking its code up: who it is, what they chose and what
/// it costs. <c>Status</c> says whether it still waits or was already handed over, given up or refused.
/// </summary>
public sealed record StandExchangeView(
    Guid Id,
    string Code,
    ExchangeStatus Status,
    Guid PlayerId,
    string Nickname,
    AvatarLook? Avatar,
    int TotalTokens,
    IReadOnlyList<ExchangeLineView> Lines,
    DateTime CreatedUtc,
    DateTime? DecidedUtc);

public static class ExchangeAdminEndpoints
{
    private const int RecentShown = 6;

    public static void MapAdminExchange(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin/exchange").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapGet("", GetAdminExchange).WithName("GetAdminExchange");
        admin.MapPost("/offers", SaveOffer).WithName("SaveExchangeOffer");
        admin.MapPost("/offers/remove", RemoveOffer).WithName("RemoveExchangeOffer");
        admin.MapPost("/lookup", Lookup).WithName("LookupExchange");
        admin.MapPost("/confirm", Confirm).WithName("ConfirmExchange");
        admin.MapPost("/reject", Reject).WithName("RejectExchange");
    }

    private static async Task<Results<Ok<AdminExchangeResponse>, UnauthorizedHttpResult>> GetAdminExchange(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (await FestivalAsync(user, db, cancellation) is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        return TypedResults.Ok(await ReadAsync(db, festivalId, time.GetUtcNow().UtcDateTime, cancellation));
    }

    private static async Task<Results<Ok<AdminExchangeResponse>, NotFound<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> SaveOffer(
        SaveOfferRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (await FestivalAsync(user, db, cancellation) is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var name = request.Name.Trim();
        if (name.Length is < ExchangeRules.MinNameLength or > ExchangeRules.MaxNameLength || name.Any(char.IsControl))
        {
            return Invalid($"Numele premiului are între {ExchangeRules.MinNameLength} și {ExchangeRules.MaxNameLength} de caractere.");
        }

        if (request.CostTokens is < 1 or > ExchangeRules.MaxCostTokens)
        {
            return Invalid($"Prețul e între 1 și {ExchangeRules.MaxCostTokens} de jetoane.");
        }

        if (request.Stock is < 0 or > ExchangeRules.MaxStock)
        {
            return Invalid($"Stocul e între 0 și {ExchangeRules.MaxStock} de bucăți.");
        }

        if (request.SortOrder is < 0 or > ExchangeRules.MaxSortOrder)
        {
            return Invalid($"Ordinea e un număr între 0 și {ExchangeRules.MaxSortOrder}.");
        }

        if (request.PictureKey is not null && !ExchangeRules.PictureKeys.Contains(request.PictureKey))
        {
            return Invalid("Imaginea aleasă nu e în lista de imagini.");
        }

        var now = time.GetUtcNow().UtcDateTime;

        // In a transaction, so the stock is compared with what is set aside right now, not a moment ago.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        if (request.OfferId is { } offerId)
        {
            var offer = await db.ExchangeOffers
                .SingleOrDefaultAsync(o => o.Id == offerId && o.FestivalId == festivalId && !o.IsRemoved, cancellation);
            if (offer is null)
            {
                return TypedResults.NotFound(ApiError.Of(ApiErrorCode.OfferNotFound, "Premiul nu mai e în ofertă."));
            }

            if (request.Stock < offer.Reserved + offer.HandedOver)
            {
                return Invalid(
                    $"Stocul nu poate fi sub {offer.Reserved + offer.HandedOver}: atâtea bucăți sunt deja rezervate sau predate.");
            }

            offer.Name = name;
            offer.CostTokens = request.CostTokens;
            offer.Stock = request.Stock;
            offer.IsActive = request.IsActive;
            offer.SortOrder = request.SortOrder;
            offer.PictureKey = request.PictureKey;
        }
        else
        {
            if (await db.ExchangeOffers.CountAsync(o => o.FestivalId == festivalId && !o.IsRemoved, cancellation) >= ExchangeRules.MaxOffers)
            {
                return Invalid($"Oferta are cel mult {ExchangeRules.MaxOffers} de premii.");
            }

            db.ExchangeOffers.Add(new ExchangeOffer
            {
                Id = Guid.NewGuid(),
                FestivalId = festivalId,
                Name = name,
                CostTokens = request.CostTokens,
                Stock = request.Stock,
                IsActive = request.IsActive,
                SortOrder = request.SortOrder,
                PictureKey = request.PictureKey,
                // The demo festival has only fictional prizes; the flag is the server's, never a request's.
                IsDemo = true,
                CreatedUtc = now,
            });
        }

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);
        return TypedResults.Ok(await ReadAsync(db, festivalId, now, cancellation));

        static UnprocessableEntity<ApiError> Invalid(string message) =>
            TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.OfferInvalid, message));
    }

    private static async Task<Results<Ok<AdminExchangeResponse>, NotFound<ApiError>, UnauthorizedHttpResult>> RemoveOffer(
        OfferRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (await FestivalAsync(user, db, cancellation) is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        // The row stays, hidden: exchanges that wait or were handed over still point at it.
        var removed = await db.ExchangeOffers
            .Where(offer => offer.Id == request.OfferId && offer.FestivalId == festivalId && !offer.IsRemoved)
            .ExecuteUpdateAsync(
                update => update.SetProperty(offer => offer.IsRemoved, true).SetProperty(offer => offer.IsActive, false),
                cancellation);
        if (removed != 1)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.OfferNotFound, "Premiul nu mai e în ofertă."));
        }

        return TypedResults.Ok(await ReadAsync(db, festivalId, time.GetUtcNow().UtcDateTime, cancellation));
    }

    private static async Task<Results<Ok<StandExchangeView>, NotFound<ApiError>, UnauthorizedHttpResult>> Lookup(
        ExchangeLookupRequest request, ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (await FestivalAsync(user, db, cancellation) is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        // A code of another festival gets the same answer as a code that does not exist.
        var code = PrizeExchanges.NormalizeCode(request.Code);
        var exchangeId = code is null
            ? null
            : await db.Exchanges.AsNoTracking()
                .Where(e => e.FestivalId == festivalId && e.Code == code)
                .Select(e => (Guid?)e.Id)
                .SingleOrDefaultAsync(cancellation);
        if (exchangeId is null || await StandViewAsync(db, festivalId, exchangeId.Value, cancellation) is not { } view)
        {
            return TypedResults.NotFound(UnknownCode());
        }

        return TypedResults.Ok(view);
    }

    private static async Task<Results<Ok<StandExchangeView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Confirm(
        ExchangeDecisionRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (await FestivalAsync(user, db, cancellation) is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var outcome = await PrizeExchanges.ConfirmAsync(db, festivalId, request.ExchangeId, time.GetUtcNow().UtcDateTime, cancellation);
        return await AnswerAsync(outcome, db, festivalId, request.ExchangeId, notifier, wealthChanged: true, cancellation);
    }

    private static async Task<Results<Ok<StandExchangeView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Reject(
        ExchangeDecisionRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (await FestivalAsync(user, db, cancellation) is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var outcome = await PrizeExchanges.ReleaseAsync(
            db, festivalId, request.ExchangeId, ExchangeStatus.Rejected, time.GetUtcNow().UtcDateTime, cancellation);
        return await AnswerAsync(outcome, db, festivalId, request.ExchangeId, notifier, wealthChanged: false, cancellation);
    }

    private static async Task<Results<Ok<StandExchangeView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> AnswerAsync(
        ExchangeOutcome outcome, AppDbContext db, Guid festivalId, Guid exchangeId, WorldNotifier notifier, bool wealthChanged,
        CancellationToken cancellation)
    {
        var view = outcome == ExchangeOutcome.NotFound ? null : await StandViewAsync(db, festivalId, exchangeId, cancellation);
        if (view is null)
        {
            return TypedResults.NotFound(UnknownCode());
        }

        if (outcome == ExchangeOutcome.AlreadyDecided)
        {
            // Said plainly: a code works once, and the stand must not hand a prize over twice.
            return TypedResults.Conflict(ApiError.Of(ApiErrorCode.ExchangeAlreadyDecided, view.Status switch
            {
                ExchangeStatus.Confirmed => "Cod deja folosit: premiile au fost predate.",
                ExchangeStatus.Cancelled => "Participantul a renunțat la acest schimb.",
                _ => "Schimbul a fost deja respins la stand.",
            }));
        }

        // After it is saved: the participant's screen and every stand screen change by themselves; spent tokens change the ranking.
        await notifier.ExchangeChangedAsync(view.PlayerId);
        await notifier.ExchangeDeskChangedAsync(festivalId);
        if (wealthChanged && view.TotalTokens > 0)
        {
            await notifier.LeaderboardChangedAsync(festivalId);
        }

        return TypedResults.Ok(view);
    }

    private static ApiError UnknownCode() => ApiError.Of(
        ApiErrorCode.ExchangeNotFound, "Nu există niciun schimb cu acest cod la acest festival.");

    /// <summary>The festival of the organizer's session, if it still exists.</summary>
    private static async Task<Guid?> FestivalAsync(ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation) =>
        user.FestivalId() is { } festivalId && await db.Festivals.AnyAsync(festival => festival.Id == festivalId, cancellation)
            ? festivalId
            : null;

    private static async Task<StandExchangeView?> StandViewAsync(
        AppDbContext db, Guid festivalId, Guid exchangeId, CancellationToken cancellation)
    {
        var exchange = await db.Exchanges.AsNoTracking().Include(e => e.Lines)
            .SingleOrDefaultAsync(e => e.Id == exchangeId && e.FestivalId == festivalId, cancellation);
        if (exchange is null)
        {
            return null;
        }

        var player = await db.Players.AsNoTracking().SingleAsync(p => p.Id == exchange.PlayerId, cancellation);
        return new StandExchangeView(
            exchange.Id,
            exchange.Code,
            exchange.Status,
            player.Id,
            player.Nickname,
            player.Look(),
            exchange.TotalTokens,
            ExchangeEndpoints.ToViews(exchange.Lines),
            exchange.CreatedUtc,
            exchange.DecidedUtc);
    }

    private static async Task<AdminExchangeResponse> ReadAsync(
        AppDbContext db, Guid festivalId, DateTime now, CancellationToken cancellation)
    {
        var offers = await db.ExchangeOffers.AsNoTracking()
            .Where(offer => offer.FestivalId == festivalId && !offer.IsRemoved)
            .OrderBy(offer => offer.SortOrder).ThenBy(offer => offer.CostTokens).ThenBy(offer => offer.Name)
            .ToListAsync(cancellation);

        var totals = await db.Exchanges.AsNoTracking()
            .Where(e => e.FestivalId == festivalId && (e.Status == ExchangeStatus.Pending || e.Status == ExchangeStatus.Confirmed))
            .GroupBy(e => e.Status)
            .Select(group => new { Status = group.Key, Count = group.Count(), Tokens = group.Sum(e => e.TotalTokens) })
            .ToListAsync(cancellation);
        var waiting = totals.SingleOrDefault(total => total.Status == ExchangeStatus.Pending);
        var confirmed = totals.SingleOrDefault(total => total.Status == ExchangeStatus.Confirmed);

        var recent = await db.Exchanges.AsNoTracking().Include(e => e.Lines)
            .Where(e => e.FestivalId == festivalId && e.Status == ExchangeStatus.Confirmed)
            .OrderByDescending(e => e.DecidedUtc)
            .Take(RecentShown)
            .ToListAsync(cancellation);
        var playerIds = recent.Select(e => e.PlayerId).Distinct().ToList();
        var players = await db.Players.AsNoTracking()
            .Where(player => playerIds.Contains(player.Id))
            .ToDictionaryAsync(player => player.Id, cancellation);

        return new AdminExchangeResponse(
            offers.Select(offer => new AdminOfferView(
                offer.Id,
                offer.Name,
                offer.CostTokens,
                offer.Stock,
                offer.Reserved,
                offer.HandedOver,
                offer.Stock - offer.Reserved - offer.HandedOver,
                offer.IsActive,
                offer.SortOrder,
                offer.PictureKey,
                offer.IsDemo)).ToList(),
            new ExchangeCounters(waiting?.Count ?? 0, confirmed?.Count ?? 0, confirmed?.Tokens ?? 0, waiting?.Tokens ?? 0),
            recent.Select(e => new HandoverView(
                e.Id,
                players[e.PlayerId].Nickname,
                players[e.PlayerId].Look(),
                e.TotalTokens,
                e.Lines.Sum(line => line.Quantity),
                e.DecidedUtc ?? e.CreatedUtc)).ToList(),
            ExchangeRules.PictureKeys,
            new OfferRules(
                ExchangeRules.MinNameLength,
                ExchangeRules.MaxNameLength,
                ExchangeRules.MaxCostTokens,
                ExchangeRules.MaxStock,
                ExchangeRules.MaxSortOrder,
                ExchangeRules.MaxOffers),
            now);
    }
}
