using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Quests;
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
/// <summary>
/// A zone of the festival. <c>Prepared</c>: it came with the festival (the prepared scenarios name
/// it by key), so the organizer can rename, redraw or switch it off but not remove it.
/// </summary>
public sealed record ZoneView(
    Guid Id, string Key, string Name, ZoneKind Kind, bool IsActive, IReadOnlyList<LatLng> Polygon, bool Prepared = false);

/// <summary>
/// A published resource on the map, as a participant sees it. <c>ClaimedByMe</c> is true when the
/// caller has already taken it (an opened chest stays on the map, marked as collected).
/// <c>AvailableFromUtc</c>: set only while a chest's hour has not come yet by the server's clock;
/// until then it is shown where it will appear and cannot be opened. <c>Exhausted</c>: as many
/// participants as the organizer allowed have opened it and the caller is not one of them. How
/// many opened it is never sent.
/// </summary>
public sealed record SpawnMarker(
    Guid Id,
    ResourceKind Kind,
    string Name,
    string AssetKey,
    LatLng Position,
    int RadiusMeters,
    Guid ZoneId,
    bool ClaimedByMe,
    DateTime? AvailableFromUtc,
    bool Exhausted);

/// <summary>
/// A snapshot of what participants can see. <c>ServerUtc</c> is the only clock the game goes by.
/// <c>Announcements</c>: the organizer's notes on the map that are shown at this moment.
/// <c>NextChangeUtc</c>: the next moment at which this snapshot changes by itself (a chest's hour
/// comes, an announcement starts or stops being shown), or null; the client reads the world again then.
/// </summary>
public sealed record WorldResponse(
    FestivalView Festival,
    IReadOnlyList<ZoneView> Zones,
    IReadOnlyList<SpawnMarker> Spawns,
    DateTime ServerUtc,
    IReadOnlyList<AnnouncementView> Announcements,
    DateTime? NextChangeUtc);

public static class WorldEndpoints
{
    public static void MapWorld(this IEndpointRouteBuilder app)
    {
        // Only what is published: zones that are switched on and resources the organizer has published.
        app.MapGet("/api/world", GetWorld).WithName("GetWorld").RequireAuthorization(AuthNames.PlayerPolicy);
    }

    private static async Task<Results<Ok<WorldResponse>, UnauthorizedHttpResult>> GetWorld(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        var festival = await LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var spawns = await db.Spawns.AsNoTracking()
            .Where(spawn => spawn.FestivalId == festival.Id && spawn.Status == SpawnStatus.Published)
            .OrderBy(spawn => spawn.CreatedUtc)
            .ToListAsync(cancellation);

        var now = time.GetUtcNow().UtcDateTime;
        var playerId = user.PlayerId();

        // What a quest placed is there only for the participants who accepted that quest.
        var quests = playerId is null ? [] : await QuestProgress.AcceptedOpenQuestIdsAsync(db, playerId.Value, now, cancellation);
        spawns = spawns.Where(spawn => spawn.QuestId is not { } questId || quests.Contains(questId)).ToList();

        var claimed = playerId is null
            ? []
            : (await db.Claims.AsNoTracking()
                .Where(claim => claim.PlayerId == playerId)
                .Select(claim => claim.SpawnId)
                .ToListAsync(cancellation)).ToHashSet();

        // Counted only for the chests that have a limit; the participant gets a yes or no, never the number.
        var limited = spawns.Where(spawn => spawn.MaxClaims is not null).Select(spawn => spawn.Id).ToList();
        var opened = limited.Count == 0
            ? []
            : await db.Claims.AsNoTracking()
                .Where(claim => limited.Contains(claim.SpawnId))
                .GroupBy(claim => claim.SpawnId)
                .Select(group => new { SpawnId = group.Key, Count = group.Count() })
                .ToDictionaryAsync(row => row.SpawnId, row => row.Count, cancellation);

        var announcements = await AnnouncementEndpoints.LoadAsync(db, festival.Id, cancellation);

        // What changes by the clock alone: hours still to come of what this participant can see.
        var upcoming = spawns.Select(spawn => spawn.AvailableFromUtc)
            .Concat(announcements.Select(announcement => announcement.VisibleFromUtc))
            .Concat(announcements.Select(announcement => announcement.VisibleUntilUtc))
            .Where(moment => moment > now)
            .ToList();

        return TypedResults.Ok(new WorldResponse(
            ToView(festival),
            ToViews(festival.Zones.Where(zone => zone.IsActive)),
            spawns
                .Select(spawn => ToMarker(spawn, claimed.Contains(spawn.Id), opened.GetValueOrDefault(spawn.Id), now))
                .OfType<SpawnMarker>()
                .ToList(),
            now,
            announcements.Where(announcement => announcement.IsVisibleAt(now)).Select(AnnouncementEndpoints.ToView).ToList(),
            upcoming.Count == 0 ? null : upcoming.Min()));
    }

    /// <summary>The festival of the caller's session, with its zones.</summary>
    public static async Task<Festival?> LoadFestivalAsync(ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation) =>
        user.FestivalId() is { } festivalId
            ? await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleOrDefaultAsync(f => f.Id == festivalId, cancellation)
            : null;

    public static FestivalView ToView(Festival festival) => new(
        festival.Id,
        festival.Name,
        festival.StartsUtc,
        festival.EndsUtc,
        festival.TimeZoneId,
        new LatLng(festival.CenterLat, festival.CenterLng),
        festival.Perimeter);

    public static List<ZoneView> ToViews(IEnumerable<Zone> zones) => zones
        .OrderBy(zone => zone.SortOrder)
        .Select(zone => new ZoneView(
            zone.Id, zone.Key, zone.Name, zone.Kind, zone.IsActive, zone.Polygon, FestivalSeed.IsPreparedZone(zone.Key)))
        .ToList();

    /// <summary>Null when the placed resource is no longer in the catalog: such a row is simply not shown.</summary>
    private static SpawnMarker? ToMarker(Spawn spawn, bool claimedByMe, int opened, DateTime now) =>
        Catalog.FindResource(spawn.ResourceKey) is { } resource
            ? new SpawnMarker(
                spawn.Id, resource.Kind, resource.Name, resource.AssetKey,
                new LatLng(spawn.Lat, spawn.Lng), spawn.RadiusMeters, spawn.ZoneId, claimedByMe,
                spawn.IsNotYetAvailable(now) ? spawn.AvailableFromUtc : null,
                !claimedByMe && spawn.MaxClaims is { } limit && opened >= limit)
            : null;
}
