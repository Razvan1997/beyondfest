using System.Security.Cryptography;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Inventory;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// Where the demo festival is laid out when it is first created (section "Festival"): Halo Events
/// Center, on the Romexpo grounds in Bucharest, where the contest takes place. Afterwards the organizer moves the site
/// from the console and the saved centre is the one that counts.
/// </summary>
public sealed class FestivalSiteSettings
{
    public double CenterLat { get; set; } = 44.4762178;

    public double CenterLng { get; set; } = 26.0631944;
}

/// <summary>Identifiers that stay the same every time the demo data is recreated.</summary>
public static class SeedIds
{
    public static Guid For(string name) => new(MD5.HashData(Encoding.UTF8.GetBytes(name)));
}

/// <summary>
/// The fictional demo festival: "BeyondFest Demo", with its zones as polygons around a configurable
/// centre. Artists, partners and zones are invented test data.
/// </summary>
public static class FestivalSeed
{
    public const string EventCode = "BF-DEMO";

    public static readonly Guid FestivalId = SeedIds.For("festival:beyondfest-demo");

    private sealed record ZoneLayout(string Key, string Name, ZoneKind Kind, (double East, double North)[] Corners);

    /// <summary>True for the zones the festival comes with. The prepared scenarios name them by key, so they are never removed.</summary>
    public static bool IsPreparedZone(string key) => Layout.Any(layout => layout.Key == key);

    /// <summary>
    /// The site outline, in metres east and north of the centre. Zones are at least 40 m wide:
    /// a phone's position is often 20 m off, more so indoors.
    /// </summary>
    private static readonly (double East, double North)[] PerimeterCorners =
        [(-105, -75), (105, -75), (105, 75), (-105, 75)];

    private static readonly ZoneLayout[] Layout =
    [
        new("main-stage", "Main Stage", ZoneKind.Stage, [(-95, 15), (-25, 15), (-25, 68), (-95, 68)]),
        new("discovery-stage", "Discovery Stage", ZoneKind.Stage, [(25, 15), (95, 15), (95, 68), (25, 68)]),
        new("chill-zone", "Chill Zone", ZoneKind.Authorized, [(-95, -68), (-45, -68), (-28, -48), (-28, -8), (-95, -8)]),
        new("sponsor-corner", "Zona Partenerilor", ZoneKind.Authorized, [(40, -68), (95, -68), (95, -8), (28, -8), (28, -50)]),
        new("prize-point", "Punct de premii", ZoneKind.Authorized, [(-20, -68), (20, -68), (20, -28), (-20, -28)]),
        // The walkways between the areas, as one cross-shaped zone around the centre: wherever the
        // organizer stands after bringing the site to their position, a resource can be put down.
        new("central-alley", "Aleea centrală", ZoneKind.Authorized,
        [
            (-95, -6), (-24, -6), (-24, -26), (24, -26), (24, -6), (95, -6),
            (95, 13), (24, 13), (24, 24), (-24, 24), (-24, 13), (-95, 13),
        ]),
        new("backstage", "Backstage", ZoneKind.Forbidden, [(-20, 28), (20, 28), (20, 68), (-20, 68)]),
    ];

    public static Guid ZoneId(string key) => SeedIds.For($"zone:{key}");

    /// <summary>
    /// Creates the festival around the given centre when it is missing. An existing festival keeps
    /// the centre it was saved with (the organizer may have moved it) and only gets the zones of the
    /// layout it does not have yet; players and everything they own are left untouched.
    /// </summary>
    public static void Apply(AppDbContext db, LatLng center)
    {
        ApplyFestival(db, center);
        ApplyPrizeStock(db);
        ExchangeSeed.Apply(db, FestivalId);
    }

    /// <summary>
    /// Adds the stock of each catalog prize when it is missing. An existing row is never rewritten:
    /// restarting the server must not refill what was already given out.
    /// </summary>
    private static void ApplyPrizeStock(AppDbContext db)
    {
        var existing = db.PrizeStocks.Where(stock => stock.FestivalId == FestivalId).Select(stock => stock.PrizeKey).ToHashSet();
        foreach (var prize in Catalog.Prizes.Where(prize => !existing.Contains(prize.Key)))
        {
            db.PrizeStocks.Add(new PrizeStock { FestivalId = FestivalId, PrizeKey = prize.Key, Total = prize.Stock, Granted = 0 });
        }

        db.SaveChanges();
    }

    private static void ApplyFestival(AppDbContext db, LatLng center)
    {
        var festival = db.Festivals.Include(f => f.Zones).SingleOrDefault(f => f.Id == FestivalId);
        if (festival is null)
        {
            festival = new Festival
            {
                Id = FestivalId,
                Name = "BeyondFest Demo",
                EventCode = EventCode,
                // Covers the build day and the demo day, so the festival is never "over" on stage.
                StartsUtc = new DateTime(2026, 12, 12, 8, 0, 0, DateTimeKind.Utc),
                EndsUtc = new DateTime(2026, 12, 14, 22, 0, 0, DateTimeKind.Utc),
                TimeZoneId = "Europe/Bucharest",
            };
            festival.CenterLat = center.Lat;
            festival.CenterLng = center.Lng;
            festival.Perimeter = Place(center, PerimeterCorners);
            db.Festivals.Add(festival);
        }
        else if (Layout.All(layout => festival.Zones.Any(zone => zone.Key == layout.Key)))
        {
            return;
        }

        var saved = new LatLng(festival.CenterLat, festival.CenterLng);
        for (var index = 0; index < Layout.Length; index++)
        {
            var layout = Layout[index];
            if (festival.Zones.Any(zone => zone.Key == layout.Key))
            {
                continue;
            }

            festival.Zones.Add(new Zone
            {
                Id = ZoneId(layout.Key),
                FestivalId = festival.Id,
                Key = layout.Key,
                Name = layout.Name,
                Kind = layout.Kind,
                SortOrder = index,
                Polygon = Place(saved, layout.Corners),
            });
        }

        db.SaveChanges();
    }

    private static List<LatLng> Place(LatLng center, (double East, double North)[] corners) =>
        corners.Select(corner => Geo.Offset(center, corner.East, corner.North)).ToList();
}
