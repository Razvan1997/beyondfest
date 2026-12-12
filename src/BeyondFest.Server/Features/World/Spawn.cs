namespace BeyondFest.Server.Features.World;

public enum SpawnStatus
{
    /// <summary>Placed by the organizer, not visible to participants yet.</summary>
    Draft,

    /// <summary>Visible to participants.</summary>
    Published,

    /// <summary>Was published, then taken off the map. Kept so what players already got from it stays explained.</summary>
    Disabled,
}

/// <summary>One catalog resource placed at a position of the festival.</summary>
public sealed class Spawn
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    /// <summary>Key of the placed resource in <see cref="Catalog"/>.</summary>
    public required string ResourceKey { get; set; }

    public double Lat { get; set; }

    public double Lng { get; set; }

    /// <summary>How close a player must be to interact with it.</summary>
    public int RadiusMeters { get; set; }

    /// <summary>
    /// How many tokens it gives to each player who takes it. For a chest the organizer chooses it
    /// when placing; an NPC gives none.
    /// </summary>
    public int Tokens { get; set; }

    /// <summary>Key of the real-world prize it also gives while stock lasts, or null.</summary>
    public string? PrizeKey { get; set; }

    /// <summary>
    /// The quest that placed it, or null for what the organizer placed by hand. A quest's own
    /// collectible is shown only to participants who accepted that quest and counts toward it.
    /// </summary>
    public Guid? QuestId { get; set; }

    public SpawnStatus Status { get; set; }

    /// <summary>The zone the position fell in when it was placed.</summary>
    public Guid ZoneId { get; set; }

    public DateTime CreatedUtc { get; set; }

    public DateTime? PublishedUtc { get; set; }

    /// <summary>
    /// When a chest starts to give its content, or null: as soon as it is published. Until then
    /// participants see where it will appear and at what hour, and the server refuses to open it.
    /// </summary>
    public DateTime? AvailableFromUtc { get; set; }

    /// <summary>
    /// How many participants may open a chest, or null: everybody. Counted inside the claim's
    /// transaction; the allowed range is also a CHECK in the database.
    /// </summary>
    public int? MaxClaims { get; set; }

    /// <summary>True while its hour has not come yet, by the server's clock.</summary>
    public bool IsNotYetAvailable(DateTime nowUtc) => AvailableFromUtc is { } from && nowUtc < from;
}

public enum PlacementVerdict
{
    Allowed,

    /// <summary>In no active zone that accepts resources.</summary>
    OutsideZones,

    /// <summary>Inside an active forbidden zone.</summary>
    Forbidden,
}

/// <summary>The answer to "may a resource be put here?", with the zone that decided it.</summary>
public sealed record PlacementResult(PlacementVerdict Verdict, Zone? Zone);

public static class PlacementRules
{
    /// <summary>
    /// The placement rule of <see cref="Geo.IsPlacementAllowed"/>, with the deciding zone named:
    /// a forbidden zone always wins; otherwise the first active zone that accepts resources.
    /// </summary>
    public static PlacementResult Evaluate(LatLng point, IEnumerable<Zone> zones)
    {
        Zone? accepting = null;
        foreach (var zone in zones.OrderBy(zone => zone.SortOrder))
        {
            if (!zone.IsActive || !Geo.IsInside(point, zone.Polygon))
            {
                continue;
            }

            if (zone.Kind == ZoneKind.Forbidden)
            {
                return new PlacementResult(PlacementVerdict.Forbidden, zone);
            }

            accepting ??= zone;
        }

        return accepting is null
            ? new PlacementResult(PlacementVerdict.OutsideZones, null)
            : new PlacementResult(PlacementVerdict.Allowed, accepting);
    }
}
