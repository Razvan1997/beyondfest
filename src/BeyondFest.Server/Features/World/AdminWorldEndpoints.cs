using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// A placeable resource of the catalog. For a chest, <c>DefaultTokens</c> and <c>DefaultPrizeKey</c>
/// are only what the catalog proposes: the organizer chooses the content when placing it.
/// </summary>
public sealed record CatalogEntryView(
    string Key, ResourceKind Kind, string Name, string AssetKey, int DefaultRadiusMeters, int DefaultTokens, string? DefaultPrizeKey);

/// <summary>
/// A real-world prize the organizer can put in a chest, with how many were given out of the stock.
/// <c>IsDemo</c>: fictional, labelled as such in the interface.
/// </summary>
public sealed record PrizeView(
    string Key, string Name, string Sponsor, string PickupZoneName, bool IsDemo, int Stock, int Granted, string AssetKey);

/// <summary>The limits the server enforces on what a chest may hold.</summary>
public sealed record ContentRules(int MinChestTokens, int MaxChestTokens);

/// <summary>The range the organizer may choose from when limiting how many participants open a chest.</summary>
public sealed record ClaimLimitRules(int Lowest, int Highest);

/// <summary>
/// A placed resource as the organizer sees it, drafts and disabled ones included.
/// <c>QuestId</c>: set when a quest placed it; such a resource leaves the map with its quest.
/// <c>AvailableFromUtc</c>: the hour a chest starts to give its content, or null (at once).
/// <c>MaxClaims</c>: how many participants may open it, or null (everybody); <c>ClaimCount</c> says how many did.
/// </summary>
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
    int Tokens,
    string? PrizeKey,
    DateTime CreatedUtc,
    DateTime? PublishedUtc,
    int ClaimCount,
    Guid? QuestId,
    DateTime? AvailableFromUtc,
    int? MaxClaims);

/// <summary>
/// Live counters of the festival, counted from the saved rows when read.
/// <c>DemoLocationClaims</c>: how many of the claims were unlocked from a demo location, not from the GPS.
/// </summary>
public sealed record WorldStats(int Players, int Claims, int DemoLocationClaims, int PrizesGranted);

/// <summary>
/// The editable world: everything, including zones that are switched off and unpublished drafts.
/// <c>Announcements</c>: every announcement pinned on the map, also the ones not shown yet or no longer shown.
/// <c>ZoneRules</c>: the limits a drawn zone must keep.
/// </summary>
public sealed record AdminWorldResponse(
    FestivalView Festival,
    IReadOnlyList<ZoneView> Zones,
    IReadOnlyList<SpawnView> Spawns,
    IReadOnlyList<CatalogEntryView> Catalog,
    IReadOnlyList<PrizeView> Prizes,
    ContentRules Rules,
    int UnpublishedChanges,
    WorldStats Stats,
    DateTime ServerUtc,
    ClaimLimitRules ClaimLimits,
    IReadOnlyList<AnnouncementView> Announcements,
    AnnouncementRules AnnouncementRules,
    ZoneRules ZoneRules);

/// <summary>
/// What the organizer puts in a chest: how many tokens and, optionally, one prize of the catalog.
/// <c>AvailableFromUtc</c>: the hour it appears for participants (a moment in UTC, inside the
/// festival's dates), left out for "at once". <c>MaxClaims</c>: how many participants may open it,
/// left out for "everybody".
/// </summary>
public sealed record SpawnContent(int Tokens, string? PrizeKey = null, DateTime? AvailableFromUtc = null, int? MaxClaims = null);

/// <summary>
/// Where to put which catalog resource and, for a chest, what it holds (left out: the catalog's
/// proposal). The server checks the content against its limits and decides everything else.
/// </summary>
public sealed record PlaceSpawnRequest(string ResourceKey, LatLng Position, SpawnContent? Content = null);

public sealed record RemoveSpawnRequest(Guid SpawnId);

/// <summary>Where the organizer dragged a resource on the map. The server checks the new place like a new placement.</summary>
public sealed record MoveSpawnRequest(Guid SpawnId, LatLng Position);

public static class AdminWorldEndpoints
{
    public static void MapAdminWorld(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapGet("/world", GetWorld).WithName("GetAdminWorld");
        admin.MapPost("/spawns", PlaceSpawn).WithName("PlaceSpawn");
        admin.MapPost("/spawns/remove", RemoveSpawn).WithName("RemoveSpawn");
        admin.MapPost("/spawns/move", MoveSpawn).WithName("MoveSpawn");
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
        // One transaction from reading the zones to saving: a zone change waits for it, or it waits for the zone change.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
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

        // Only a chest's content is the organizer's choice; tokens on the ground and NPCs keep the catalog's.
        var tokens = resource.DefaultTokens;
        var prizeKey = resource.DefaultPrizeKey;
        DateTime? availableFromUtc = null;
        int? maxClaims = null;
        if (resource.Kind == ResourceKind.Chest && request.Content is { } content)
        {
            if (content.Tokens < Catalog.MinChestTokens || content.Tokens > Catalog.MaxChestTokens)
            {
                return TypedResults.UnprocessableEntity(ApiError.Of(
                    ApiErrorCode.ContentNotAllowed,
                    $"Un cufăr poate avea între {Catalog.MinChestTokens} și {Catalog.MaxChestTokens} de jetoane."));
            }

            if (content.PrizeKey is not null && Catalog.FindPrize(content.PrizeKey) is null)
            {
                return TypedResults.BadRequest(ApiError.Of(ApiErrorCode.UnknownPrize, "Premiul ales nu există în catalog."));
            }

            if (content.MaxClaims is { } limit && (limit < Catalog.MinChestClaims || limit > Catalog.MaxChestClaims))
            {
                return TypedResults.UnprocessableEntity(ApiError.Of(
                    ApiErrorCode.ContentNotAllowed,
                    $"Un cufăr poate fi deschis de cel puțin {Catalog.MinChestClaims} și cel mult {Catalog.MaxChestClaims} de participanți."));
            }

            if (content.AvailableFromUtc is { } from)
            {
                // A moment without a time zone could mean two different hours: it is not guessed.
                if (from.Kind == DateTimeKind.Unspecified)
                {
                    return TypedResults.UnprocessableEntity(ApiError.Of(
                        ApiErrorCode.ContentNotAllowed, "Ora de apariție trebuie trimisă ca moment UTC (ISO 8601, cu „Z”)."));
                }

                from = from.ToUniversalTime();
                if (from < festival.StartsUtc || from > festival.EndsUtc)
                {
                    return TypedResults.UnprocessableEntity(ApiError.Of(
                        ApiErrorCode.ContentNotAllowed,
                        $"Ora de apariție trebuie să fie în timpul festivalului: între {FestivalTime.DayAndHour(festival.TimeZoneId, festival.StartsUtc)} și {FestivalTime.DayAndHour(festival.TimeZoneId, festival.EndsUtc)}."));
                }

                availableFromUtc = from;
            }

            tokens = content.Tokens;
            prizeKey = content.PrizeKey;
            maxClaims = content.MaxClaims;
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
            Tokens = tokens,
            PrizeKey = prizeKey,
            Status = SpawnStatus.Draft,
            ZoneId = placement.Zone!.Id,
            CreatedUtc = time.GetUtcNow().UtcDateTime,
            AvailableFromUtc = availableFromUtc,
            MaxClaims = maxClaims,
        };
        db.Spawns.Add(spawn);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return TypedResults.Ok(ToView(spawn, resource, claimCount: 0));
    }

    /// <summary>
    /// Moves a resource to another place, checked like a new placement. A published resource moves for
    /// the participants at once: they are told after the change is saved. What was already taken from
    /// it stays taken. An object a quest placed moves only inside its own zone, so the quest's words stay true.
    /// </summary>
    private static async Task<Results<Ok<SpawnView>, NotFound<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> MoveSpawn(
        MoveSpawnRequest request, ClaimsPrincipal user, AppDbContext db, WorldNotifier notifier, CancellationToken cancellation)
    {
        // One transaction from reading the zones to saving, as for a placement.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var spawn = await db.Spawns.SingleOrDefaultAsync(
            s => s.Id == request.SpawnId && s.FestivalId == festival.Id, cancellation);
        var resource = spawn is null ? null : Catalog.FindResource(spawn.ResourceKey);
        if (spawn is null || resource is null || spawn.Status == SpawnStatus.Disabled)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.SpawnNotFound, "Resursa nu mai e pe hartă."));
        }

        var placement = PlacementRules.Evaluate(request.Position, festival.Zones);
        if (placement.Verdict == PlacementVerdict.Forbidden)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementForbidden, $"Nu se poate muta în {placement.Zone!.Name}."));
        }

        if (placement.Verdict == PlacementVerdict.OutsideZones)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementOutsideZones, "Aici nu e nicio zonă autorizată. Poți muta doar în zonele festivalului."));
        }

        if (spawn.QuestId is not null && placement.Zone!.Id != spawn.ZoneId)
        {
            var own = festival.Zones.FirstOrDefault(zone => zone.Id == spawn.ZoneId);
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementForbidden,
                $"Obiectul a fost pus de o misiune: se mută doar în zona misiunii{(own is null ? "" : $" ({own.Name})")}."));
        }

        spawn.Lat = request.Position.Lat;
        spawn.Lng = request.Position.Lng;
        spawn.ZoneId = placement.Zone!.Id;
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        // The notice goes out only after the change is saved; a draft is not on the participants' map yet.
        if (spawn.Status == SpawnStatus.Published)
        {
            await notifier.WorldChangedAsync(festival.Id);
        }

        var claimCount = await db.Claims.CountAsync(claim => claim.SpawnId == spawn.Id, cancellation);
        return TypedResults.Ok(ToView(spawn, resource, claimCount));
    }

    /// <summary>
    /// Takes a resource off the map. A draft is deleted; a published one is disabled and kept,
    /// so what players already received from it stays explained.
    /// </summary>
    private static async Task<Results<Ok<AdminWorldResponse>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> RemoveSpawn(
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

        // What a quest needs stays on the map as long as the quest does.
        if (spawn.QuestId is not null)
        {
            return TypedResults.Conflict(ApiError.Of(
                ApiErrorCode.SpawnInUse, "Obiectul a fost pus de o misiune. Iese de pe hartă odată cu misiunea."));
        }

        var now = time.GetUtcNow().UtcDateTime;
        if (await db.Quests.AnyAsync(
            quest => quest.NpcSpawnId == spawn.Id && quest.Status == QuestStatus.Published && quest.EndsUtc > now, cancellation))
        {
            return TypedResults.Conflict(ApiError.Of(
                ApiErrorCode.SpawnInUse, "Personajul oferă o misiune publicată. Rămâne pe hartă cât ține misiunea."));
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

    /// <summary>
    /// Makes every draft visible to participants, in one step, and tells the connected clients. Each
    /// draft's place is checked again against the zones as they are now: when one is no longer in an
    /// active zone that takes resources, nothing is published and the organizer is told which.
    /// </summary>
    private static async Task<Results<Ok<AdminWorldResponse>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Publish(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var drafts = await db.Spawns.AsNoTracking()
            .Where(spawn => spawn.FestivalId == festival.Id && spawn.Status == SpawnStatus.Draft)
            .ToListAsync(cancellation);
        var stranded = drafts
            .Where(spawn =>
            {
                var at = new LatLng(spawn.Lat, spawn.Lng);
                var own = festival.Zones.FirstOrDefault(zone => zone.Id == spawn.ZoneId);
                return own is null || !own.IsActive || own.Kind == ZoneKind.Forbidden || !Geo.IsInside(at, own.Polygon)
                    || PlacementRules.Evaluate(at, festival.Zones).Verdict != PlacementVerdict.Allowed;
            })
            .ToList();
        if (stranded.Count > 0)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementForbidden,
                $"Nu s-a publicat nimic: {AdminZoneEndpoints.Describe(stranded, "nu mai stă", "nu mai stau", subject: false)} " +
                $"{(stranded.Count == 1 ? "nu mai stă" : "nu mai stau")} într-o zonă unde se pot pune resurse. " +
                "Scoate de pe hartă ce a rămas pe dinafară, pune din nou unde trebuie și apasă iar „Publică”."));
        }

        var now = time.GetUtcNow().UtcDateTime;
        var published = await db.Spawns
            .Where(spawn => spawn.FestivalId == festival.Id && spawn.Status == SpawnStatus.Draft)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(spawn => spawn.Status, SpawnStatus.Published)
                    .SetProperty(spawn => spawn.PublishedUtc, now),
                cancellation);
        await transaction.CommitAsync(cancellation);

        if (published > 0)
        {
            await notifier.WorldChangedAsync(festival.Id);
        }

        return TypedResults.Ok(await SnapshotAsync(festival, db, time, cancellation));
    }

    /// <summary>The organizer's whole view of the festival, read again from the database.</summary>
    public static async Task<AdminWorldResponse> SnapshotAsync(
        Festival festival, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        var spawns = await db.Spawns.AsNoTracking()
            .Where(spawn => spawn.FestivalId == festival.Id)
            .OrderBy(spawn => spawn.CreatedUtc)
            .ToListAsync(cancellation);

        var claims = await db.Claims.AsNoTracking()
            .Where(claim => claim.FestivalId == festival.Id)
            .Select(claim => new { claim.SpawnId, claim.ViaDemoLocation })
            .ToListAsync(cancellation);
        var claimsBySpawn = claims.GroupBy(claim => claim.SpawnId).ToDictionary(group => group.Key, group => group.Count());

        var views = spawns
            .Select(spawn => Catalog.FindResource(spawn.ResourceKey) is { } resource
                ? ToView(spawn, resource, claimsBySpawn.GetValueOrDefault(spawn.Id))
                : null)
            .OfType<SpawnView>()
            .ToList();

        var stocks = await db.PrizeStocks.AsNoTracking()
            .Where(stock => stock.FestivalId == festival.Id)
            .ToDictionaryAsync(stock => stock.PrizeKey, cancellation);
        var zoneNames = festival.Zones.ToDictionary(zone => zone.Key, zone => zone.Name);

        var stats = new WorldStats(
            await db.Players.CountAsync(player => player.FestivalId == festival.Id, cancellation),
            claims.Count,
            claims.Count(claim => claim.ViaDemoLocation),
            stocks.Values.Sum(stock => stock.Granted));

        var prizes = Catalog.Prizes
            .Select(prize => new PrizeView(
                prize.Key,
                prize.Name,
                prize.Sponsor,
                zoneNames.GetValueOrDefault(prize.PickupZoneKey, prize.PickupZoneKey),
                prize.IsDemo,
                stocks.GetValueOrDefault(prize.Key)?.Total ?? 0,
                stocks.GetValueOrDefault(prize.Key)?.Granted ?? 0,
                prize.AssetKey))
            .ToList();

        return new AdminWorldResponse(
            WorldEndpoints.ToView(festival),
            WorldEndpoints.ToViews(festival.Zones),
            views,
            Catalog.Resources.Select(ToEntry).ToList(),
            prizes,
            new ContentRules(Catalog.MinChestTokens, Catalog.MaxChestTokens),
            views.Count(view => view.Status == SpawnStatus.Draft),
            stats,
            time.GetUtcNow().UtcDateTime,
            new ClaimLimitRules(Catalog.MinChestClaims, Catalog.MaxChestClaims),
            (await AnnouncementEndpoints.LoadAsync(db, festival.Id, cancellation)).Select(AnnouncementEndpoints.ToView).ToList(),
            new AnnouncementRules(Announcement.MaxTextLength),
            AdminZoneEndpoints.Rules);
    }

    private static CatalogEntryView ToEntry(ResourceDefinition resource) => new(
        resource.Key, resource.Kind, resource.Name, resource.AssetKey, resource.DefaultRadiusMeters,
        resource.DefaultTokens, resource.DefaultPrizeKey);

    private static SpawnView ToView(Spawn spawn, ResourceDefinition resource, int claimCount) => new(
        spawn.Id,
        spawn.ResourceKey,
        resource.Kind,
        resource.Name,
        resource.AssetKey,
        new LatLng(spawn.Lat, spawn.Lng),
        spawn.RadiusMeters,
        spawn.Status,
        spawn.ZoneId,
        spawn.Tokens,
        spawn.PrizeKey,
        spawn.CreatedUtc,
        spawn.PublishedUtc,
        claimCount,
        spawn.QuestId,
        spawn.AvailableFromUtc,
        spawn.MaxClaims);
}
