using System.Text.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Quests;

/// <summary>
/// Brings duel-streak quests up to date with the duels that finished. It runs apart from the duel
/// itself, after the duel's transaction has committed, in its own scope and transaction, so nothing
/// here can make a duel's settlement fail. Every counted duel leaves a QuestStreakDuel row, UNIQUE per
/// quest, player and duel: running it twice, or twice at once, counts each duel once.
/// </summary>
public sealed class DuelStreaks(IServiceScopeFactory scopes, TimeProvider time, WorldNotifier notifier, ILogger<DuelStreaks> logger)
{
    /// <summary>Counts the finished duels not counted yet. True when a quest was completed. Never throws.</summary>
    public async Task<bool> CatchUpAsync(CancellationToken cancellation)
    {
        try
        {
            return await CountAsync(cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            // The duels are still finished and paid; their streak is counted on the next round.
            logger.LogWarning(error, "The duel streaks could not be brought up to date; they are tried again on the next round.");
            return false;
        }
    }

    /// <summary>
    /// How long after its end a quest's duels are still looked at: a duel decided by a timeout is
    /// settled only when somebody next asks, and it counts by the moment it was decided.
    /// </summary>
    public static readonly TimeSpan Slack = TimeSpan.FromMinutes(10);

    private sealed record Pending(Quest Quest, Guid PlayerId, DateTime AcceptedUtc, Duel Duel);

    private sealed record Item(Quest Quest, Guid PlayerId, Duel Duel, DateTime DecidedUtc, bool PlayedOut);

    private async Task<bool> CountAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = time.GetUtcNow().UtcDateTime;
        var since = now - Slack;

        // One read without the lock: the finished duels not counted yet of everybody on a streak quest
        // that is open (or just ended) and still has places. Most of the time there is none.
        var pending = await (
            from acceptance in db.QuestAcceptances.AsNoTracking()
            join quest in db.Quests.AsNoTracking() on acceptance.QuestId equals quest.Id
            where quest.ObjectiveKind == ObjectiveKind.DuelStreak && quest.Status == QuestStatus.Published && quest.EndsUtc >= since
                && !db.QuestCompletions.Any(c => c.QuestId == quest.Id && c.PlayerId == acceptance.PlayerId)
                && db.QuestCompletions.Count(c => c.QuestId == quest.Id) < quest.MaxWinners
            from duel in db.Duels.AsNoTracking()
            where duel.Status == DuelStatus.Finished
                && (duel.ChallengerId == acceptance.PlayerId || duel.OpponentId == acceptance.PlayerId)
                && duel.FinishedUtc >= acceptance.AcceptedUtc && duel.FinishedUtc >= quest.StartsUtc
                && !db.QuestStreakDuels.Any(c => c.QuestId == quest.Id && c.PlayerId == acceptance.PlayerId && c.DuelId == duel.Id)
            select new Pending(quest, acceptance.PlayerId, acceptance.AcceptedUtc, duel)).ToListAsync(cancellation);
        if (pending.Count == 0)
        {
            return false;
        }

        // How each duel ended, read in two set-based queries: who was out and when, who really answered.
        var duelIds = pending.Select(p => p.Duel.Id).Distinct().ToList();
        var seats = (await db.DuelSeats.AsNoTracking().Where(s => duelIds.Contains(s.DuelId)).ToListAsync(cancellation))
            .ToDictionary(s => (s.DuelId, s.PlayerId));
        var answered = (await db.DuelAnswers.AsNoTracking()
                .Where(a => duelIds.Contains(a.DuelId) && a.ChosenIndex != null)
                .Select(a => new { a.DuelId, a.PlayerId })
                .Distinct()
                .ToListAsync(cancellation))
            .Select(a => (a.DuelId, a.PlayerId))
            .ToHashSet();

        // Only duels decided after the quest was accepted, inside its window; in the order they were
        // decided, across everybody: "the first N" are the first to get there.
        var items = pending
            .Select(p => (Pending: p, Decided: DecidedAt(p.Duel, seats)))
            .Where(x => x.Decided >= x.Pending.AcceptedUtc && x.Decided >= x.Pending.Quest.StartsUtc && x.Decided <= x.Pending.Quest.EndsUtc)
            .Select(x => new Item(x.Pending.Quest, x.Pending.PlayerId, x.Pending.Duel, x.Decided, PlayedOut(x.Pending.Duel, seats, answered)))
            .OrderBy(item => item.DecidedUtc).ThenBy(item => item.Duel.Id)
            .ToList();
        if (items.Count == 0)
        {
            return false;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var streaks = new Dictionary<(Guid, Guid), QuestStreak>();
        var done = new HashSet<(Guid, Guid)>();
        var failed = new HashSet<(Guid, Guid)>();
        var finished = false;
        foreach (var item in items)
        {
            var key = (item.Quest.Id, item.PlayerId);
            if (done.Contains(key) || failed.Contains(key))
            {
                continue;
            }

            // Each step behind its own savepoint: one participant's bad row must not hold back everybody else.
            await transaction.CreateSavepointAsync("streak", cancellation);
            try
            {
                db.QuestStreakDuels.Add(new QuestStreakDuel
                {
                    Id = Guid.NewGuid(),
                    QuestId = item.Quest.Id,
                    PlayerId = item.PlayerId,
                    DuelId = item.Duel.Id,
                    CountedUtc = now,
                });

                if (!streaks.TryGetValue(key, out var streak))
                {
                    streak = await db.QuestStreaks.SingleOrDefaultAsync(s => s.QuestId == item.Quest.Id && s.PlayerId == item.PlayerId, cancellation);
                    if (streak is null)
                    {
                        streak = new QuestStreak { Id = Guid.NewGuid(), QuestId = item.Quest.Id, PlayerId = item.PlayerId, BeatenJson = "[]" };
                        db.QuestStreaks.Add(streak);
                    }

                    streaks[key] = streak;
                }

                Apply(streak, item.Quest, item.PlayerId, item.Duel, now, item.PlayedOut);
                await db.SaveChangesAsync(cancellation);
                if (streak.Wins >= item.Quest.TargetCount)
                {
                    done.Add(key);
                    finished |= await QuestProgress.GrantOnceAsync(db, item.Quest, item.PlayerId, now, cancellation, doneAtUtc: item.DecidedUtc);
                }

                await transaction.ReleaseSavepointAsync("streak", cancellation);
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                // This participant's duels are tried again on the next round; everything saved before stays.
                await transaction.RollbackToSavepointAsync("streak", cancellation);
                db.ChangeTracker.Clear();
                streaks.Clear();
                done.Remove(key);
                failed.Add(key);
                logger.LogWarning(error, "A duel streak could not be updated; it is tried again on the next round.");
            }
        }

        await transaction.CommitAsync(cancellation);
        if (failed.Count == items.Select(item => (item.Quest.Id, item.PlayerId)).Distinct().Count())
        {
            return false;
        }

        foreach (var festivalId in items.Select(item => item.Quest.FestivalId).Distinct())
        {
            await notifier.QuestsChangedAsync(festivalId);
            if (finished)
            {
                await notifier.LeaderboardChangedAsync(festivalId);
            }
        }

        return finished;
    }

    /// <summary>
    /// When a finished duel was decided: the moment its loser was out (the last allowed mistake, a
    /// timeout's deadline included, or giving up), not when somebody next asked and it was settled.
    /// </summary>
    private static DateTime DecidedAt(Duel duel, IReadOnlyDictionary<(Guid, Guid), DuelSeat> seats)
    {
        var finishedUtc = duel.FinishedUtc ?? DateTime.MaxValue;
        var loser = duel.WinnerId is { } winner ? duel.Other(winner) : duel.ChallengerId;
        return seats.TryGetValue((duel.Id, loser), out var seat) && seat.OutUtc is { } outUtc && outUtc < finishedUtc ? outUtc : finishedUtc;
    }

    /// <summary>
    /// Whether a won duel was really played: its loser was knocked out by mistakes or ran out of
    /// questions, did not give up, and gave at least one real answer.
    /// </summary>
    private static bool PlayedOut(Duel duel, IReadOnlyDictionary<(Guid, Guid), DuelSeat> seats, IReadOnlySet<(Guid, Guid)> answered)
    {
        if (duel.WinnerId is not { } winner)
        {
            return true;
        }

        var loser = duel.Other(winner);
        return seats.TryGetValue((duel.Id, loser), out var seat)
            && !seat.GaveUp
            && (seat.Mistakes >= DuelSettings.MaxMistakes || seat.Answered >= duel.QuestionCount)
            && answered.Contains((duel.Id, loser));
    }

    /// <summary>
    /// One finished duel on a participant's streak: a win adds one (against somebody not beaten yet,
    /// when the quest asks for different opponents), a loss or a draw starts again from zero. A duel
    /// against somebody the quest does not name changes nothing; nor does a win that was not played
    /// out (<paramref name="playedOut"/> false), apart from saying so.
    /// </summary>
    public static void Apply(QuestStreak streak, Quest quest, Guid playerId, Duel duel, DateTime now, bool playedOut = true)
    {
        var opponent = duel.Other(playerId);
        if (quest.OnlyAgainstJson is { } onlyJson && !(JsonSerializer.Deserialize<List<Guid>>(onlyJson) ?? []).Contains(opponent))
        {
            return;
        }

        streak.UpdatedUtc = now;
        streak.LastOpponentId = opponent;
        if (duel.WinnerId == playerId && !playedOut)
        {
            streak.LastBreak = StreakBreak.Forfeit;
            return;
        }

        if (duel.WinnerId != playerId)
        {
            streak.Wins = 0;
            streak.BeatenJson = "[]";
            streak.LastBreak = duel.WinnerId is null ? StreakBreak.Draw : StreakBreak.Lost;
            return;
        }

        var beaten = JsonSerializer.Deserialize<List<Guid>>(streak.BeatenJson) ?? [];
        if (quest.DifferentOpponents && beaten.Contains(opponent))
        {
            streak.LastBreak = StreakBreak.SameOpponent;
            return;
        }

        beaten.Add(opponent);
        streak.BeatenJson = JsonSerializer.Serialize(beaten);
        streak.Wins += 1;
        streak.LastBreak = StreakBreak.None;
    }
}

/// <summary>Brings the duel streaks up to date every few seconds (Quests:StreakSweepSeconds; 0 turns it off).</summary>
public sealed class DuelStreakSweeper(DuelStreaks streaks, IConfiguration configuration) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = configuration.GetValue("Quests:StreakSweepSeconds", 2.0);
        if (seconds <= 0)
        {
            return;
        }

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await streaks.CatchUpAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
            // The server is stopping.
        }
    }
}
