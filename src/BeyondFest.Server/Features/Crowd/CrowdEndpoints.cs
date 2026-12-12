using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BeyondFest.Server.Features.Crowd;

/// <summary>Where the phone is now, sent every few seconds while the app is open. Checked, reduced to a zone, then dropped.</summary>
public sealed record CrowdSampleRequest(PositionSample Position);

/// <summary>
/// How many participants are in a zone right now. <c>Active</c> is null when there are some, but fewer
/// than the anonymity threshold; <c>Demo</c> is how many of them are on a demo location (counted in <c>Active</c>).
/// </summary>
public sealed record ZoneCrowdView(Guid ZoneId, int? Active, int Demo);

/// <summary>
/// The organizer's card of one wave. Only what happened after it, measured on the server: chests
/// opened (claims), by how many participants, how many of those on a demo location, how long until
/// the first one, and the zone's count when it started and now. It never claims the wave caused it.
/// While fewer participants than the anonymity threshold opened its chests, those four are null:
/// with the leaderboard next to it, "1 opened, at 0:38" would say who was there.
/// </summary>
public sealed record WaveView(
    Guid Id,
    Guid ZoneId,
    string ZoneName,
    DateTime StartedUtc,
    int Chests,
    int Tokens,
    int ClaimsPerChest,
    int? Opened,
    int? Players,
    int? OpenedViaDemo,
    int? FirstOpenSeconds,
    int? ActiveBefore,
    int? ActiveNow,
    bool Running,
    DateTime? StoppedUtc);

/// <summary>
/// The organizer's live view: participants with the app open, per zone, heard from in the last
/// <c>WindowSeconds</c>; never who they are or where exactly. Counts under <c>AnonymityThreshold</c> are hidden,
/// and <c>Total</c> adds up only the counts shown, so a hidden one cannot be worked out by subtracting;
/// <c>Hidden</c> says how many places (zones, or between zones) are under the threshold.
/// </summary>
public sealed record CrowdView(
    int WindowSeconds,
    int AnonymityThreshold,
    int Total,
    int TotalDemo,
    int Hidden,
    int? BetweenZones,
    IReadOnlyList<ZoneCrowdView> Zones,
    IReadOnlyList<WaveView> Waves,
    DateTime ServerUtc);

/// <summary>"Trimite publicul aici": a few chests and an announcement in one zone, live at once.</summary>
public sealed record StartWaveRequest(Guid ZoneId, int Chests = 3, int Tokens = 10, int ClaimsPerChest = 3, string? Text = null);

public sealed record StopWaveRequest(Guid WaveId);

public static class CrowdEndpoints
{
    /// <summary>The most chests one wave puts in a zone.</summary>
    public const int MaxWaveChests = 6;

    /// <summary>How long the wave's announcement stays on the participants' maps.</summary>
    public static readonly TimeSpan AnnouncementFor = TimeSpan.FromMinutes(20);

    /// <summary>The resource a wave puts down: the plain chest everybody knows.</summary>
    public const string WaveChestKey = "chest_starter";

    /// <summary>Chests of one wave stay at least this far apart, when the zone has room.</summary>
    private const double ChestGapMeters = 6;

    public static void MapCrowd(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/crowd/here", Here).WithName("ReportCrowdSample").RequireAuthorization(AuthNames.PlayerPolicy);

        var admin = app.MapGroup("/api/admin/crowd").RequireAuthorization(AuthNames.AdminPolicy);
        admin.MapGet("", Get).WithName("GetAdminCrowd");
        admin.MapPost("/waves", StartWave).WithName("StartWave");
        admin.MapPost("/waves/stop", StopWave).WithName("StopWave");
    }

    /// <summary>
    /// A participant's phone says where it is. The server keeps only the zone that position falls in
    /// (or "between zones"), and when; outside the festival the participant counts nowhere.
    /// </summary>
    private static async Task<Results<NoContent, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Here(
        CrowdSampleRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IOptions<GameSettings> settings,
        CrowdTracker crowd,
        CancellationToken cancellation)
    {
        if (user.PlayerId() is not { } playerId)
        {
            return TypedResults.Unauthorized();
        }

        var sample = request.Position;
        if (sample.IsDemo && !settings.Value.AllowDemoLocation)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.DemoLocationOff, "Locația demo nu e permisă la acest eveniment."));
        }

        if (!(sample.AccuracyMeters >= 0 && sample.AccuracyMeters <= settings.Value.MaxAccuracyMeters)
            || !double.IsFinite(sample.Lat) || !double.IsFinite(sample.Lng))
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.WeakSignal, $"Semnal GPS slab (±{sample.AccuracyMeters:0} m): poziția nu se numără acum."));
        }

        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var point = new LatLng(sample.Lat, sample.Lng);
        if (!Geo.IsInside(point, festival.Perimeter))
        {
            crowd.Forget(playerId);
            return TypedResults.NoContent();
        }

        var zone = festival.Zones
            .Where(candidate => candidate.IsActive)
            .OrderBy(candidate => candidate.SortOrder)
            .FirstOrDefault(candidate => Geo.IsInside(point, candidate.Polygon));
        crowd.Observe(playerId, festival.Id, zone?.Id, sample.IsDemo, time.GetUtcNow().UtcDateTime);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<CrowdView>, UnauthorizedHttpResult>> Get(
        ClaimsPrincipal user, AppDbContext db, TimeProvider time, IOptions<GameSettings> settings, CrowdTracker crowd, WaveLog waves,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        return festival is null
            ? TypedResults.Unauthorized()
            : TypedResults.Ok(await ViewAsync(festival, db, time, settings.Value, crowd, waves, cancellation));
    }

    /// <summary>
    /// Puts the wave down in one transaction: chests at free spots of the zone, published at once (each
    /// opened through the ordinary claim, once per participant, up to its number of places), and an
    /// announcement in the zone. Participants are told after it is saved.
    /// </summary>
    private static async Task<Results<Ok<CrowdView>, NotFound<ApiError>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> StartWave(
        StartWaveRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IOptions<GameSettings> settings,
        CrowdTracker crowd,
        WaveLog waves,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        if (request.Chests < 1 || request.Chests > MaxWaveChests)
        {
            return Invalid($"Un val are între 1 și {MaxWaveChests} cufere.");
        }

        if (request.Tokens < Catalog.MinChestTokens || request.Tokens > Catalog.MaxChestTokens)
        {
            return Invalid($"Un cufăr poate avea între {Catalog.MinChestTokens} și {Catalog.MaxChestTokens} de jetoane.");
        }

        if (request.ClaimsPerChest < Catalog.MinChestClaims || request.ClaimsPerChest > 50)
        {
            return Invalid("Fiecare cufăr al valului poate fi deschis de 1 până la 50 de festivalieri.");
        }

        var text = string.Join(' ', (request.Text ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (text.Length > Announcement.MaxTextLength)
        {
            return Invalid($"Anunțul poate avea cel mult {Announcement.MaxTextLength} de caractere (are {text.Length}).");
        }

        var resource = Catalog.FindResource(WaveChestKey)!;
        var started = time.GetUtcNow().UtcDateTime;

        // One transaction from reading the zones to saving, as for a placement by hand.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var zone = festival.Zones.FirstOrDefault(candidate => candidate.Id == request.ZoneId);
        if (zone is null || !zone.IsActive)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.ZoneNotFound, "Zona nu mai e activă pe hartă."));
        }

        if (zone.Kind == ZoneKind.Forbidden)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementForbidden, $"În {zone.Name} nu se trimite public: e o zonă interzisă."));
        }

        // A double tap: the wave just started in this zone is the answer, not a second one.
        if (!waves.TryBegin(festival.Id, zone.Id, started))
        {
            return TypedResults.Ok(await ViewAsync(festival, db, time, settings.Value, crowd, waves, cancellation));
        }

        // All of the wave or none of it: a zone with no room for every chest (and the announcement) is refused.
        var spots = FreeSpots(zone, festival.Zones, request.Chests + 1);
        if (spots.Count < request.Chests + 1)
        {
            waves.Release(festival.Id, zone.Id);
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.PlacementOutsideZones, $"În {zone.Name} nu e loc pentru {request.Chests} cufere (zona e prea mică sau acoperită de altă zonă). Încearcă mai puține."));
        }

        var now = time.GetUtcNow().UtcDateTime;
        var chestSpots = spots.Take(request.Chests).ToList();
        var spawns = chestSpots.Select(spot => new Spawn
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            ResourceKey = resource.Key,
            Lat = spot.Lat,
            Lng = spot.Lng,
            RadiusMeters = resource.DefaultRadiusMeters,
            Tokens = request.Tokens,
            PrizeKey = null,
            Status = SpawnStatus.Published,
            ZoneId = zone.Id,
            CreatedUtc = now,
            PublishedUtc = now,
            MaxClaims = request.ClaimsPerChest,
        }).ToList();
        db.Spawns.AddRange(spawns);

        var announcement = new Announcement
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            Text = text.Length > 0 ? text : $"Cufere noi la {zone.Name}! Primii ajunși le deschid.",
            Lat = spots[^1].Lat,
            Lng = spots[^1].Lng,
            ZoneId = zone.Id,
            VisibleUntilUtc = now + AnnouncementFor,
            CreatedUtc = now,
        };
        db.Announcements.Add(announcement);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        waves.Add(new Wave(
            Guid.NewGuid(), festival.Id, zone.Id, now, spawns.Select(spawn => spawn.Id).ToList(), announcement.Id,
            crowd.CountIn(festival.Id, zone.Id, now), request.Tokens, request.ClaimsPerChest));

        // The notice goes out only after the wave is saved.
        await notifier.WorldChangedAsync(festival.Id);
        return TypedResults.Ok(await ViewAsync(festival, db, time, settings.Value, crowd, waves, cancellation));
    }

    /// <summary>Takes the wave's chests that can still be opened off the map, and its announcement. What was opened stays opened.</summary>
    private static async Task<Results<Ok<CrowdView>, NotFound<ApiError>, UnauthorizedHttpResult>> StopWave(
        StopWaveRequest request,
        ClaimsPrincipal user,
        AppDbContext db,
        TimeProvider time,
        IOptions<GameSettings> settings,
        CrowdTracker crowd,
        WaveLog waves,
        WorldNotifier notifier,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var wave = waves.Find(festival.Id, request.WaveId);
        if (wave is null)
        {
            return TypedResults.NotFound(ApiError.Of(
                ApiErrorCode.WaveNotFound, "Valul nu mai e în listă (serverul a repornit). Cuferele lui se scot de pe hartă ca orice cufăr."));
        }

        // The database first, in one transaction and not cut short by a closed request; the card says
        // "stopped" only once the chests are off. A repeated stop finds nothing left and changes nothing.
        var now = time.GetUtcNow().UtcDateTime;
        await using (var transaction = await db.Database.BeginTransactionAsync(CancellationToken.None))
        {
            var disabled = await db.Spawns
                .Where(spawn => wave.SpawnIds.Contains(spawn.Id) && spawn.Status == SpawnStatus.Published)
                .ExecuteUpdateAsync(set => set.SetProperty(spawn => spawn.Status, SpawnStatus.Disabled), CancellationToken.None);
            var removed = await db.Announcements.Where(a => a.Id == wave.AnnouncementId).ExecuteDeleteAsync(CancellationToken.None);
            await transaction.CommitAsync(CancellationToken.None);
            waves.Stop(wave.Id, now);
            if (disabled + removed > 0)
            {
                await notifier.WorldChangedAsync(festival.Id);
            }
        }

        return TypedResults.Ok(await ViewAsync(festival, db, time, settings.Value, crowd, waves, cancellation));
    }

    /// <summary>
    /// Up to <paramref name="count"/> spots inside the zone where a chest may go (the zone itself decides
    /// the placement: not under a forbidden or an earlier zone), spread apart when there is room.
    /// </summary>
    public static List<LatLng> FreeSpots(Zone zone, IReadOnlyList<Zone> zones, int count, Random? random = null)
    {
        random ??= Random.Shared;
        var spots = new List<LatLng>();
        if (zone.Polygon.Count < 3) return spots;

        var minLat = zone.Polygon.Min(p => p.Lat);
        var maxLat = zone.Polygon.Max(p => p.Lat);
        var minLng = zone.Polygon.Min(p => p.Lng);
        var maxLng = zone.Polygon.Max(p => p.Lng);
        var gap = ChestGapMeters;
        for (var attempt = 0; attempt < 1500 && spots.Count < count; attempt++)
        {
            // A crowded zone: the gap shrinks, so the wave still fits.
            if (attempt is 500 or 1000) gap /= 2;
            var point = new LatLng(minLat + random.NextDouble() * (maxLat - minLat), minLng + random.NextDouble() * (maxLng - minLng));
            if (!Geo.IsInside(point, zone.Polygon)) continue;
            var placement = PlacementRules.Evaluate(point, zones);
            if (placement.Verdict != PlacementVerdict.Allowed || placement.Zone!.Id != zone.Id) continue;
            if (spots.Any(spot => Geo.DistanceMeters(spot, point) < gap)) continue;
            spots.Add(point);
        }

        return spots;
    }

    public static async Task<CrowdView> ViewAsync(
        Festival festival, AppDbContext db, TimeProvider time, GameSettings settings, CrowdTracker crowd, WaveLog waves,
        CancellationToken cancellation)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var threshold = Math.Max(1, settings.CrowdAnonymityThreshold);
        int? Shown(int count) => count > 0 && count < threshold ? null : count;

        var counts = crowd.Count(festival.Id, now);
        var zones = festival.Zones
            .OrderBy(zone => zone.SortOrder)
            .Select(zone =>
            {
                var (all, demo) = counts.ByZone.GetValueOrDefault(zone.Id);
                var shown = Shown(all);
                return new ZoneCrowdView(zone.Id, shown, shown is null ? 0 : demo);
            })
            .ToList();
        var between = Shown(counts.BetweenZones);
        var hidden = zones.Count(zone => zone.Active is null) + (between is null ? 1 : 0);
        var total = zones.Sum(zone => zone.Active ?? 0) + (between ?? 0);
        var totalDemo = zones.Sum(zone => zone.Demo)
            + (between is null ? 0 : counts.TotalDemo - counts.ByZone.Values.Sum(count => count.Demo));

        var list = waves.Of(festival.Id);
        var spawnIds = list.SelectMany(wave => wave.SpawnIds).ToList();
        var claims = spawnIds.Count == 0
            ? []
            : await db.Claims.AsNoTracking()
                .Where(claim => spawnIds.Contains(claim.SpawnId))
                .Select(claim => new { claim.SpawnId, claim.PlayerId, claim.ClaimedUtc, claim.ViaDemoLocation })
                .ToListAsync(cancellation);
        var open = spawnIds.Count == 0
            ? []
            : await db.Spawns.AsNoTracking()
                .Where(spawn => spawnIds.Contains(spawn.Id) && spawn.Status == SpawnStatus.Published)
                .Select(spawn => spawn.Id)
                .ToListAsync(cancellation);

        var names = festival.Zones.ToDictionary(zone => zone.Id, zone => zone.Name);
        var cards = list.Select(wave =>
        {
            var mine = claims.Where(claim => wave.SpawnIds.Contains(claim.SpawnId)).ToList();
            var first = mine.Count == 0 ? (DateTime?)null : mine.Min(claim => claim.ClaimedUtc);
            var placesLeft = wave.SpawnIds.Any(id => open.Contains(id) && mine.Count(claim => claim.SpawnId == id) < wave.ClaimsPerChest);
            var players = mine.Select(claim => claim.PlayerId).Distinct().Count();
            var shown = players == 0 || players >= threshold;
            return new WaveView(
                wave.Id,
                wave.ZoneId,
                names.GetValueOrDefault(wave.ZoneId, "Zonă ștearsă"),
                wave.StartedUtc,
                wave.SpawnIds.Count,
                wave.Tokens,
                wave.ClaimsPerChest,
                shown ? mine.Count : null,
                shown ? players : null,
                shown ? mine.Count(claim => claim.ViaDemoLocation) : null,
                shown && first is { } at ? (int)Math.Max(0, Math.Round((at - wave.StartedUtc).TotalSeconds)) : null,
                Shown(wave.ActiveBefore),
                Shown(counts.ByZone.GetValueOrDefault(wave.ZoneId).All),
                wave.StoppedUtc is null && placesLeft,
                wave.StoppedUtc);
        }).ToList();

        return new CrowdView(
            (int)CrowdTracker.Window.TotalSeconds,
            threshold,
            total,
            Math.Max(0, totalDemo),
            hidden,
            between,
            zones,
            cards,
            now);
    }

    private static UnprocessableEntity<ApiError> Invalid(string message) =>
        TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.WaveInvalid, message));
}
