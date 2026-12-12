using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

public sealed record FestivalView(
    Guid Id,
    string Name,
    DateTime StartsUtc,
    DateTime EndsUtc,
    string TimeZoneId,
    LatLng Center,
    IReadOnlyList<LatLng> Perimeter);

/// <summary>A zone as a polygon: an ordered list of named lat/lng points (WGS84).</summary>
public sealed record ZoneView(Guid Id, string Key, string Name, ZoneKind Kind, bool IsActive, IReadOnlyList<LatLng> Polygon);

/// <summary>A snapshot of the festival. <c>ServerUtc</c> is the only clock the game goes by.</summary>
public sealed record WorldResponse(FestivalView Festival, IReadOnlyList<ZoneView> Zones, DateTime ServerUtc);

public static class WorldEndpoints
{
    public static void MapWorld(this IEndpointRouteBuilder app)
    {
        // What participants see: only zones that are switched on.
        app.MapGet("/api/world", (ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation) =>
                ReadAsync(user, db, time, includeInactive: false, cancellation))
            .WithName("GetWorld")
            .RequireAuthorization(AuthNames.PlayerPolicy);

        // What the organizer edits: everything, including zones that are switched off.
        app.MapGet("/api/admin/world", (ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation) =>
                ReadAsync(user, db, time, includeInactive: true, cancellation))
            .WithName("GetAdminWorld")
            .RequireAuthorization(AuthNames.AdminPolicy);
    }

    private static async Task<Results<Ok<WorldResponse>, UnauthorizedHttpResult>> ReadAsync(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, bool includeInactive, CancellationToken cancellation)
    {
        var festival = user.FestivalId() is { } festivalId
            ? await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleOrDefaultAsync(f => f.Id == festivalId, cancellation)
            : null;
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var zones = festival.Zones
            .Where(zone => includeInactive || zone.IsActive)
            .OrderBy(zone => zone.SortOrder)
            .Select(zone => new ZoneView(zone.Id, zone.Key, zone.Name, zone.Kind, zone.IsActive, zone.Polygon))
            .ToList();

        var view = new FestivalView(
            festival.Id,
            festival.Name,
            festival.StartsUtc,
            festival.EndsUtc,
            festival.TimeZoneId,
            new LatLng(festival.CenterLat, festival.CenterLng),
            festival.Perimeter);

        return TypedResults.Ok(new WorldResponse(view, zones, time.GetUtcNow().UtcDateTime));
    }
}
