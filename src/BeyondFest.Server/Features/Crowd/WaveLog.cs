using System.Collections.Concurrent;

namespace BeyondFest.Server.Features.Crowd;

/// <summary>
/// One "Trimite publicul aici": chests and an announcement put in a zone at one moment, and how many
/// participants were in that zone at that moment. The chests and the announcement are ordinary rows
/// of the database; this record only ties them together for the organizer's card.
/// </summary>
public sealed record Wave(
    Guid Id,
    Guid FestivalId,
    Guid ZoneId,
    DateTime StartedUtc,
    IReadOnlyList<Guid> SpawnIds,
    Guid AnnouncementId,
    int ActiveBefore,
    int Tokens,
    int ClaimsPerChest,
    DateTime? StoppedUtc = null);

/// <summary>
/// The waves of the last hours, in memory. A restart forgets the cards (not the chests, which stay on
/// the map as ordinary chests): the "before" count they compare with was in memory too.
/// </summary>
public sealed class WaveLog
{
    /// <summary>The cards an organizer sees; older waves drop off.</summary>
    public const int Kept = 12;

    private readonly ConcurrentDictionary<Guid, Wave> _waves = new();
    private readonly ConcurrentDictionary<(Guid FestivalId, Guid ZoneId), DateTime> _starts = new();

    /// <summary>A second wave in the same zone this soon after one (a double tap) is not started.</summary>
    public static readonly TimeSpan RepeatGap = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Takes the zone for a new wave, unless one was started there less than <see cref="RepeatGap"/> ago.
    /// Atomic, so two requests at once start one wave. <see cref="Release"/> gives the zone back when the wave fails.
    /// </summary>
    public bool TryBegin(Guid festivalId, Guid zoneId, DateTime now)
    {
        var key = (festivalId, zoneId);
        while (true)
        {
            if (_starts.TryGetValue(key, out var last))
            {
                // Both ways: two requests of one double tap read the clock before they get here, and the
                // one that read it first can arrive second; an earlier time is still the same tap.
                if ((now - last).Duration() < RepeatGap) return false;
                if (_starts.TryUpdate(key, now, last)) return true;
            }
            else if (_starts.TryAdd(key, now))
            {
                return true;
            }
        }
    }

    public void Release(Guid festivalId, Guid zoneId) => _starts.TryRemove((festivalId, zoneId), out _);

    public void Add(Wave wave)
    {
        _waves[wave.Id] = wave;
        foreach (var old in _waves.Values.Where(w => w.FestivalId == wave.FestivalId).OrderByDescending(w => w.StartedUtc).Skip(Kept))
        {
            _waves.TryRemove(old.Id, out _);
        }
    }

    public Wave? Find(Guid festivalId, Guid waveId) =>
        _waves.TryGetValue(waveId, out var wave) && wave.FestivalId == festivalId ? wave : null;

    /// <summary>
    /// Marks the wave stopped, after its chests were taken off in the database; returns false when it was
    /// stopped already (or is unknown).
    /// </summary>
    public bool Stop(Guid waveId, DateTime now)
    {
        while (_waves.TryGetValue(waveId, out var wave))
        {
            if (wave.StoppedUtc is not null) return false;
            if (_waves.TryUpdate(waveId, wave with { StoppedUtc = now }, wave)) return true;
        }

        return false;
    }

    /// <summary>The festival's waves, newest first.</summary>
    public IReadOnlyList<Wave> Of(Guid festivalId) =>
        _waves.Values.Where(w => w.FestivalId == festivalId).OrderByDescending(w => w.StartedUtc).ToList();
}
