using System.Security.Claims;
using System.Text.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Duels;

public sealed record DuelPlayerView(Guid Id, string Nickname, AvatarLook? Avatar);

/// <summary>An object put at stake. <c>PrizeId</c> is the object's id in its owner's inventory.</summary>
public sealed record DuelStakeObjectView(Guid PrizeId, string PrizeKey, string Name, string Sponsor, string AssetKey, bool IsDemo);

/// <summary>What one player risks in a duel: tokens and objects of their own. Both may be empty (a friendly duel).</summary>
public sealed record DuelStakeView(int Tokens, IReadOnlyList<DuelStakeObjectView> Objects);

/// <summary>One player of a duel: who they are, what they risk and how far they got.</summary>
public sealed record DuelSideView(DuelPlayerView Player, DuelStakeView Stake, int Answered, int Mistakes, bool IsOut);

/// <summary>
/// The question the caller has to answer now. It never says which option is right.
/// <c>MsLeft</c> is counted by the server at the moment of the response.
/// </summary>
public sealed record DuelQuestionView(int Index, string Text, IReadOnlyList<string> Options, int MsLeft, int MsTotal);

/// <summary>
/// A question both players are done with (or any question the caller got, once the duel is over),
/// with the right option and what the caller chose (null: the time ran out).
/// </summary>
public sealed record DuelReviewView(int Index, string Text, IReadOnlyList<string> Options, int CorrectIndex, int? MyChoice);

/// <summary>How a finished duel ended for the caller.</summary>
public enum DuelOutcome
{
    Won,
    Lost,
    Draw,
}

/// <summary>
/// A duel as one of its two players sees it. <c>Question</c> is set while the caller has a question
/// open; <c>NextQuestionInMs</c> while their next one has not opened yet; <c>WaitingForOpponent</c>
/// when the caller is through all the questions and the other player is still answering.
/// </summary>
public sealed record DuelView(
    Guid Id,
    DuelStatus Status,
    bool IAmChallenger,
    DuelSideView Me,
    DuelSideView Opponent,
    int MaxMistakes,
    int QuestionCount,
    DuelQuestionView? Question,
    int? NextQuestionInMs,
    bool WaitingForOpponent,
    int? ExpiresInMs,
    DuelOutcome? Outcome,
    IReadOnlyList<DuelReviewView> Review,
    DateTime CreatedUtc,
    DateTime? FinishedUtc);

/// <summary>The duel the caller is in, or the last one that ended a short while ago, or null.</summary>
public sealed record CurrentDuelResponse(DuelView? Duel);

public sealed record DuelOptionsRequest(Guid OpponentId);

/// <summary>What a player could put at stake right now: free tokens and objects that are not locked or handed over.</summary>
public sealed record DuelStakeChoices(int FreeTokens, IReadOnlyList<DuelStakeObjectView> Objects);

/// <summary>
/// Everything the challenge sheet needs. <c>Blocked</c> is set when no challenge can be sent now
/// (one of the two is already in a duel, or the organizer has too few questions), with the reason to show.
/// </summary>
public sealed record DuelOptionsResponse(
    ApiErrorCode? Blocked,
    string? BlockedMessage,
    DuelPlayerView Opponent,
    DuelStakeChoices Mine,
    DuelStakeChoices Theirs,
    int MaxTokens,
    int MaxObjects);

/// <summary>
/// A challenge: what the challenger puts up and what they ask the other player to put up.
/// Ids only: the server decides what every object is and whose it is.
/// </summary>
public sealed record ChallengeRequest(
    Guid OpponentId, int MyTokens, IReadOnlyList<Guid> MyPrizeIds, int TheirTokens, IReadOnlyList<Guid> TheirPrizeIds);

public sealed record DuelRequest(Guid DuelId);

public sealed record DuelAnswerRequest(Guid DuelId, int QuestionIndex, int OptionIndex);

/// <summary>Whether the caller's own answer was right. <c>TimedOut</c>: the time had run out, so it counted as a mistake.</summary>
public sealed record DuelAnswerResponse(bool Correct, bool TimedOut, DuelView Duel);

public static class DuelEndpoints
{
    public static void MapDuels(this IEndpointRouteBuilder app)
    {
        DuelSeed.Apply(app.ServiceProvider);

        app.MapGet("/api/duels/current", GetCurrent).WithName("GetCurrentDuel").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/options", GetOptions).WithName("GetDuelOptions").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/challenge", Challenge).WithName("ChallengeToDuel").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/accept", Accept).WithName("AcceptDuel").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/decline", Decline).WithName("DeclineDuel").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/cancel", Cancel).WithName("CancelDuel").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/forfeit", Forfeit).WithName("ForfeitDuel").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/duels/answer", Answer).WithName("AnswerDuelQuestion").RequireAuthorization(AuthNames.PlayerPolicy);

        app.MapAdminQuestions();
    }

    private static ApiError NotFoundError => ApiError.Of(ApiErrorCode.DuelNotFound, "Duelul nu există.");

    private static async Task<Results<Ok<CurrentDuelResponse>, UnauthorizedHttpResult>> GetCurrent(
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        await RefreshAsync(db, [playerId], now, settings, notifier, festivalId, cancellation);

        var table = await DuelEngine.LoadOpenAsync(db, playerId, tracked: false, cancellation)
            ?? await LoadRecentAsync(db, playerId, now, settings, cancellation);
        return TypedResults.Ok(new CurrentDuelResponse(
            table is null ? null : await ViewAsync(db, table, playerId, now, settings, cancellation)));
    }

    private static async Task<Results<Ok<DuelOptionsResponse>, NotFound<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> GetOptions(
        DuelOptionsRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (request.OpponentId == playerId)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.DuelInvalid, "Nu te poți provoca singur."));
        }

        var opponent = await db.Players.AsNoTracking()
            .SingleOrDefaultAsync(p => p.Id == request.OpponentId && p.FestivalId == festivalId, cancellation);
        if (opponent is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.PlayerNotFound, "Participantul nu există."));
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        await RefreshAsync(db, [playerId, opponent.Id], now, settings, notifier, festivalId, cancellation);

        var blocked = await BlockedAsync(db, festivalId, playerId, opponent.Id, cancellation);
        return TypedResults.Ok(new DuelOptionsResponse(
            blocked?.Code,
            blocked?.Message,
            new DuelPlayerView(opponent.Id, opponent.Nickname, opponent.Look()),
            await ChoicesAsync(db, playerId, cancellation),
            await ChoicesAsync(db, opponent.Id, cancellation),
            DuelSettings.MaxStakeTokens,
            DuelSettings.MaxStakeObjects));
    }

    private static async Task<Results<Ok<DuelView>, NotFound<ApiError>, Conflict<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Challenge(
        ChallengeRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (Invalid(request, playerId) is { } invalid)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.DuelInvalid, invalid));
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        if (!await db.Players.AnyAsync(p => p.Id == request.OpponentId && p.FestivalId == festivalId, cancellation))
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.PlayerNotFound, "Participantul nu există."));
        }

        await RefreshAsync(db, [playerId, request.OpponentId], now, settings, notifier, festivalId, cancellation);

        DuelTable table;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            if (await BlockedAsync(db, festivalId, playerId, request.OpponentId, cancellation) is { } blocked)
            {
                return TypedResults.Conflict(blocked);
            }

            var duel = new Duel
            {
                Id = Guid.NewGuid(),
                FestivalId = festivalId,
                ChallengerId = playerId,
                OpponentId = request.OpponentId,
                ChallengerTokens = request.MyTokens,
                OpponentTokens = request.TheirTokens,
                Status = DuelStatus.Pending,
                CreatedUtc = now,
                QuestionIdsJson = "[]",
            };
            table = new DuelTable(duel, NewSeat(duel.Id, playerId), NewSeat(duel.Id, request.OpponentId));
            db.Duels.Add(duel);
            db.DuelSeats.AddRange(table.Seats);

            // The other player's side is only looked at now; it is locked when they accept.
            if (request.TheirTokens > 0 && await Rewards.AvailableTokensAsync(db, request.OpponentId, cancellation) < request.TheirTokens)
            {
                return TypedResults.Conflict(ApiError.Of(
                    ApiErrorCode.StakeUnavailable, "Celălalt participant nu are atâtea jetoane libere."));
            }

            var theirs = await FreeObjectsAsync(db, request.OpponentId, request.TheirPrizeIds, cancellation);
            var mine = await FreeObjectsAsync(db, playerId, request.MyPrizeIds, cancellation);
            if (theirs is null || mine is null)
            {
                return TypedResults.Conflict(ApiError.Of(
                    ApiErrorCode.StakeUnavailable, "Un obiect ales nu mai poate fi pus în joc."));
            }

            db.DuelStakeItems.AddRange(mine.Concat(theirs).Select(grant => new DuelStakeItem
            {
                Id = Guid.NewGuid(),
                DuelId = duel.Id,
                PlayerId = grant.PlayerId,
                PrizeGrantId = grant.Id,
                PrizeKey = grant.PrizeKey,
            }));

            // The challenger's side is locked now. Anything that cannot be locked leaves the whole challenge undone.
            if (!await LockSideAsync(db, duel, playerId, request.MyPrizeIds, now, cancellation))
            {
                return TypedResults.Conflict(ApiError.Of(
                    ApiErrorCode.StakeUnavailable, "Nu mai ai liber tot ce ai vrut să pui în joc."));
            }

            try
            {
                await db.SaveChangesAsync(cancellation);
            }
            catch (DbUpdateException exception) when (exception.IsUniqueViolation())
            {
                // The index of open seats spoke: one of the two got into another duel meanwhile.
                return TypedResults.Conflict(ApiError.Of(ApiErrorCode.AlreadyInDuel, "Unul dintre voi a intrat deja într-un duel."));
            }

            await transaction.CommitAsync(cancellation);
        }

        await notifier.DuelsChangedAsync(table.PlayerIds);
        return TypedResults.Ok(await ViewAsync(db, table, playerId, now, settings, cancellation));
    }

    private static async Task<Results<Ok<DuelView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Accept(
        DuelRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        await RefreshAsync(db, [playerId], now, settings, notifier, festivalId, cancellation);

        DuelTable? table;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            table = await DuelEngine.LoadAsync(db, request.DuelId, tracked: true, cancellation);
            if (table is null || !table.Has(playerId))
            {
                return TypedResults.NotFound(NotFoundError);
            }

            var duel = table.Duel;
            if (duel.OpponentId != playerId)
            {
                return TypedResults.Conflict(ApiError.Of(ApiErrorCode.DuelClosed, "Doar cel provocat poate accepta."));
            }

            // A repeated request finds the duel already running.
            if (duel.Status != DuelStatus.Active)
            {
                if (duel.Status != DuelStatus.Pending || now > duel.CreatedUtc + settings.PendingLifetime)
                {
                    return TypedResults.Conflict(ApiError.Of(ApiErrorCode.DuelClosed, "Provocarea nu mai este valabilă."));
                }

                var questionIds = await DuelEngine.DrawQuestionsAsync(db, festivalId, cancellation);
                if (questionIds.Count < DuelSettings.MinQuestions)
                {
                    return TypedResults.Conflict(ApiError.Of(
                        ApiErrorCode.NotEnoughQuestions, "Organizatorul nu are destule întrebări active pentru un duel."));
                }

                var staked = await db.DuelStakeItems.AsNoTracking()
                    .Where(item => item.DuelId == duel.Id && item.PlayerId == playerId)
                    .Select(item => item.PrizeGrantId)
                    .ToListAsync(cancellation);

                // Both stakes are locked from here on, or none: a refusal leaves the transaction undone.
                if (!await LockSideAsync(db, duel, playerId, staked, now, cancellation))
                {
                    return TypedResults.Conflict(ApiError.Of(
                        ApiErrorCode.StakeUnavailable, "Nu mai ai liber tot ce ți s-a cerut să pui în joc."));
                }

                duel.Status = DuelStatus.Active;
                duel.StartedUtc = now;
                duel.QuestionIdsJson = JsonSerializer.Serialize(questionIds);
                duel.QuestionCount = questionIds.Count;
                foreach (var seat in table.Seats)
                {
                    seat.ClockUtc = now + settings.GetReady;
                }

                await db.SaveChangesAsync(cancellation);
                await transaction.CommitAsync(cancellation);
                await notifier.DuelsChangedAsync(table.PlayerIds);
            }
        }

        return TypedResults.Ok(await ViewAsync(db, table, playerId, now, settings, cancellation));
    }

    private static Task<Results<Ok<DuelView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Decline(
        DuelRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation) =>
        CloseAsync(request, user, db, time, configuration, notifier, DuelStatus.Declined, cancellation);

    private static Task<Results<Ok<DuelView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Cancel(
        DuelRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation) =>
        CloseAsync(request, user, db, time, configuration, notifier, DuelStatus.Cancelled, cancellation);

    /// <summary>The challenged player refuses, or the challenger withdraws: only while nobody accepted.</summary>
    private static async Task<Results<Ok<DuelView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> CloseAsync(
        DuelRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        DuelStatus closedAs,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        await RefreshAsync(db, [playerId], now, settings, notifier, festivalId, cancellation);

        DuelTable? table;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            table = await DuelEngine.LoadAsync(db, request.DuelId, tracked: true, cancellation);
            if (table is null || !table.Has(playerId))
            {
                return TypedResults.NotFound(NotFoundError);
            }

            var duel = table.Duel;
            var mayClose = closedAs == DuelStatus.Declined ? duel.OpponentId == playerId : duel.ChallengerId == playerId;

            // A repeated request finds it already closed the same way.
            if (duel.Status != closedAs || !mayClose)
            {
                if (duel.Status != DuelStatus.Pending || !mayClose)
                {
                    return TypedResults.Conflict(ApiError.Of(ApiErrorCode.DuelClosed, "Provocarea nu mai poate fi retrasă sau refuzată."));
                }

                await DuelEngine.CloseUnplayedAsync(db, table, closedAs, now, cancellation);
                await db.SaveChangesAsync(cancellation);
                await transaction.CommitAsync(cancellation);
                await notifier.DuelsChangedAsync(table.PlayerIds);
            }
        }

        return TypedResults.Ok(await ViewAsync(db, table, playerId, now, settings, cancellation));
    }

    /// <summary>Gives up a duel that is being played: the other player wins.</summary>
    private static async Task<Results<Ok<DuelView>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Forfeit(
        DuelRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        var notices = new DuelNotices();
        DuelTable? table;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            table = await DuelEngine.LoadAsync(db, request.DuelId, tracked: true, cancellation);
            if (table is null || !table.Has(playerId))
            {
                return TypedResults.NotFound(NotFoundError);
            }

            var changed = await DuelEngine.AdvanceAsync(db, table, now, settings, cancellation);
            var refused = table.Duel.Status is not (DuelStatus.Active or DuelStatus.Finished);
            if (table.Duel.Status == DuelStatus.Active)
            {
                var seat = table.SeatOf(playerId);
                seat.OutUtc = now;
                seat.GaveUp = true;
                changed |= await DuelEngine.SettleIfOverAsync(db, table, now, cancellation);
            }

            if (changed)
            {
                notices.Add(table);
            }

            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
            await notices.SendAsync(notifier, festivalId);
            if (refused)
            {
                return TypedResults.Conflict(ApiError.Of(ApiErrorCode.DuelClosed, "Duelul nu este în desfășurare."));
            }
        }

        return TypedResults.Ok(await ViewAsync(db, table, playerId, now, settings, cancellation));
    }

    private static async Task<Results<Ok<DuelAnswerResponse>, NotFound<ApiError>, Conflict<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Answer(
        DuelAnswerRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IConfiguration configuration,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (request.OptionIndex is < 0 or > 3 || request.QuestionIndex < 0)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.AnswerInvalid, "Răspunsul trebuie să fie una dintre cele patru variante."));
        }

        var now = time.GetUtcNow().UtcDateTime;
        var settings = DuelSettings.From(configuration);
        var notices = new DuelNotices();
        DuelTable? table;
        DuelAnswer? answer;
        ApiError? refusal = null;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            table = await DuelEngine.LoadAsync(db, request.DuelId, tracked: true, cancellation);
            if (table is null || !table.Has(playerId))
            {
                return TypedResults.NotFound(NotFoundError);
            }

            // First what time did: an answer that comes after its question ran out finds the mistake already counted.
            var changed = await DuelEngine.AdvanceAsync(db, table, now, settings, cancellation);
            var seat = table.SeatOf(playerId);

            // One answer per question, the first one. A repeated request gets it back, whatever it sends now.
            answer = db.DuelAnswers.Local.SingleOrDefault(
                    a => a.DuelId == table.Duel.Id && a.PlayerId == playerId && a.QuestionIndex == request.QuestionIndex)
                ?? await db.DuelAnswers.SingleOrDefaultAsync(
                    a => a.DuelId == table.Duel.Id && a.PlayerId == playerId && a.QuestionIndex == request.QuestionIndex, cancellation);
            if (answer is null)
            {
                if (table.Duel.Status != DuelStatus.Active)
                {
                    refusal = ApiError.Of(ApiErrorCode.DuelClosed, "Duelul nu este în desfășurare.");
                }
                else if (!DuelEngine.IsPlaying(table.Duel, seat) || request.QuestionIndex != seat.Answered || now < seat.ClockUtc)
                {
                    // Questions are answered in order, each only after it opened.
                    refusal = ApiError.Of(ApiErrorCode.QuestionNotOpen, "Întrebarea aceasta nu este deschisă pentru tine acum.");
                }
                else
                {
                    var questionId = DuelEngine.QuestionIds(table.Duel)[seat.Answered];
                    var question = await db.QuizQuestions.AsNoTracking().SingleAsync(q => q.Id == questionId, cancellation);
                    answer = new DuelAnswer
                    {
                        Id = Guid.NewGuid(),
                        DuelId = table.Duel.Id,
                        PlayerId = playerId,
                        QuestionIndex = seat.Answered,
                        QuestionId = questionId,
                        ChosenIndex = request.OptionIndex,
                        IsCorrect = request.OptionIndex == question.CorrectIndex,
                        AnsweredUtc = now,
                    };
                    db.DuelAnswers.Add(answer);
                    DuelEngine.Count(seat, answer.IsCorrect, now, settings);
                    await DuelEngine.SettleIfOverAsync(db, table, now, cancellation);
                    changed = true;
                }
            }

            if (changed)
            {
                notices.Add(table);
            }

            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
        }

        await notices.SendAsync(notifier, festivalId);
        if (refusal is not null || answer is null)
        {
            return TypedResults.Conflict(refusal!);
        }

        return TypedResults.Ok(new DuelAnswerResponse(
            answer.IsCorrect,
            answer.ChosenIndex is null,
            await ViewAsync(db, table, playerId, now, settings, cancellation)));
    }

    // ── helpers ──────────────────────────────────────────────────────────────────────────────

    private static DuelSeat NewSeat(Guid duelId, Guid playerId) =>
        new() { Id = Guid.NewGuid(), DuelId = duelId, PlayerId = playerId, IsOpen = true };

    private static string? Invalid(ChallengeRequest request, Guid playerId)
    {
        if (request.OpponentId == playerId)
        {
            return "Nu te poți provoca singur.";
        }

        if (request.MyTokens is < 0 or > DuelSettings.MaxStakeTokens || request.TheirTokens is < 0 or > DuelSettings.MaxStakeTokens)
        {
            return $"Miza în jetoane este între 0 și {DuelSettings.MaxStakeTokens}.";
        }

        if (request.MyPrizeIds.Count > DuelSettings.MaxStakeObjects || request.TheirPrizeIds.Count > DuelSettings.MaxStakeObjects)
        {
            return $"Cel mult {DuelSettings.MaxStakeObjects} obiecte de fiecare parte.";
        }

        var all = request.MyPrizeIds.Concat(request.TheirPrizeIds).ToList();
        return all.Distinct().Count() != all.Count ? "Același obiect apare de două ori." : null;
    }

    private static async Task RefreshAsync(
        AppDbContext db, Guid[] playerIds, DateTime now, DuelSettings settings, WorldNotifier notifier, Guid festivalId,
        CancellationToken cancellation)
    {
        var notices = new DuelNotices();
        await DuelEngine.RefreshAsync(db, playerIds, now, settings, notices, cancellation);
        await notices.SendAsync(notifier, festivalId);

        // What the refresh tracked must not be mistaken for fresh rows by the transaction that follows.
        db.ChangeTracker.Clear();
    }

    /// <summary>Why no duel can start between these two right now, or null.</summary>
    private static async Task<ApiError?> BlockedAsync(
        AppDbContext db, Guid festivalId, Guid playerId, Guid opponentId, CancellationToken cancellation)
    {
        var busy = await db.DuelSeats.AsNoTracking()
            .Where(seat => seat.IsOpen && (seat.PlayerId == playerId || seat.PlayerId == opponentId))
            .Select(seat => seat.PlayerId)
            .ToListAsync(cancellation);
        if (busy.Contains(playerId))
        {
            return ApiError.Of(ApiErrorCode.AlreadyInDuel, "Ești deja într-un duel. Termină-l sau retrage provocarea.");
        }

        if (busy.Contains(opponentId))
        {
            return ApiError.Of(ApiErrorCode.OpponentBusy, "Participantul este deja într-un duel.");
        }

        return await DuelEngine.ActiveQuestionCountAsync(db, festivalId, cancellation) < DuelSettings.MinQuestions
            ? ApiError.Of(ApiErrorCode.NotEnoughQuestions, "Organizatorul nu are destule întrebări active pentru un duel.")
            : null;
    }

    /// <summary>The objects with these ids, if every one is this player's, not handed over and not locked; otherwise null.</summary>
    private static async Task<List<PrizeGrant>?> FreeObjectsAsync(
        AppDbContext db, Guid playerId, IReadOnlyList<Guid> prizeIds, CancellationToken cancellation)
    {
        if (prizeIds.Count == 0)
        {
            return [];
        }

        var grants = await db.PrizeGrants.AsNoTracking()
            .Where(grant => prizeIds.Contains(grant.Id) && grant.PlayerId == playerId && grant.PickedUpUtc == null
                && grant.HeldByDuelId == null && grant.HeldByRedemptionId == null)
            .ToListAsync(cancellation);
        return grants.Count == prizeIds.Count ? grants : null;
    }

    /// <summary>Locks one player's stake for a duel: their tokens and their objects. False as soon as one part cannot be locked.</summary>
    private static async Task<bool> LockSideAsync(
        AppDbContext db, Duel duel, Guid playerId, IReadOnlyList<Guid> prizeIds, DateTime now, CancellationToken cancellation)
    {
        var tokens = duel.TokensOf(playerId);
        if (tokens > 0 && !await Rewards.TryHoldTokensAsync(db, duel.FestivalId, playerId, tokens, now, cancellation, duelId: duel.Id))
        {
            return false;
        }

        foreach (var prizeId in prizeIds)
        {
            if (!await Rewards.TryHoldPrizeAsync(db, playerId, prizeId, cancellation, duelId: duel.Id))
            {
                return false;
            }
        }

        return true;
    }

    private static async Task<DuelStakeChoices> ChoicesAsync(AppDbContext db, Guid playerId, CancellationToken cancellation)
    {
        var grants = await db.PrizeGrants.AsNoTracking()
            .Where(grant => grant.PlayerId == playerId && grant.PickedUpUtc == null
                && grant.HeldByDuelId == null && grant.HeldByRedemptionId == null)
            .OrderBy(grant => grant.GrantedUtc)
            .ToListAsync(cancellation);
        return new DuelStakeChoices(
            Math.Max(0, await Rewards.AvailableTokensAsync(db, playerId, cancellation)),
            [.. grants.Select(grant => ToObjectView(grant.Id, grant.PrizeKey))]);
    }

    private static DuelStakeObjectView ToObjectView(Guid prizeId, string prizeKey) =>
        Catalog.FindPrize(prizeKey) is { } prize
            ? new DuelStakeObjectView(prizeId, prize.Key, prize.Name, prize.Sponsor, prize.AssetKey, prize.IsDemo)
            : new DuelStakeObjectView(prizeId, prizeKey, prizeKey, string.Empty, prizeKey, IsDemo: true);

    /// <summary>The duel of this player that ended most recently, if that was a short while ago: enough to show how it ended.</summary>
    private static async Task<DuelTable?> LoadRecentAsync(
        AppDbContext db, Guid playerId, DateTime now, DuelSettings settings, CancellationToken cancellation)
    {
        var since = now - settings.RecentWindow;
        var duelId = await db.Duels.AsNoTracking()
            .Where(duel => (duel.ChallengerId == playerId || duel.OpponentId == playerId) && duel.FinishedUtc != null && duel.FinishedUtc >= since)
            .OrderByDescending(duel => duel.FinishedUtc)
            .Select(duel => (Guid?)duel.Id)
            .FirstOrDefaultAsync(cancellation);
        return duelId is null ? null : await DuelEngine.LoadAsync(db, duelId.Value, tracked: false, cancellation);
    }

    /// <summary>
    /// The duel as this player may see it. The right option of a question is included only once both
    /// players are done with that question, or the duel is over; the other player's choices never are.
    /// </summary>
    public static async Task<DuelView> ViewAsync(
        AppDbContext db, DuelTable table, Guid viewerId, DateTime now, DuelSettings settings, CancellationToken cancellation)
    {
        var duel = table.Duel;
        var players = await db.Players.AsNoTracking()
            .Where(p => p.Id == duel.ChallengerId || p.Id == duel.OpponentId)
            .ToListAsync(cancellation);
        var stakes = await db.DuelStakeItems.AsNoTracking()
            .Where(item => item.DuelId == duel.Id)
            .OrderBy(item => item.PrizeKey)
            .ToListAsync(cancellation);

        DuelSideView Side(DuelSeat seat)
        {
            var player = players.Single(p => p.Id == seat.PlayerId);
            return new DuelSideView(
                new DuelPlayerView(player.Id, player.Nickname, player.Look()),
                new DuelStakeView(
                    duel.TokensOf(player.Id),
                    [.. stakes.Where(item => item.PlayerId == player.Id).Select(item => ToObjectView(item.PrizeGrantId, item.PrizeKey))]),
                seat.Answered,
                seat.Mistakes,
                seat.OutUtc is not null);
        }

        var mine = table.SeatOf(viewerId);
        var theirs = table.OtherSeat(viewerId);
        var questionIds = DuelEngine.QuestionIds(duel);

        DuelQuestionView? question = null;
        int? nextQuestionInMs = null;
        if (DuelEngine.IsPlaying(duel, mine))
        {
            var clock = mine.ClockUtc!.Value;
            if (now < clock)
            {
                nextQuestionInMs = Milliseconds(clock - now);
            }
            else
            {
                var current = await db.QuizQuestions.AsNoTracking().SingleAsync(q => q.Id == questionIds[mine.Answered], cancellation);
                question = new DuelQuestionView(
                    mine.Answered,
                    current.Text,
                    current.Options(),
                    Math.Max(0, Milliseconds(DuelEngine.Deadline(mine, settings) - now)),
                    Milliseconds(settings.QuestionTime));
            }
        }

        var revealed = duel.Status switch
        {
            DuelStatus.Finished => mine.Answered,
            DuelStatus.Active => Math.Min(mine.Answered, theirs.Answered),
            _ => 0,
        };
        var review = new List<DuelReviewView>();
        if (revealed > 0)
        {
            var answers = await db.DuelAnswers.AsNoTracking()
                .Where(answer => answer.DuelId == duel.Id && answer.PlayerId == viewerId && answer.QuestionIndex < revealed)
                .OrderBy(answer => answer.QuestionIndex)
                .ToListAsync(cancellation);
            var askedIds = answers.Select(answer => answer.QuestionId).ToList();
            var questions = await db.QuizQuestions.AsNoTracking()
                .Where(q => askedIds.Contains(q.Id))
                .ToDictionaryAsync(q => q.Id, cancellation);
            review.AddRange(answers.Select(answer =>
            {
                var asked = questions[answer.QuestionId];
                return new DuelReviewView(answer.QuestionIndex, asked.Text, asked.Options(), asked.CorrectIndex, answer.ChosenIndex);
            }));
        }

        DuelOutcome? outcome = duel.Status != DuelStatus.Finished
            ? null
            : duel.WinnerId is null ? DuelOutcome.Draw : duel.WinnerId == viewerId ? DuelOutcome.Won : DuelOutcome.Lost;

        return new DuelView(
            duel.Id,
            duel.Status,
            duel.ChallengerId == viewerId,
            Side(mine),
            Side(theirs),
            DuelSettings.MaxMistakes,
            duel.QuestionCount,
            question,
            nextQuestionInMs,
            duel.Status == DuelStatus.Active && mine.OutUtc is null && mine.Answered >= duel.QuestionCount,
            duel.Status == DuelStatus.Pending ? Math.Max(0, Milliseconds(duel.CreatedUtc + settings.PendingLifetime - now)) : null,
            outcome,
            review,
            duel.CreatedUtc,
            duel.FinishedUtc);
    }

    private static int Milliseconds(TimeSpan span) => (int)Math.Ceiling(span.TotalMilliseconds);
}
