using System.Globalization;
using System.Security.Claims;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Quests;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// A zone the organizer drew on the map: its name, what it is for and its outline, as the corners
/// in order (the outline closes itself: the last corner joins the first).
/// </summary>
public sealed record CreateZoneRequest(string Name, ZoneKind Kind, IReadOnlyList<LatLng> Polygon);

/// <summary>What to change about a zone. Whatever is left out stays as it is.</summary>
public sealed record UpdateZoneRequest(
    Guid ZoneId, string? Name = null, ZoneKind? Kind = null, bool? IsActive = null, IReadOnlyList<LatLng>? Polygon = null);

public sealed record RemoveZoneRequest(Guid ZoneId);

/// <summary>The limits the server enforces on a zone's outline and name.</summary>
public sealed record ZoneRules(int MinPoints, int MaxPoints, int MaxNameLength, int MinAreaSquareMeters);

/// <summary>
/// The organizer draws the festival's zones. Every route answers with the whole editable world and
/// tells the participants' maps to read the world again. A zone takes effect at once: where a
/// resource may be placed is decided from the zones as they are at that moment. Each route runs in
/// one transaction from its first read to its save, so a placement or another zone change cannot
/// slip in between the checks and the change; and no change may break the prepared scenarios
/// S1–S3, which the demo never cuts.
/// </summary>
public static class AdminZoneEndpoints
{
    public const int MinPoints = 3;
    public const int MaxPoints = 40;
    public const int MaxNameLength = 40;
    public const int MinAreaSquareMeters = 25;

    /// <summary>More zones than this is a drawing gone wrong, not a festival.</summary>
    public const int MaxZones = 40;

    public static ZoneRules Rules => new(MinPoints, MaxPoints, MaxNameLength, MinAreaSquareMeters);

    /// <summary>The prepared scenarios that must stay playable whatever the organizer draws (S4 is written to be refused).</summary>
    private static readonly string[] ProtectedScenarios = ["S1", "S2", "S3"];

    /// <summary>The validator's verdicts that a zone change can cause.</summary>
    private static readonly DraftProblemCode[] ZoneProblemCodes =
        [DraftProblemCode.UnknownZone, DraftProblemCode.ZoneNotAuthorized, DraftProblemCode.PositionOutsideZone];

    public static void MapAdminZones(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapPost("/zones", Create).WithName("CreateZone");
        admin.MapPost("/zones/update", Update).WithName("UpdateZone");
        admin.MapPost("/zones/remove", Remove).WithName("RemoveZone");
    }

    private static async Task<Results<Ok<AdminWorldResponse>, UnprocessableEntity<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Create(
        CreateZoneRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        IQuestGenerator generator, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await LoadAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        if (festival.Zones.Count >= MaxZones)
        {
            return Invalid($"Festivalul are deja {MaxZones} de zone. Șterge una ca să poți desena alta.");
        }

        if (NameProblem(request.Name, out var name) is { } nameProblem)
        {
            return Invalid(nameProblem);
        }

        if (!Enum.IsDefined(request.Kind))
        {
            return Invalid("Felul zonei nu e unul cunoscut.");
        }

        if (OutlineProblem(request.Polygon, festival, out var outline) is { } outlineProblem)
        {
            return Invalid(outlineProblem);
        }

        if (request.Kind == ZoneKind.Forbidden)
        {
            var covered = (await ActiveSpawnsAsync(db, festival.Id, cancellation))
                .Where(spawn => Geo.IsInside(new LatLng(spawn.Lat, spawn.Lng), outline))
                .ToList();
            if (covered.Count > 0)
            {
                return InUse(
                    $"În conturul desenat {Describe(covered, "se află", "se află")}. " +
                    "O zonă interzisă nu poate acoperi ce e pe hartă: scoate întâi ce e acolo sau desenează altfel.");
            }
        }

        var drawn = new Zone
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            Key = NewKey(name, festival.Zones),
            Name = name,
            Kind = request.Kind,
            IsActive = true,
            // After every existing zone. Order never weakens a forbidden zone: it wins wherever it lies.
            SortOrder = festival.Zones.Count == 0 ? 0 : festival.Zones.Max(zone => zone.SortOrder) + 1,
            Polygon = outline,
        };

        var now = time.GetUtcNow().UtcDateTime;
        if (ScenarioProblem(generator, festival, [.. festival.Zones.Select(Copy), drawn], now) is { } broken)
        {
            return InUse(broken);
        }

        // Added through the set, not through the festival's list: with its id already chosen, a zone
        // found on a tracked festival would be taken for a saved one.
        db.Zones.Add(drawn);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return TypedResults.Ok(await ChangedAsync(festival.Id, user, db, time, notifier, cancellation));
    }

    private static async Task<Results<Ok<AdminWorldResponse>, UnprocessableEntity<ApiError>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Update(
        UpdateZoneRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        IQuestGenerator generator, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await LoadAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var zone = festival.Zones.SingleOrDefault(candidate => candidate.Id == request.ZoneId);
        if (zone is null)
        {
            return Missing();
        }

        var name = zone.Name;
        if (request.Name is not null && NameProblem(request.Name, out name) is { } nameProblem)
        {
            return Invalid(nameProblem);
        }

        if (request.Kind is { } asked && !Enum.IsDefined(asked))
        {
            return Invalid("Felul zonei nu e unul cunoscut.");
        }

        List<LatLng>? outline = null;
        if (request.Polygon is not null && OutlineProblem(request.Polygon, festival, out outline) is { } outlineProblem)
        {
            return Invalid(outlineProblem);
        }

        var kind = request.Kind ?? zone.Kind;
        var polygon = outline ?? zone.Polygon;
        var isActive = request.IsActive ?? zone.IsActive;
        var now = time.GetUtcNow().UtcDateTime;
        var active = await ActiveSpawnsAsync(db, festival.Id, cancellation);
        var own = active.Where(spawn => spawn.ZoneId == zone.Id).ToList();

        // Switched off, a zone leaves the participants' map: what it holds would stay claimable in a
        // zone nobody sees. The same rule as removing it, without the history.
        if (zone.IsActive && !isActive)
        {
            if (own.Count > 0)
            {
                return InUse(
                    $"{zone.Name} nu se poate opri cât timp în ea {Describe(own, "se află", "se află")}. " +
                    "Scoate întâi de pe hartă ce e în ea.");
            }

            if (await RunningQuestAsync(db, zone.Id, now, cancellation) is { } running)
            {
                return InUse($"{zone.Name} nu se poate opri cât timp misiunea „{running}” se desfășoară în ea.");
            }
        }

        // What stands in the zone stays in the zone: a new outline must still go around it.
        if (outline is not null)
        {
            var left = own.Where(spawn => !Geo.IsInside(new LatLng(spawn.Lat, spawn.Lng), outline)).ToList();
            if (left.Count > 0)
            {
                return InUse(
                    $"Noul contur lasă pe dinafară {Describe(left, "rămâne", "rămân", subject: false)} din {zone.Name}. " +
                    "Scoate întâi de pe hartă ce rămâne pe dinafară sau desenează conturul în jurul a tot ce e în zonă.");
            }
        }

        // Nothing may end up standing in an active forbidden zone, whether the zone turns forbidden,
        // grows over it, or is switched on again while something was placed under it.
        var forbiddenBefore = zone.Kind == ZoneKind.Forbidden && zone.IsActive;
        var forbiddenAfter = kind == ZoneKind.Forbidden && isActive;
        if (forbiddenAfter && (!forbiddenBefore || outline is not null))
        {
            var switchedOn = !zone.IsActive && zone.Kind == ZoneKind.Forbidden && kind == ZoneKind.Forbidden;
            var covered = active
                .Where(spawn => spawn.ZoneId == zone.Id || Geo.IsInside(new LatLng(spawn.Lat, spawn.Lng), polygon))
                .ToList();
            if (covered.Count > 0)
            {
                return InUse(
                    (switchedOn
                        ? $"Zona interzisă {zone.Name} nu poate porni cât timp în ea {Describe(covered, "se află", "se află")}. "
                        : $"{zone.Name} nu poate fi zonă interzisă cât timp în ea {Describe(covered, "se află", "se află")}. ") +
                    "Scoate întâi de pe hartă ce e în ea.");
            }

            if (await RunningQuestAsync(db, zone.Id, now, cancellation) is { } quest)
            {
                return InUse($"{zone.Name} nu poate fi zonă interzisă cât timp misiunea „{quest}” se desfășoară în ea.");
            }
        }

        var changed = Copy(zone);
        changed.Name = name;
        changed.Kind = kind;
        changed.IsActive = isActive;
        changed.Polygon = polygon;
        var after = festival.Zones.Select(candidate => candidate.Id == zone.Id ? changed : Copy(candidate)).ToList();
        if (ScenarioProblem(generator, festival, after, now) is { } broken)
        {
            return InUse(broken);
        }

        zone.Name = name;
        zone.Kind = kind;
        zone.IsActive = isActive;
        zone.Polygon = polygon;
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return TypedResults.Ok(await ChangedAsync(festival.Id, user, db, time, notifier, cancellation));
    }

    private static async Task<Results<Ok<AdminWorldResponse>, NotFound<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> Remove(
        RemoveZoneRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        IQuestGenerator generator, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await LoadAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var zone = festival.Zones.SingleOrDefault(candidate => candidate.Id == request.ZoneId);
        if (zone is null)
        {
            return Missing();
        }

        // The prepared scenarios name the festival's own zones by key.
        if (FestivalSeed.IsPreparedZone(zone.Key))
        {
            return InUse($"{zone.Name} face parte din festivalul pregătit: scenariile demo o folosesc, deci nu se poate șterge.");
        }

        var spawns = await db.Spawns.AsNoTracking()
            .Where(spawn => spawn.FestivalId == festival.Id && spawn.ZoneId == zone.Id)
            .ToListAsync(cancellation);
        var active = spawns.Where(spawn => spawn.Status != SpawnStatus.Disabled).ToList();
        if (active.Count > 0)
        {
            return InUse($"În {zone.Name} {Describe(active, "se află", "se află")}. Scoate întâi de pe hartă ce e în ea.");
        }

        var now = time.GetUtcNow().UtcDateTime;
        var quests = await db.Quests.AsNoTracking()
            .Where(quest => quest.ZoneId == zone.Id)
            .Select(quest => new { quest.Title, Open = quest.Status == QuestStatus.Published && quest.EndsUtc > now })
            .ToListAsync(cancellation);
        if (quests.FirstOrDefault(quest => quest.Open) is { } open)
        {
            return InUse($"Misiunea „{open.Title}” se desfășoară în {zone.Name}. Zona rămâne cât ține misiunea.");
        }

        // What was once collected here, and the quests that ran here, still name the zone.
        if (spawns.Count > 0 || quests.Count > 0)
        {
            return InUse($"Istoricul festivalului numește {zone.Name}: aici s-a jucat deja. Oprește zona în loc s-o ștergi.");
        }

        if (ScenarioProblem(generator, festival, festival.Zones.Where(candidate => candidate.Id != zone.Id).Select(Copy).ToList(), now) is { } broken)
        {
            return InUse(broken);
        }

        db.Zones.Remove(zone);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return TypedResults.Ok(await ChangedAsync(festival.Id, user, db, time, notifier, cancellation));
    }

    /// <summary>The festival of the organizer's session with its zones, tracked so they can be changed.</summary>
    private static async Task<Festival?> LoadAsync(ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation) =>
        user.FestivalId() is { } festivalId
            ? await db.Festivals.Include(festival => festival.Zones).SingleOrDefaultAsync(festival => festival.Id == festivalId, cancellation)
            : null;

    /// <summary>Tells the participants' maps and reads the organizer's world again, from the database.</summary>
    private static async Task<AdminWorldResponse> ChangedAsync(
        Guid festivalId, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier, CancellationToken cancellation)
    {
        await notifier.WorldChangedAsync(festivalId);
        var saved = (await WorldEndpoints.LoadFestivalAsync(user, db, cancellation))!;
        return await AdminWorldEndpoints.SnapshotAsync(saved, db, time, cancellation);
    }

    /// <summary>The title of a published quest that runs in the zone now, if there is one.</summary>
    private static Task<string?> RunningQuestAsync(AppDbContext db, Guid zoneId, DateTime now, CancellationToken cancellation) =>
        db.Quests.AsNoTracking()
            .Where(quest => quest.ZoneId == zoneId && quest.Status == QuestStatus.Published && quest.EndsUtc > now)
            .Select(quest => quest.Title)
            .FirstOrDefaultAsync(cancellation);

    /// <summary>A zone as it would be, apart from the tracked one, so a change can be judged before it is made.</summary>
    private static Zone Copy(Zone zone) => new()
    {
        Id = zone.Id,
        FestivalId = zone.FestivalId,
        Key = zone.Key,
        Name = zone.Name,
        Kind = zone.Kind,
        IsActive = zone.IsActive,
        SortOrder = zone.SortOrder,
        Polygon = [.. zone.Polygon],
    };

    /// <summary>
    /// The sentence for the first protected scenario (S1–S3) that the zones as they would be make the
    /// real validator refuse, when the zones as they are do not. Only what a zone decides is judged:
    /// whether the characters are placed or a prize is in stock is not this change's doing.
    /// </summary>
    private static string? ScenarioProblem(IQuestGenerator generator, Festival festival, IReadOnlyList<Zone> after, DateTime now)
    {
        var context = new GeneratorContext(new LatLng(festival.CenterLat, festival.CenterLng), now);
        foreach (var scenario in generator.Scenarios.Where(candidate => ProtectedScenarios.Contains(candidate.Id)))
        {
            var draft = generator.Generate(scenario, context);
            if (ZoneProblem(draft, festival, [.. festival.Zones], now) is not null)
            {
                continue;
            }

            if (ZoneProblem(draft, festival, after, now) is { } problem)
            {
                return $"Așa s-ar strica scenariul demo {scenario.Id}, „{draft.Title}”: " +
                    $"{char.ToLowerInvariant(problem.Message[0])}{problem.Message[1..]} " +
                    "Scenariile pregătite trebuie să rămână jucabile, așa că schimbarea nu s-a făcut.";
            }
        }

        return null;
    }

    private static DraftProblem? ZoneProblem(QuestDraftContent draft, Festival festival, IReadOnlyList<Zone> zones, DateTime now)
    {
        var world = new DraftWorld(zones, new HashSet<string> { draft.NpcKey }, new Dictionary<string, int>(), festival.EndsUtc, now);
        return QuestDraftValidator.Validate(draft, world).FirstOrDefault(problem => ZoneProblemCodes.Contains(problem.Code));
    }

    private static Task<List<Spawn>> ActiveSpawnsAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation) =>
        db.Spawns.AsNoTracking()
            .Where(spawn => spawn.FestivalId == festivalId && spawn.Status != SpawnStatus.Disabled)
            .ToListAsync(cancellation);

    /// <summary>"se află 2 resurse (Cufăr rar, Jeton)": what is in the way, by name.</summary>
    internal static string Describe(IReadOnlyList<Spawn> spawns, string verbOne, string verbMany, bool subject = true)
    {
        var names = spawns
            .Select(spawn => Catalog.FindResource(spawn.ResourceKey)?.Name ?? spawn.ResourceKey)
            .Distinct()
            .Take(3)
            .ToList();
        var listed = string.Join(", ", names) + (spawns.Select(spawn => spawn.ResourceKey).Distinct().Count() > names.Count ? "…" : string.Empty);
        var count = spawns.Count == 1 ? "o resursă" : $"{spawns.Count} resurse";
        return subject
            ? $"{(spawns.Count == 1 ? verbOne : verbMany)} {count} ({listed})"
            : $"{count} ({listed})";
    }

    /// <summary>One line of text, 1 to <see cref="MaxNameLength"/> characters.</summary>
    private static string? NameProblem(string? given, out string name)
    {
        name = string.Join(' ', (given ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (name.Length == 0)
        {
            return "Dă-i zonei un nume.";
        }

        return name.Length > MaxNameLength
            ? $"Numele zonei poate avea cel mult {MaxNameLength} de caractere (are {name.Length})."
            : null;
    }

    /// <summary>
    /// Checks an outline: enough corners and not too many, all inside the festival, a single loop
    /// that does not cross itself, and an area a person can stand in.
    /// </summary>
    private static string? OutlineProblem(IReadOnlyList<LatLng>? given, Festival festival, out List<LatLng> outline)
    {
        outline = [];
        if (given is null || given.Any(point => point is null))
        {
            return "Zona are nevoie de un contur.";
        }

        if (given.Any(point => !double.IsFinite(point.Lat) || !double.IsFinite(point.Lng)))
        {
            return "Conturul zonei are un punct care nu e o poziție.";
        }

        outline = [.. given];
        // An outline sent closed (the first corner repeated at the end) is the same outline.
        if (outline.Count > 1 && outline[0] == outline[^1])
        {
            outline.RemoveAt(outline.Count - 1);
        }

        if (outline.Count < MinPoints || outline.Count > MaxPoints)
        {
            return $"Conturul unei zone are între {MinPoints} și {MaxPoints} de puncte (acesta are {outline.Count}).";
        }

        if (outline.Any(point => !Geo.IsInside(point, festival.Perimeter)))
        {
            return "Zona trebuie să fie în întregime în interiorul festivalului.";
        }

        // Flat metres around the first corner: at the size of a festival the ground is flat enough.
        var origin = outline[0];
        var corners = outline.Select(point => Geo.MetersFrom(origin, point)).ToList();
        if (CrossesItself(corners))
        {
            return "Conturul zonei se încrucișează cu el însuși. Desenează-l ca pe o singură buclă.";
        }

        var area = Area(corners);
        return area < MinAreaSquareMeters
            ? $"Zona e prea mică: are cam {Math.Round(area)} m², iar cea mai mică zonă are {MinAreaSquareMeters} m²."
            : null;
    }

    /// <summary>The shoelace formula.</summary>
    private static double Area(IReadOnlyList<(double East, double North)> corners)
    {
        double twice = 0;
        for (int i = 0, j = corners.Count - 1; i < corners.Count; j = i++)
        {
            twice += corners[j].East * corners[i].North - corners[i].East * corners[j].North;
        }

        return Math.Abs(twice) / 2;
    }

    /// <summary>True when two sides that are not neighbours cut through each other.</summary>
    private static bool CrossesItself(IReadOnlyList<(double East, double North)> corners)
    {
        var count = corners.Count;
        for (var first = 0; first < count; first++)
        {
            for (var second = first + 1; second < count; second++)
            {
                // Neighbouring sides share a corner; that is not a crossing.
                if (second == first + 1 || (first == 0 && second == count - 1))
                {
                    continue;
                }

                if (Cross(corners[first], corners[(first + 1) % count], corners[second], corners[(second + 1) % count]))
                {
                    return true;
                }
            }
        }

        return false;
    }

    private static bool Cross((double East, double North) a, (double East, double North) b, (double East, double North) c, (double East, double North) d)
    {
        static double Side((double East, double North) from, (double East, double North) to, (double East, double North) point) =>
            (to.East - from.East) * (point.North - from.North) - (to.North - from.North) * (point.East - from.East);

        var c1 = Side(a, b, c);
        var c2 = Side(a, b, d);
        var c3 = Side(c, d, a);
        var c4 = Side(c, d, b);
        return ((c1 > 0 && c2 < 0) || (c1 < 0 && c2 > 0)) && ((c3 > 0 && c4 < 0) || (c3 < 0 && c4 > 0));
    }

    /// <summary>A key for a drawn zone: its name in plain lowercase letters, plus a few characters that make it the only one.</summary>
    private static string NewKey(string name, IReadOnlyCollection<Zone> zones)
    {
        var slug = new StringBuilder();
        foreach (var letter in name.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(letter) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            var lower = char.ToLowerInvariant(letter);
            if (lower is (>= 'a' and <= 'z') or (>= '0' and <= '9'))
            {
                slug.Append(lower);
            }
            else if (slug.Length > 0 && slug[^1] != '-')
            {
                slug.Append('-');
            }
        }

        var stem = slug.ToString().Trim('-');
        stem = stem.Length == 0 ? "zona" : stem[..Math.Min(stem.Length, 24)].Trim('-');

        string key;
        do
        {
            key = $"{stem}-{Guid.NewGuid().ToString("N")[..5]}";
        }
        while (zones.Any(zone => zone.Key == key));

        return key;
    }

    private static UnprocessableEntity<ApiError> Invalid(string message) =>
        TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.ZoneInvalid, message));

    private static Conflict<ApiError> InUse(string message) =>
        TypedResults.Conflict(ApiError.Of(ApiErrorCode.ZoneInUse, message));

    private static NotFound<ApiError> Missing() =>
        TypedResults.NotFound(ApiError.Of(ApiErrorCode.ZoneNotFound, "Zona nu mai există."));
}
