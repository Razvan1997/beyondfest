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

    private sealed record Run(Quest Quest, Guid PlayerId, DateTime AcceptedUtc);

    private async Task<bool> CountAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = time.GetUtcNow().UtcDateTime;

        // A cheap read without the lock: most of the time there is no streak quest under way.
        var runs = await (
            from acceptance in db.QuestAcceptances.AsNoTracking()
            join quest in db.Quests.AsNoTracking() on acceptance.QuestId equals quest.Id
            where quest.ObjectiveKind == ObjectiveKind.DuelStreak && quest.Status == QuestStatus.Published
                && !db.QuestCompletions.Any(c => c.QuestId == quest.Id && c.PlayerId == acceptance.PlayerId)
            select new Run(quest, acceptance.PlayerId, acceptance.AcceptedUtc)).ToListAsync(cancellation);
        if (runs.Count == 0)
        {
            return false;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var waiting = new List<(Run Run, Duel Duel)>();
        foreach (var run in runs)
        {
            // Only duels finished after the quest was accepted, inside its window.
            var from = run.AcceptedUtc > run.Quest.StartsUtc ? run.AcceptedUtc : run.Quest.StartsUtc;
            var counted = db.QuestStreakDuels.Where(c => c.QuestId == run.Quest.Id && c.PlayerId == run.PlayerId).Select(c => c.DuelId);
            var duels = await db.Duels.AsNoTracking()
                .Where(d => d.Status == DuelStatus.Finished
                    && (d.ChallengerId == run.PlayerId || d.OpponentId == run.PlayerId)
                    && d.FinishedUtc >= from && d.FinishedUtc <= run.Quest.EndsUtc
                    && !counted.Contains(d.Id))
                .ToListAsync(cancellation);
            waiting.AddRange(duels.Select(duel => (run, duel)));
        }

        if (waiting.Count == 0)
        {
            return false;
        }

        // In the order the duels finished, across everybody: "the first N" are the first to get there.
        var streaks = new Dictionary<(Guid, Guid), QuestStreak>();
        var done = new HashSet<(Guid, Guid)>();
        var finished = false;
        foreach (var (run, duel) in waiting.OrderBy(item => item.Duel.FinishedUtc).ThenBy(item => item.Duel.Id))
        {
            var key = (run.Quest.Id, run.PlayerId);
            if (done.Contains(key))
            {
                continue;
            }

            db.QuestStreakDuels.Add(new QuestStreakDuel
            {
                Id = Guid.NewGuid(),
                QuestId = run.Quest.Id,
                PlayerId = run.PlayerId,
                DuelId = duel.Id,
                CountedUtc = now,
            });

            if (!streaks.TryGetValue(key, out var streak))
            {
                streak = await db.QuestStreaks.SingleOrDefaultAsync(s => s.QuestId == run.Quest.Id && s.PlayerId == run.PlayerId, cancellation);
                if (streak is null)
                {
                    streak = new QuestStreak { Id = Guid.NewGuid(), QuestId = run.Quest.Id, PlayerId = run.PlayerId, BeatenJson = "[]" };
                    db.QuestStreaks.Add(streak);
                }

                streaks[key] = streak;
            }

            Apply(streak, run.Quest, run.PlayerId, duel, now);
            if (streak.Wins >= run.Quest.TargetCount)
            {
                done.Add(key);
                await db.SaveChangesAsync(cancellation);
                finished |= await QuestProgress.GrantOnceAsync(db, run.Quest, run.PlayerId, now, cancellation, doneAtUtc: duel.FinishedUtc);
            }
        }

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        var festivals = runs.Select(run => run.Quest.FestivalId).Distinct().ToList();
        foreach (var festivalId in festivals)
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
    /// One finished duel on a participant's streak: a win adds one (against somebody not beaten yet,
    /// when the quest asks for different opponents), a loss or a draw starts again from zero. A duel
    /// against somebody the quest does not name changes nothing.
    /// </summary>
    public static void Apply(QuestStreak streak, Quest quest, Guid playerId, Duel duel, DateTime now)
    {
        var opponent = duel.Other(playerId);
        if (quest.OnlyAgainstJson is { } onlyJson && !(JsonSerializer.Deserialize<List<Guid>>(onlyJson) ?? []).Contains(opponent))
        {
            return;
        }

        streak.UpdatedUtc = now;
        streak.LastOpponentId = opponent;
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
