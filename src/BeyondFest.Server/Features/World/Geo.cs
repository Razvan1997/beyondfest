namespace BeyondFest.Server.Features.World;

/// <summary>A WGS84 position. Fields are always named, so latitude and longitude are never swapped.</summary>
public sealed record LatLng(double Lat, double Lng);

/// <summary>What a festival zone is for.</summary>
public enum ZoneKind
{
    /// <summary>Resources may be placed here.</summary>
    Authorized,

    /// <summary>A stage area; resources may be placed here.</summary>
    Stage,

    /// <summary>Nothing may be placed here (for example backstage).</summary>
    Forbidden,
}

/// <summary>The part of a zone the placement rule needs.</summary>
public sealed record ZoneShape(ZoneKind Kind, bool IsActive, IReadOnlyList<LatLng> Polygon);

/// <summary>
/// Geometry of the festival, evaluated on the server and in memory. The same functions serve
/// placement, the quest draft validator and presence.
/// </summary>
public static class Geo
{
    private const double EarthRadiusMeters = 6_371_000;

    /// <summary>Ray casting: counts how many polygon edges a ray from the point crosses.</summary>
    public static bool IsInside(LatLng point, IReadOnlyList<LatLng> polygon)
    {
        if (polygon.Count < 3)
        {
            return false;
        }

        var inside = false;
        for (int i = 0, j = polygon.Count - 1; i < polygon.Count; j = i++)
        {
            var a = polygon[i];
            var b = polygon[j];
            var crosses = (a.Lat > point.Lat) != (b.Lat > point.Lat)
                && point.Lng < (b.Lng - a.Lng) * (point.Lat - a.Lat) / (b.Lat - a.Lat) + a.Lng;
            if (crosses)
            {
                inside = !inside;
            }
        }

        return inside;
    }

    /// <summary>
    /// A point is allowed when it lies in at least one active zone that accepts resources and in no
    /// active forbidden zone. With no usable zone, nothing is allowed.
    /// </summary>
    public static bool IsPlacementAllowed(LatLng point, IEnumerable<ZoneShape> zones)
    {
        var allowed = false;
        foreach (var zone in zones)
        {
            if (!zone.IsActive || !IsInside(point, zone.Polygon))
            {
                continue;
            }

            if (zone.Kind == ZoneKind.Forbidden)
            {
                return false;
            }

            allowed = true;
        }

        return allowed;
    }

    /// <summary>Straight-line distance between two positions (haversine), in metres.</summary>
    public static double DistanceMeters(LatLng from, LatLng to)
    {
        var dLat = ToRadians(to.Lat - from.Lat);
        var dLng = ToRadians(to.Lng - from.Lng);
        var h = Math.Pow(Math.Sin(dLat / 2), 2)
            + Math.Cos(ToRadians(from.Lat)) * Math.Cos(ToRadians(to.Lat)) * Math.Pow(Math.Sin(dLng / 2), 2);
        return 2 * EarthRadiusMeters * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>The position reached from an origin by moving east and north by the given metres.</summary>
    public static LatLng Offset(LatLng origin, double eastMeters, double northMeters)
    {
        var lat = origin.Lat + ToDegrees(northMeters / EarthRadiusMeters);
        var lng = origin.Lng + ToDegrees(eastMeters / (EarthRadiusMeters * Math.Cos(ToRadians(origin.Lat))));
        return new LatLng(lat, lng);
    }

    /// <summary>How far east and north of an origin a position lies, in metres. The inverse of <see cref="Offset"/>.</summary>
    public static (double East, double North) MetersFrom(LatLng origin, LatLng point) => (
        ToRadians(point.Lng - origin.Lng) * EarthRadiusMeters * Math.Cos(ToRadians(origin.Lat)),
        ToRadians(point.Lat - origin.Lat) * EarthRadiusMeters);

    /// <summary>
    /// The same place seen from a new origin: what lay 10 m east of <paramref name="from"/> lies
    /// 10 m east of <paramref name="to"/>. Used to move a whole site without bending its shapes.
    /// </summary>
    public static LatLng Rebase(LatLng point, LatLng from, LatLng to)
    {
        var (east, north) = MetersFrom(from, point);
        return Offset(to, east, north);
    }

    private static double ToRadians(double degrees) => degrees * Math.PI / 180;

    private static double ToDegrees(double radians) => radians * 180 / Math.PI;
}
