using System.Collections.Concurrent;
using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BeyondFest.Server.Features.Quests;

/// <summary>Where the phone says it is now, sent while the participant has a presence or steps quest under way.</summary>
public sealed record QuestPositionRequest(PositionSample Position);

/// <summary>
/// How long each participant has been inside the zone of a presence quest, without a break. Kept in
/// memory only and only as two moments per quest and participant: never a position. A restart
/// forgets the stays under way, which only means starting the stay again.
/// </summary>
public sealed class PresenceTracker
{
    /// <summary>
    /// Longer than this without a sample from inside counts as having left: the phone reports every
    /// few seconds while a presence quest is under way, so a silence this long is not a stay.
    /// </summary>
    public static readonly TimeSpan MaxSilence = TimeSpan.FromSeconds(90);

    private readonly ConcurrentDictionary<(Guid QuestId, Guid PlayerId), Visit> _stays = new();

    private readonly record struct Visit(DateTime SinceUtc, DateTime LastSeenUtc);

    /// <summary>
    /// Takes one sample: inside the zone it starts or continues the stay, outside it ends it. Returns
    /// how long the stay has lasted, as of this sample.
    /// </summary>
    public TimeSpan Observe(Guid questId, Guid playerId, bool inside, DateTime now)
    {
        var key = (questId, playerId);
        if (!inside)
        {
            _stays.TryRemove(key, out _);
            return TimeSpan.Zero;
        }

        var stay = _stays.AddOrUpdate(
            key,
            _ => new Visit(now, now),
            (_, current) => now - current.LastSeenUtc > MaxSilence || now < current.SinceUtc
                ? new Visit(now, now)
                : current with { LastSeenUtc = now > current.LastSeenUtc ? now : current.LastSeenUtc });
        return stay.LastSeenUtc - stay.SinceUtc;
    }

    /// <summary>How long the stay under way has lasted, up to its last sample; zero when there is none.</summary>
    public TimeSpan Stay(Guid questId, Guid playerId, DateTime now) =>
        _stays.TryGetValue((questId, playerId), out var stay) && now - stay.LastSeenUtc <= MaxSilence
            ? stay.LastSeenUtc - stay.SinceUtc
            : TimeSpan.Zero;

    public void Forget(Guid questId, Guid playerId) => _stays.TryRemove((questId, playerId), out _);

    /// <summary>Drops the participant's stays for every quest not in <paramref name="questIds"/>: finished, closed or out of places.</summary>
    public void ForgetAllBut(Guid playerId, IReadOnlySet<Guid> questIds)
    {
        foreach (var key in _stays.Keys.Where(key => key.PlayerId == playerId && !questIds.Contains(key.QuestId)))
        {
            _stays.TryRemove(key, out _);
        }
    }
}

/// <summary>
/// Estimates the distance a participant walks from the positions the phone reports. There is no
/// pedometer in a browser, and a number sent by the phone would be the phone's word, not the
/// server's. Only the last counted point of each participant is kept, in memory.
/// A segment counts only when it is short in time, longer than the noise of both fixes together, and
/// every sample on the way came at walking speed from the one before.
/// </summary>
public sealed class StepTracker
{
    public static readonly TimeSpan MaxGap = TimeSpan.FromSeconds(30);

    /// <summary>Below this, or below the samples' own accuracy, a move is GPS noise around someone standing still.</summary>
    public const double MinMoveMeters = 5;

    /// <summary>Faster than this is a jump of the GPS (or a ride), not a walk.</summary>
    public const double MaxSpeedMetersPerSecond = 2.5;

    public const double MetersPerStep = 0.75;

    /// <summary>One segment counts at most this many seconds of walking at <see cref="MaxSpeedMetersPerSecond"/>.</summary>
    public const double MaxSegmentSeconds = 10;

    private readonly Dictionary<Guid, Track> _tracks = [];

    private readonly Lock _gate = new();

    /// <summary>The last counted point, and the last sample, of one participant.</summary>
    private readonly record struct Track(LatLng Anchor, double AnchorAccuracy, DateTime AnchorUtc, LatLng Last, DateTime LastUtc);

    public static int StepsFor(double meters) => (int)Math.Floor(meters / MetersPerStep);

    /// <summary>
    /// Takes one trusted sample. Returns the metres walked since the last counted point, and when
    /// that point was taken; zero when the move does not count.
    /// </summary>
    public (double Meters, DateTime FromUtc) Walk(Guid playerId, LatLng point, double accuracyMeters, DateTime now)
    {
        lock (_gate)
        {
            if (!_tracks.TryGetValue(playerId, out var track) || now - track.LastUtc > MaxGap || now < track.LastUtc)
            {
                _tracks[playerId] = new Track(point, accuracyMeters, now, point, now);
                return (0, now);
            }

            var sinceLast = (now - track.LastUtc).TotalSeconds;
            if (sinceLast <= 0)
            {
                // The same moment twice: nothing new happened.
                return (0, track.AnchorUtc);
            }

            // Too fast from the sample before: a jump of the GPS (or a ride). Nothing counts, and the walk starts again here.
            if (Geo.DistanceMeters(track.Last, point) / sinceLast > MaxSpeedMetersPerSecond)
            {
                _tracks[playerId] = new Track(point, accuracyMeters, now, point, now);
                return (0, now);
            }

            // Standing still: two fixes of one spot can be as far apart as both their errors together.
            // The counted point stays, so slow steps add up once they pass the noise.
            var meters = Geo.DistanceMeters(track.Anchor, point);
            if (meters < Math.Max(MinMoveMeters, track.AnchorAccuracy + accuracyMeters))
            {
                _tracks[playerId] = track with { Last = point, LastUtc = now };
                return (0, track.AnchorUtc);
            }

            var seconds = (now - track.AnchorUtc).TotalSeconds;
            var counted = Math.Min(meters, MaxSpeedMetersPerSecond * Math.Min(seconds, MaxSegmentSeconds));
            _tracks[playerId] = new Track(point, accuracyMeters, now, point, now);
            return (counted, track.AnchorUtc);
        }
    }

    public void Forget(Guid playerId)
    {
        lock (_gate)
        {
            _tracks.Remove(playerId);
        }
    }
}

/// <summary>
/// The route a participant's phone reports its position to while a presence or steps quest is under
/// way. The server decides: the sample must be precise enough and inside the festival, the moment is
/// the server's, the zone is the quest's. The position is checked and dropped.
/// </summary>
public static class QuestPositions
{
    public static void MapQuestPositions(this IEndpointRouteBuilder app) =>
        app.MapPost("/api/quests/position", Report).WithName("ReportQuestPosition").RequireAuthorization(AuthNames.PlayerPolicy);

    private static async Task<Results<Ok<QuestsResponse>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Report(
        QuestPositionRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IOptions<GameSettings> settings,
        PresenceTracker presence,
        StepTracker steps,
        WorldNotifier notifier,
        Crowd.CrowdTracker crowd,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId || user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var sample = request.Position;

        // A sample that cannot be trusted changes nothing: it neither counts nor ends a stay.
        if (sample.IsDemo && !settings.Value.AllowDemoLocation)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.DemoLocationOff, "Locația demo nu e permisă la acest eveniment."));
        }

        if (!(sample.AccuracyMeters >= 0 && sample.AccuracyMeters <= settings.Value.MaxAccuracyMeters)
            || !double.IsFinite(sample.Lat) || !double.IsFinite(sample.Lng))
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.WeakSignal, $"Semnal GPS slab (±{sample.AccuracyMeters:0} m): poziția nu se numără acum."));
        }

        var mine = await (
            from acceptance in db.QuestAcceptances.AsNoTracking()
            join quest in db.Quests.AsNoTracking() on acceptance.QuestId equals quest.Id
            where acceptance.PlayerId == playerId && quest.FestivalId == festivalId
                && (quest.ObjectiveKind == ObjectiveKind.Attend || quest.ObjectiveKind == ObjectiveKind.Steps)
                && quest.Status == QuestStatus.Published
                && !db.QuestCompletions.Any(c => c.QuestId == quest.Id && c.PlayerId == playerId)
                && db.QuestCompletions.Count(c => c.QuestId == quest.Id) < quest.MaxWinners
            select new { Quest = quest, acceptance.AcceptedUtc }).ToListAsync(cancellation);

        // Stays of quests no longer under way (finished, closed, out of places) are not kept.
        presence.ForgetAllBut(playerId, mine.Where(row => row.Quest.ObjectiveKind == ObjectiveKind.Attend).Select(row => row.Quest.Id).ToHashSet());

        var finished = false;
        if (mine.Count > 0)
        {
            var festival = await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleAsync(f => f.Id == festivalId, cancellation);
            var point = new LatLng(sample.Lat, sample.Lng);
            var inFestival = Geo.IsInside(point, festival.Perimeter);
            var inForbidden = festival.Zones.Any(z => z.IsActive && z.Kind == ZoneKind.Forbidden && Geo.IsInside(point, z.Polygon));

            // The same sample also counts toward the organizer's crowd view: only its zone is kept.
            if (inFestival)
            {
                var here = festival.Zones.Where(z => z.IsActive).OrderBy(z => z.SortOrder).FirstOrDefault(z => Geo.IsInside(point, z.Polygon));
                crowd.Observe(playerId, festivalId, here?.Id, sample.IsDemo, now);
            }
            else
            {
                crowd.Forget(playerId);
            }

            foreach (var row in mine.Where(row => row.Quest.ObjectiveKind == ObjectiveKind.Attend))
            {
                var quest = row.Quest;
                var zone = festival.Zones.FirstOrDefault(z => z.Id == quest.ZoneId);

                // Outside the window, outside the festival or outside the zone: the stay ends here.
                var inside = quest.IsOpenAt(now) && inFestival && !inForbidden && zone is not null && Geo.IsInside(point, zone.Polygon);
                var stay = presence.Observe(quest.Id, playerId, inside, now);
                if (inside && stay >= TimeSpan.FromMinutes(quest.TargetCount))
                {
                    finished |= await CompleteAsync(db, quest, playerId, now, cancellation);
                    presence.Forget(quest.Id, playerId);
                }
            }

            var walking = mine.Where(row => row.Quest.ObjectiveKind == ObjectiveKind.Steps).ToList();
            if (walking.Count == 0 || sample.IsDemo || !inFestival)
            {
                // A point chosen on the map is not a walk, and outside the festival nothing counts.
                steps.Forget(playerId);
            }
            else
            {
                var (meters, fromUtc) = steps.Walk(playerId, point, sample.AccuracyMeters, now);
                foreach (var row in walking.Where(row => meters > 0
                    && row.Quest.IsOpenAt(now) && fromUtc >= row.Quest.StartsUtc && fromUtc >= row.AcceptedUtc))
                {
                    finished |= await AddStepsAsync(db, row.Quest, playerId, meters, now, cancellation);
                }
            }
        }

        if (finished)
        {
            await notifier.QuestsChangedAsync(festivalId);
            await notifier.LeaderboardChangedAsync(festivalId);
        }

        return TypedResults.Ok(new QuestsResponse(
            await QuestProgress.ViewsAsync(db, festivalId, playerId, now, cancellation, presence: presence), now));
    }

    /// <summary>
    /// Finishes the presence quest and gives its reward, once and only while places are left.
    /// Simultaneous samples go through the write lock one by one; the second finds the completion.
    /// </summary>
    private static async Task<bool> CompleteAsync(AppDbContext db, Quest quest, Guid playerId, DateTime now, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        try
        {
            if (!await QuestProgress.GrantOnceAsync(db, quest, playerId, now, cancellation))
            {
                await transaction.RollbackAsync(cancellation);
                return false;
            }

            await transaction.CommitAsync(cancellation);
            return true;
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            // Another request finished it first: the reward exists once, and this one adds nothing.
            await transaction.RollbackAsync(cancellation);
            db.ChangeTracker.Clear();
            return false;
        }
    }

    /// <summary>
    /// Adds the metres to the participant's count for the quest and, when the steps are reached,
    /// finishes it in the same transaction. Returns whether the quest was finished now.
    /// </summary>
    private static async Task<bool> AddStepsAsync(
        AppDbContext db, Quest quest, Guid playerId, double meters, DateTime now, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        try
        {
            var progress = await db.QuestStepCounts.SingleOrDefaultAsync(p => p.QuestId == quest.Id && p.PlayerId == playerId, cancellation);
            if (progress is null)
            {
                progress = new QuestStepCount { Id = Guid.NewGuid(), QuestId = quest.Id, PlayerId = playerId };
                db.QuestStepCounts.Add(progress);
            }

            progress.Meters += meters;
            progress.UpdatedUtc = now;
            await db.SaveChangesAsync(cancellation);

            var finished = StepTracker.StepsFor(progress.Meters) >= quest.TargetCount
                && await QuestProgress.GrantOnceAsync(db, quest, playerId, now, cancellation);
            await transaction.CommitAsync(cancellation);
            return finished;
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            await transaction.RollbackAsync(cancellation);
            db.ChangeTracker.Clear();
            return false;
        }
    }
}
