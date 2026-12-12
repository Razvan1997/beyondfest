using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

/// <summary>What a catalog resource gives, for the organizer's palette.</summary>
public sealed record CatalogItemView(string Key, string Name, Rarity Rarity, int Value);

public sealed record CatalogEntryView(
    string Key, ResourceKind Kind, string Name, string AssetKey, int DefaultRadiusMeters, CatalogItemView? Item);

/// <summary>A placed resource as the organizer sees it, drafts and disabled ones included.</summary>
public sealed record SpawnView(
    Guid Id,
    string ResourceKey,
    ResourceKind Kind,
    string Name,
    string AssetKey,
    LatLng Position,
    int RadiusMeters,
    SpawnStatus Status,
    Guid ZoneId,
    DateTime CreatedUtc,
    DateTime? PublishedUtc);

/// <summary>The editable world: everything, including zones that are switched off and unpublished drafts.</summary>
public sealed record AdminWorldResponse(
    FestivalView Festival,
    IReadOnlyList<ZoneView> Zones,
    IReadOnlyList<SpawnView> Spawns,
    IReadOnlyList<CatalogEntryView> Catalog,
    int UnpublishedChanges,
    DateTime ServerUtc);

/// <summary>Where to put which catalog resource. The server decides everything else.</summary>
public sealed record PlaceSpawnRequest(string ResourceKey, LatLng Position);

public sealed record RemoveSpawnRequest(Guid SpawnId);

public static class AdminWorldEndpoints
{
    public static void MapAdminWorld(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapGet("/world", GetWorld).WithName("GetAdminWorld");
        admin.MapPost("/spawns", PlaceSpawn).WithName("PlaceSpawn");
        admin.MapPost("/spawns/remove", RemoveSpawn).WithName("RemoveSpawn");
        admin.MapPost("/world/publish", Publish).WithName("PublishWorld");
    }

    private static async Task<Results<Ok<AdminWorldResponse>, UnauthorizedHttpResult>> GetWorld(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        return festival is null
            ? TypedResults.Unauthorized()
            : TypedResults.Ok(await SnapshotAsync(festival, db, time, cancellation));
    }

    /// <summary>Places a resource as a draft. The position must pass the zone rule, checked here on the server.</summary>
    private static async Task<Results<Ok<SpawnView>, BadRequest<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> PlaceSpawn(
        PlaceSpawnRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var resource = Catalog.FindResource(request.ResourceKey);
        if (resource is null)
        {
            return TypedResults.BadRequest(ApiError.Of(
                ApiErrorCode.UnknownResource, "Resursa aleasă nu există în catalog."));
        }

        var placement = PlacementRules.Evaluate(request.Position, festival.Zones);
        if (placement.Verdict == PlacementVerdict.Forbidden)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementForbidden, $"Nu se poate plasa în {placement.Zone!.Name}."));
        }

        if (placement.Verdict == PlacementVerdict.OutsideZones)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementOutsideZones, "Aici nu e nicio zonă autorizată. Poți plasa doar în zonele festivalului."));
        }

        var spawn = new Spawn
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            ResourceKey = resource.Key,
            Lat = request.Position.Lat,
            Lng = request.Position.Lng,
            RadiusMeters = resource.DefaultRadiusMeters,
            Status = SpawnStatus.Draft,
            ZoneId = placement.Zone!.Id,
            CreatedUtc = time.GetUtcNow().UtcDateTime,
        };
        db.Spawns.Add(spawn);
        await db.SaveChangesAsync(cancellation);

        return TypedResults.Ok(ToView(spawn, resource));
    }

    /// <summary>
    /// Takes a resource off the map. A draft is deleted; a published one is disabled and kept,
    /// so what players already received from it stays explained.
    /// </summary>
    private static async Task<Results<Ok<AdminWorldResponse>, NotFound<ApiError>, UnauthorizedHttpResult>> RemoveSpawn(
        RemoveSpawnRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var spawn = await db.Spawns.SingleOrDefaultAsync(
            s => s.Id == request.SpawnId && s.FestivalId == festival.Id, cancellation);
        if (spawn is null)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.SpawnNotFound, "Resursa nu mai e pe hartă."));
        }

        var wasPublished = spawn.Status == SpawnStatus.Published;
        if (spawn.Status == SpawnStatus.Draft)
        {
            db.Spawns.Remove(spawn);
        }
        else
        {
            spawn.Status = SpawnStatus.Disabled;
        }

        await db.SaveChangesAsync(cancellation);

        // The notice goes out only after the change is saved.
        if (wasPublished)
        {
            await notifier.WorldChangedAsync(festival.Id);
        }

        return TypedResults.Ok(await SnapshotAsync(festival, db, time, cancellation));
    }

    /// <summary>Makes every draft visible to participants, in one step, and tells the connected clients.</summary>
    private static async Task<Results<Ok<AdminWorldResponse>, UnauthorizedHttpResult>> Publish(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier, CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var now = time.GetUtcNow().UtcDateTime;
        var published = await db.Spawns
            .Where(spawn => spawn.FestivalId == festival.Id && spawn.Status == SpawnStatus.Draft)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(spawn => spawn.Status, SpawnStatus.Published)
                    .SetProperty(spawn => spawn.PublishedUtc, now),
                cancellation);

        if (published > 0)
        {
            await notifier.WorldChangedAsync(festival.Id);
        }

        return TypedResults.Ok(await SnapshotAsync(festival, db, time, cancellation));
    }

    private static async Task<AdminWorldResponse> SnapshotAsync(
        Festival festival, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        var spawns = await db.Spawns.AsNoTracking()
            .Where(spawn => spawn.FestivalId == festival.Id)
            .OrderBy(spawn => spawn.CreatedUtc)
            .ToListAsync(cancellation);

        var views = spawns
            .Select(spawn => Catalog.FindResource(spawn.ResourceKey) is { } resource ? ToView(spawn, resource) : null)
            .OfType<SpawnView>()
            .ToList();

        return new AdminWorldResponse(
            WorldEndpoints.ToView(festival),
            WorldEndpoints.ToViews(festival.Zones),
            views,
            Catalog.Resources.Select(ToEntry).ToList(),
            views.Count(view => view.Status == SpawnStatus.Draft),
            time.GetUtcNow().UtcDateTime);
    }

    private static CatalogEntryView ToEntry(ResourceDefinition resource)
    {
        var item = Catalog.FindItem(resource.ItemKey);
        return new CatalogEntryView(
            resource.Key, resource.Kind, resource.Name, resource.AssetKey, resource.DefaultRadiusMeters,
            item is null ? null : new CatalogItemView(item.Key, item.Name, item.Rarity, item.Value));
    }

    private static SpawnView ToView(Spawn spawn, ResourceDefinition resource) => new(
        spawn.Id,
        spawn.ResourceKey,
        resource.Kind,
        resource.Name,
        resource.AssetKey,
        new LatLng(spawn.Lat, spawn.Lng),
        spawn.RadiusMeters,
        spawn.Status,
        spawn.ZoneId,
        spawn.CreatedUtc,
        spawn.PublishedUtc);
}
