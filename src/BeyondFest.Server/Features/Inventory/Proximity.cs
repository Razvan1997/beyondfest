using BeyondFest.Server.Features.World;

namespace BeyondFest.Server.Features.Inventory;

/// <summary>Rules of the game that an organizer may tune. Section <c>Game</c> of the configuration.</summary>
public sealed class GameSettings
{
    /// <summary>A position reported with a worse accuracy than this unlocks nothing.</summary>
    public double MaxAccuracyMeters { get; set; } = 50;

    /// <summary>
    /// Whether positions the participant chose on the map ("demo location") are accepted. On for the
    /// demo festival, where it is labelled in the interface; a real event turns it off.
    /// </summary>
    public bool AllowDemoLocation { get; set; } = true;

    /// <summary>
    /// The organizer sees how many participants are in a zone only from this many up; fewer show as
    /// "sub N". 1 for the demo festival (two phones at a table); a real event sets 5 or more.
    /// </summary>
    public int CrowdAnonymityThreshold { get; set; } = 1;
}

/// <summary>
/// Where the phone says it is. The server never stores it: it is checked and dropped.
/// <c>IsDemo</c> marks a position chosen on the map instead of read from the GPS.
/// </summary>
public sealed record PositionSample(double Lat, double Lng, double AccuracyMeters, bool IsDemo);

public static class Proximity
{
    /// <summary>
    /// Decides whether a player at <paramref name="sample"/> may interact with <paramref name="spawn"/>.
    /// Returns null when allowed, or the refusal to send back.
    /// </summary>
    public static ApiError? Check(PositionSample sample, Spawn spawn, Festival festival, GameSettings settings)
    {
        if (sample.IsDemo && !settings.AllowDemoLocation)
        {
            return ApiError.Of(ApiErrorCode.DemoLocationOff, "Locația demo nu e permisă la acest eveniment.");
        }

        if (!(sample.AccuracyMeters >= 0 && sample.AccuracyMeters <= settings.MaxAccuracyMeters))
        {
            return ApiError.Of(
                ApiErrorCode.WeakSignal,
                $"Semnal GPS slab (±{sample.AccuracyMeters:0} m). Ieși într-un loc mai deschis și încearcă din nou.");
        }

        var point = new LatLng(sample.Lat, sample.Lng);
        if (!Geo.IsInside(point, festival.Perimeter))
        {
            return ApiError.Of(ApiErrorCode.OutsidePerimeter, "Ești în afara festivalului.");
        }

        var distance = Geo.DistanceMeters(point, new LatLng(spawn.Lat, spawn.Lng));
        if (distance > spawn.RadiusMeters)
        {
            return ApiError.Of(
                ApiErrorCode.TooFar, $"Ești la ~{distance:0} m. Apropie-te la {spawn.RadiusMeters} m.");
        }

        return null;
    }
}
