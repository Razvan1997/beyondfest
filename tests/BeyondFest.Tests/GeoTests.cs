using BeyondFest.Server.Features.World;

namespace BeyondFest.Tests;

public sealed class GeoTests
{
    private static readonly LatLng Origin = new(44.4355, 26.1025);

    /// <summary>A rectangle given in metres east/north of the origin.</summary>
    private static List<LatLng> Rectangle(double west, double south, double east, double north) =>
    [
        Geo.Offset(Origin, west, south),
        Geo.Offset(Origin, east, south),
        Geo.Offset(Origin, east, north),
        Geo.Offset(Origin, west, north),
    ];

    [Fact]
    public void Point_inside_a_rectangle_is_inside()
    {
        var zone = Rectangle(0, 0, 40, 30);

        Assert.True(Geo.IsInside(Geo.Offset(Origin, 20, 15), zone));
    }

    [Theory]
    [InlineData(-1, 15)]
    [InlineData(41, 15)]
    [InlineData(20, -1)]
    [InlineData(20, 31)]
    public void Point_just_outside_a_rectangle_is_outside(double east, double north)
    {
        var zone = Rectangle(0, 0, 40, 30);

        Assert.False(Geo.IsInside(Geo.Offset(Origin, east, north), zone));
    }

    [Fact]
    public void Point_in_the_notch_of_a_concave_polygon_is_outside()
    {
        // An L shape: the square 20..40 east, 20..40 north is cut out.
        List<LatLng> zone =
        [
            Geo.Offset(Origin, 0, 0),
            Geo.Offset(Origin, 40, 0),
            Geo.Offset(Origin, 40, 20),
            Geo.Offset(Origin, 20, 20),
            Geo.Offset(Origin, 20, 40),
            Geo.Offset(Origin, 0, 40),
        ];

        Assert.True(Geo.IsInside(Geo.Offset(Origin, 10, 30), zone));
        Assert.False(Geo.IsInside(Geo.Offset(Origin, 30, 30), zone));
    }

    [Fact]
    public void Fewer_than_three_points_is_never_a_zone()
    {
        List<LatLng> line = [Geo.Offset(Origin, 0, 0), Geo.Offset(Origin, 40, 0)];

        Assert.False(Geo.IsInside(Geo.Offset(Origin, 20, 0), line));
    }

    [Fact]
    public void Placement_is_allowed_only_inside_an_active_authorized_zone()
    {
        var zones = new[] { new ZoneShape(ZoneKind.Stage, true, Rectangle(0, 0, 40, 30)) };

        Assert.True(Geo.IsPlacementAllowed(Geo.Offset(Origin, 20, 15), zones));
        Assert.False(Geo.IsPlacementAllowed(Geo.Offset(Origin, 80, 15), zones));
    }

    [Fact]
    public void A_forbidden_zone_wins_over_an_authorized_zone_it_overlaps()
    {
        var zones = new[]
        {
            new ZoneShape(ZoneKind.Authorized, true, Rectangle(0, 0, 40, 30)),
            new ZoneShape(ZoneKind.Forbidden, true, Rectangle(30, 0, 60, 30)),
        };

        Assert.True(Geo.IsPlacementAllowed(Geo.Offset(Origin, 10, 15), zones));
        Assert.False(Geo.IsPlacementAllowed(Geo.Offset(Origin, 35, 15), zones));
    }

    [Fact]
    public void An_inactive_zone_allows_nothing_and_no_zones_allow_nothing()
    {
        var inactive = new[] { new ZoneShape(ZoneKind.Authorized, false, Rectangle(0, 0, 40, 30)) };
        var point = Geo.Offset(Origin, 20, 15);

        Assert.False(Geo.IsPlacementAllowed(point, inactive));
        Assert.False(Geo.IsPlacementAllowed(point, []));
    }

    [Fact]
    public void Distance_matches_the_offset_it_was_built_from()
    {
        var distance = Geo.DistanceMeters(Origin, Geo.Offset(Origin, 30, 40));

        Assert.InRange(distance, 49.9, 50.1);
    }
}
