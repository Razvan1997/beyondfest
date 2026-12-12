using System.Collections.Concurrent;

namespace BeyondFest.Server.Features.Crowd;

/// <summary>
/// How many participants with the app open are in each zone right now. For each participant only
/// the zone their last sample fell in and the moment of that sample are kept, in memory: never a
/// position and never a history. A participant not heard from for <see cref="Window"/> no longer
/// counts; a restart forgets everybody until their next sample.
/// </summary>
public sealed class CrowdTracker
{
    /// <summary>A phone with the app open reports every 15 s, so this long without a sample means it is closed or gone.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromSeconds(90);

    private readonly ConcurrentDictionary<Guid, Seen> _seen = new();

    private readonly record struct Seen(Guid FestivalId, Guid? ZoneId, bool Demo, DateTime LastSeenUtc);

    /// <summary>The participant is inside the festival: in <paramref name="zoneId"/>, or between zones when it is null.</summary>
    public void Observe(Guid playerId, Guid festivalId, Guid? zoneId, bool demo, DateTime now) =>
        _seen[playerId] = new Seen(festivalId, zoneId, demo, now);

    /// <summary>The participant left the festival (or sent a sample from outside it): they count nowhere.</summary>
    public void Forget(Guid playerId) => _seen.TryRemove(playerId, out _);

    /// <summary>The participants heard from in the last <see cref="Window"/>, per zone (null: between zones).</summary>
    public CrowdCounts Count(Guid festivalId, DateTime now)
    {
        var byZone = new Dictionary<Guid, (int All, int Demo)>();
        int total = 0, totalDemo = 0, between = 0;
        foreach (var (playerId, seen) in _seen)
        {
            if (now - seen.LastSeenUtc > Window * 4)
            {
                // Long gone: dropped, so the memory holds only who is around.
                _seen.TryRemove(new KeyValuePair<Guid, Seen>(playerId, seen));
                continue;
            }

            if (seen.FestivalId != festivalId || now - seen.LastSeenUtc > Window || seen.LastSeenUtc > now + TimeSpan.FromMinutes(1))
            {
                continue;
            }

            total++;
            if (seen.Demo) totalDemo++;
            if (seen.ZoneId is { } zoneId)
            {
                var current = byZone.GetValueOrDefault(zoneId);
                byZone[zoneId] = (current.All + 1, current.Demo + (seen.Demo ? 1 : 0));
            }
            else
            {
                between++;
            }
        }

        return new CrowdCounts(total, totalDemo, between, byZone);
    }

    /// <summary>How many participants are in the zone right now.</summary>
    public int CountIn(Guid festivalId, Guid zoneId, DateTime now) =>
        Count(festivalId, now).ByZone.GetValueOrDefault(zoneId).All;
}

/// <summary>A count of the participants heard from recently: all of them, those on a demo location, those between zones, and per zone.</summary>
public sealed record CrowdCounts(int Total, int TotalDemo, int BetweenZones, IReadOnlyDictionary<Guid, (int All, int Demo)> ByZone);
