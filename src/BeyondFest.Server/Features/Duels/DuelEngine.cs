using System.Text.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Duels;

/// <summary>A duel with its two seats, loaded together.</summary>
public sealed record DuelTable(Duel Duel, DuelSeat Challenger, DuelSeat Opponent)
{
    public IReadOnlyList<DuelSeat> Seats => [Challenger, Opponent];

    public Guid[] PlayerIds => [Duel.ChallengerId, Duel.OpponentId];

    public bool Has(Guid playerId) => playerId == Duel.ChallengerId || playerId == Duel.OpponentId;

    public DuelSeat SeatOf(Guid playerId) => playerId == Duel.ChallengerId ? Challenger : Opponent;

    public DuelSeat OtherSeat(Guid playerId) => playerId == Duel.ChallengerId ? Opponent : Challenger;
}

/// <summary>Who has to be told after the request is saved. Nothing is sent before the commit.</summary>
public sealed class DuelNotices
{
    private readonly HashSet<Guid> _players = [];
    private bool _leaderboard;

    public void Add(DuelTable table)
    {
        _players.UnionWith(table.PlayerIds);

        // Tokens moved only if somebody won; a refresh too many costs nothing.
        _leaderboard |= table.Duel is { Status: DuelStatus.Finished, WinnerId: not null };
    }

    public async Task SendAsync(WorldNotifier notifier, Guid festivalId)
    {
        if (_players.Count > 0)
        {
            await notifier.DuelsChangedAsync([.. _players]);
        }

        if (_leaderboard)
        {
            await notifier.LeaderboardChangedAsync(festivalId);
        }
    }
}

/// <summary>
/// The rules of a duel, in one place. Every method that changes something expects to run inside the
/// caller's transaction, on tracked rows read inside that transaction: the write lock is what makes
/// "once" true when two requests arrive together.
/// </summary>
public static class DuelEngine
{
    public static IReadOnlyList<Guid> QuestionIds(Duel duel) =>
        JsonSerializer.Deserialize<List<Guid>>(duel.QuestionIdsJson) ?? [];

    public static async Task<DuelTable?> LoadAsync(AppDbContext db, Guid duelId, bool tracked, CancellationToken cancellation)
    {
        var duels = tracked ? db.Duels : db.Duels.AsNoTracking();
        var duel = await duels.SingleOrDefaultAsync(d => d.Id == duelId, cancellation);
        if (duel is null)
        {
            return null;
        }

        var seats = await (tracked ? db.DuelSeats : db.DuelSeats.AsNoTracking())
            .Where(seat => seat.DuelId == duelId)
            .ToListAsync(cancellation);
        return new DuelTable(
            duel,
            seats.Single(seat => seat.PlayerId == duel.ChallengerId),
            seats.Single(seat => seat.PlayerId == duel.OpponentId));
    }

    /// <summary>The duel the player is in right now (pending or being played), or null.</summary>
    public static async Task<DuelTable?> LoadOpenAsync(AppDbContext db, Guid playerId, bool tracked, CancellationToken cancellation)
    {
        var duelId = await db.DuelSeats.AsNoTracking()
            .Where(seat => seat.PlayerId == playerId && seat.IsOpen)
            .Select(seat => (Guid?)seat.DuelId)
            .SingleOrDefaultAsync(cancellation);
        return duelId is null ? null : await LoadAsync(db, duelId.Value, tracked, cancellation);
    }

    /// <summary>Still answering: not out and with questions left.</summary>
    public static bool IsPlaying(Duel duel, DuelSeat seat) =>
        duel.Status == DuelStatus.Active && seat.OutUtc is null && seat.Answered < duel.QuestionCount;

    public static DateTime Deadline(DuelSeat seat, DuelSettings settings) => seat.ClockUtc!.Value + settings.QuestionTime;

    private static bool IsOverdue(Duel duel, DuelSeat seat, DateTime now, DuelSettings settings) =>
        IsPlaying(duel, seat) && now > Deadline(seat, settings) + settings.Grace;

    /// <summary>True when time alone has changed the duel (a challenge expired, a question ran out) and nobody wrote it down yet.</summary>
    public static bool IsStale(DuelTable table, DateTime now, DuelSettings settings) => table.Duel.Status switch
    {
        DuelStatus.Pending => now > table.Duel.CreatedUtc + settings.PendingLifetime,
        DuelStatus.Active => table.Seats.Any(seat => IsOverdue(table.Duel, seat, now, settings)),
        _ => false,
    };

    /// <summary>
    /// Writes down what time did: expires an unanswered challenge, counts every question a player
    /// let run out as a mistake, and ends the duel if that decides it. Returns true when anything changed.
    /// </summary>
    public static async Task<bool> AdvanceAsync(
        AppDbContext db, DuelTable table, DateTime now, DuelSettings settings, CancellationToken cancellation)
    {
        var duel = table.Duel;
        if (duel.Status == DuelStatus.Pending)
        {
            if (now <= duel.CreatedUtc + settings.PendingLifetime)
            {
                return false;
            }

            await CloseUnplayedAsync(db, table, DuelStatus.Expired, now, cancellation);
            return true;
        }

        if (duel.Status != DuelStatus.Active)
        {
            return false;
        }

        var changed = false;
        var questionIds = QuestionIds(duel);

        // In the order things happened: the first player to run out of mistakes ends the duel there.
        while (table.Seats.Where(seat => IsOverdue(duel, seat, now, settings)).MinBy(seat => Deadline(seat, settings)) is { } late)
        {
            var deadline = Deadline(late, settings);
            RecordTimeout(db, duel, late, questionIds, deadline, settings);
            changed = true;
            if (late.OutUtc is null)
            {
                continue;
            }

            // Both let their last allowed mistake run out at the very same moment: nobody won.
            var other = table.OtherSeat(late.PlayerId);
            if (IsOverdue(duel, other, now, settings) && Deadline(other, settings) == deadline
                && other.Mistakes == DuelSettings.MaxMistakes - 1)
            {
                RecordTimeout(db, duel, other, questionIds, deadline, settings);
            }

            break;
        }

        return await SettleIfOverAsync(db, table, now, cancellation) || changed;
    }

    private static void RecordTimeout(
        AppDbContext db, Duel duel, DuelSeat seat, IReadOnlyList<Guid> questionIds, DateTime deadline, DuelSettings settings)
    {
        db.DuelAnswers.Add(new DuelAnswer
        {
            Id = Guid.NewGuid(),
            DuelId = duel.Id,
            PlayerId = seat.PlayerId,
            QuestionIndex = seat.Answered,
            QuestionId = questionIds[seat.Answered],
            ChosenIndex = null,
            IsCorrect = false,
            AnsweredUtc = deadline,
        });
        Count(seat, correct: false, deadline, settings);
    }

    /// <summary>Moves a seat past its current question. The next clock starts after the pause.</summary>
    public static void Count(DuelSeat seat, bool correct, DateTime moment, DuelSettings settings)
    {
        seat.Answered++;
        if (!correct)
        {
            seat.Mistakes++;
        }

        if (seat.Mistakes >= DuelSettings.MaxMistakes)
        {
            seat.OutUtc = moment;
        }
        else
        {
            seat.ClockUtc = moment + settings.Pause;
        }
    }

    /// <summary>
    /// Who won, if the duel is decided: the winner's id, or <see cref="Guid.Empty"/> for a draw.
    /// Null while it is still being played.
    /// </summary>
    public static Guid? Decide(DuelTable table)
    {
        var (first, second) = (table.Challenger, table.Opponent);
        if (first.OutUtc is not null && second.OutUtc is not null)
        {
            return first.OutUtc == second.OutUtc ? Guid.Empty : first.OutUtc < second.OutUtc ? second.PlayerId : first.PlayerId;
        }

        if (first.OutUtc is not null)
        {
            return second.PlayerId;
        }

        if (second.OutUtc is not null)
        {
            return first.PlayerId;
        }

        // The questions ran out for both: fewer mistakes wins.
        if (first.Answered >= table.Duel.QuestionCount && second.Answered >= table.Duel.QuestionCount)
        {
            return first.Mistakes == second.Mistakes ? Guid.Empty : first.Mistakes < second.Mistakes ? first.PlayerId : second.PlayerId;
        }

        return null;
    }

    /// <summary>
    /// Ends a decided duel, once: the status changes, every lock of the duel is released and, if
    /// somebody won, the loser's stake goes to the winner (tokens through the ledger, objects by
    /// changing owner). A duel that is not being played any more is left alone.
    /// </summary>
    public static async Task<bool> SettleIfOverAsync(AppDbContext db, DuelTable table, DateTime now, CancellationToken cancellation)
    {
        var duel = table.Duel;
        if (duel.Status != DuelStatus.Active || Decide(table) is not { } verdict)
        {
            return false;
        }

        duel.Status = DuelStatus.Finished;
        duel.WinnerId = verdict == Guid.Empty ? null : verdict;
        duel.FinishedUtc = now;
        foreach (var seat in table.Seats)
        {
            seat.IsOpen = false;
        }

        await db.TokenHolds.Where(hold => hold.DuelId == duel.Id).ExecuteDeleteAsync(cancellation);
        if (duel.WinnerId is { } winnerId)
        {
            var loserId = duel.Other(winnerId);
            var tokens = duel.TokensOf(loserId);
            if (tokens > 0)
            {
                // UNIQUE (DuelId, PlayerId) on the ledger: a duel can pay each player at most once.
                Rewards.TakeTokens(db, duel.FestivalId, loserId, tokens, now, duelId: duel.Id);
                Rewards.AddTokens(db, duel.FestivalId, winnerId, tokens, claimId: null, now, duelId: duel.Id);
            }

            await Rewards.TransferHeldPrizesAsync(db, duel.Id, loserId, winnerId, cancellation);
        }

        // The winner's own objects, or everybody's after a draw.
        await Rewards.ReleasePrizesAsync(db, cancellation, duelId: duel.Id);
        return true;
    }

    /// <summary>Closes a duel that was never played to the end (refused, withdrawn, expired): every lock is released, nothing moves.</summary>
    public static async Task CloseUnplayedAsync(
        AppDbContext db, DuelTable table, DuelStatus status, DateTime now, CancellationToken cancellation)
    {
        var duel = table.Duel;
        duel.Status = status;
        duel.FinishedUtc = now;
        foreach (var seat in table.Seats)
        {
            seat.IsOpen = false;
        }

        await db.TokenHolds.Where(hold => hold.DuelId == duel.Id).ExecuteDeleteAsync(cancellation);
        await Rewards.ReleasePrizesAsync(db, cancellation, duelId: duel.Id);
    }

    /// <summary>
    /// Brings the open duels of these players up to date before somebody looks at them. Reads first;
    /// takes the write lock only when time has really changed something.
    /// </summary>
    public static async Task RefreshAsync(
        AppDbContext db, IEnumerable<Guid> playerIds, DateTime now, DuelSettings settings, DuelNotices notices,
        CancellationToken cancellation)
    {
        var stale = new List<Guid>();
        foreach (var playerId in playerIds.Distinct())
        {
            if (await LoadOpenAsync(db, playerId, tracked: false, cancellation) is { } table && IsStale(table, now, settings)
                && !stale.Contains(table.Duel.Id))
            {
                stale.Add(table.Duel.Id);
            }
        }

        if (stale.Count == 0)
        {
            return;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        foreach (var duelId in stale)
        {
            if (await LoadAsync(db, duelId, tracked: true, cancellation) is { } table
                && await AdvanceAsync(db, table, now, settings, cancellation))
            {
                notices.Add(table);
            }
        }

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);
    }

    /// <summary>The active questions of a festival in a random order: the sequence both players of a new duel get.</summary>
    public static async Task<List<Guid>> DrawQuestionsAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation)
    {
        var ids = await db.QuizQuestions.AsNoTracking()
            .Where(question => question.FestivalId == festivalId && question.IsActive && question.RemovedUtc == null)
            .Select(question => question.Id)
            .ToArrayAsync(cancellation);
        Random.Shared.Shuffle(ids);
        return [.. ids.Take(DuelSettings.MaxQuestionsPerDuel)];
    }

    public static Task<int> ActiveQuestionCountAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation) =>
        db.QuizQuestions.CountAsync(
            question => question.FestivalId == festivalId && question.IsActive && question.RemovedUtc == null, cancellation);
}
