namespace BeyondFest.Server.Features.World;

/// <summary>The event: identity, schedule and site. Owns zones and players.</summary>
public sealed class Festival
{
    public Guid Id { get; set; }

    public required string Name { get; set; }

    /// <summary>The code participants type to join, stored upper-case (for example BF-DEMO).</summary>
    public required string EventCode { get; set; }

    public DateTime StartsUtc { get; set; }

    public DateTime EndsUtc { get; set; }

    /// <summary>IANA time zone used to show local times (for example Europe/Bucharest).</summary>
    public required string TimeZoneId { get; set; }

    public double CenterLat { get; set; }

    public double CenterLng { get; set; }

    /// <summary>The outer boundary of the festival site.</summary>
    public List<LatLng> Perimeter { get; set; } = [];

    public List<Zone> Zones { get; set; } = [];
}

/// <summary>A named area of the festival, as a polygon. Decides where resources may be placed.</summary>
public sealed class Zone
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    /// <summary>Stable identifier used by seeds and prepared scenarios (for example discovery-stage).</summary>
    public required string Key { get; set; }

    public required string Name { get; set; }

    public ZoneKind Kind { get; set; }

    /// <summary>An inactive zone allows nothing, so the organizer can switch an area off at once.</summary>
    public bool IsActive { get; set; } = true;

    public int SortOrder { get; set; }

    public List<LatLng> Polygon { get; set; } = [];

    public ZoneShape ToShape() => new(Kind, IsActive, Polygon);
}
