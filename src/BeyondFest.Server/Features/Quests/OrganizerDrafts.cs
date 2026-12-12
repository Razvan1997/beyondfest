using System.Security.Claims;
using System.Text.RegularExpressions;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Quests;

/// <summary>Who wrote a quest draft.</summary>
public enum DraftSource
{
    /// <summary>One of the scenarios prepared by the team (the Game Master in demo mode).</summary>
    Scenario,

    /// <summary>The organizer, in the form of the console.</summary>
    Organizer,
}

/// <summary>
/// A mission as the organizer writes it in the form: the character on the map that offers it, what
/// the character says, the task, the zone, the window and the reward.
/// <c>Kind</c> <c>Collect</c>: collect <c>Count</c> of <c>ResourceKey</c> in the zone; where exactly the
/// objects go is chosen by the server. <c>Attend</c>: stay <c>Count</c> minutes in the zone.
/// <c>Steps</c>: walk about <c>Count</c> steps in the festival; without a zone, the character's own zone is used.
/// <c>DuelStreak</c>: win <c>Count</c> duels in a row, against different opponents when
/// <c>DifferentOpponents</c>, and only against the participants named in <c>OnlyAgainst</c> (nicknames)
/// when it is not empty; without a zone, the character's own zone is used.
/// <c>MaxWinners</c>: only the first this many participants who finish it are rewarded.
/// The window is either given in minutes from now, counted on the server's clock, or as two moments
/// (<c>StartsUtc</c> and <c>EndsUtc</c>, both or neither), for "between 22:00 and 00:00".
/// </summary>
public sealed record WriteDraftRequest(
    string? Title,
    string? NpcKey,
    string? NpcDialogue,
    string? ResourceKey,
    int Count,
    string? ZoneKey,
    int StartsInMinutes,
    int DurationMinutes,
    int RewardTokens,
    string? RewardPrizeKey = null,
    ObjectiveKind Kind = ObjectiveKind.Collect,
    DateTime? StartsUtc = null,
    DateTime? EndsUtc = null,
    int MaxWinners = DraftReward.DefaultWinners,
    bool DifferentOpponents = true,
    IReadOnlyList<string>? OnlyAgainst = null);

/// <summary>
/// The second source of quest drafts, next to the prepared scenarios: the organizer's own form.
/// It only writes a draft. The same validator judges it and the same approval publishes it.
/// </summary>
public static partial class OrganizerDrafts
{
    /// <summary>What a draft written in the form carries where a scenario's draft carries S1…S4.</summary>
    public const string SourceId = "ORG";

    public const int MaxTitleLength = 60;

    public const int MaxDialogueLength = 240;

    private const string Intent = "Misiune scrisă de organizator în formular.";

    public static DraftSource SourceOf(string scenarioId) => scenarioId == SourceId ? DraftSource.Organizer : DraftSource.Scenario;

    /// <summary>
    /// Saves the organizer's mission as a draft and answers with the validator's verdict on it.
    /// Nothing is published and nobody receives anything here: a draft the validator refuses stays
    /// a refused draft on the organizer's screen, exactly like a refused scenario.
    /// </summary>
    public static async Task<Results<Ok<QuestDraftView>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Write(
        WriteDraftRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var title = OneLine(request.Title);
        var dialogue = OneLine(request.NpcDialogue);
        if (title.Length > MaxTitleLength || dialogue.Length > MaxDialogueLength)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.DraftInvalid,
                $"Titlul are cel mult {MaxTitleLength} de caractere, iar replica personajului cel mult {MaxDialogueLength}."));
        }

        if ((request.StartsUtc is null) != (request.EndsUtc is null))
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.DraftInvalid, "Intervalul are nevoie de ambele capete: începutul și sfârșitul."));
        }

        // A moment without "Z" or an offset would be read in the server's own zone and land hours away.
        if (request.StartsUtc is { Kind: DateTimeKind.Unspecified } || request.EndsUtc is { Kind: DateTimeKind.Unspecified })
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.DraftInvalid, "Ora se trimite în UTC, cu Z."));
        }

        // Relative minutes are counted from the server's clock, whatever the organizer's phone shows.
        // Out-of-range minutes are kept within what a date can hold; the validator judges the result.
        var now = time.GetUtcNow().UtcDateTime;
        var starts = request.StartsUtc is { } absoluteStart
            ? DateTime.SpecifyKind(absoluteStart.ToUniversalTime(), DateTimeKind.Utc)
            : now.AddMinutes(Math.Clamp(request.StartsInMinutes, -MinutesInAYear, MinutesInAYear));
        var ends = request.EndsUtc is { } absoluteEnd
            ? DateTime.SpecifyKind(absoluteEnd.ToUniversalTime(), DateTimeKind.Utc)
            : starts.AddMinutes(Math.Clamp(request.DurationMinutes, -MinutesInAYear, MinutesInAYear));

        // The keys as they are stored: the zone looked up and the zone written are the same one.
        var npcKey = request.NpcKey?.Trim() ?? string.Empty;
        var zoneKey = request.ZoneKey?.Trim() ?? string.Empty;
        if (request.Kind is ObjectiveKind.Steps or ObjectiveKind.DuelStreak && zoneKey.Length == 0)
        {
            // Steps and duels count anywhere in the festival; the quest still belongs to where its character stands.
            var npcZoneId = await db.Spawns.AsNoTracking()
                .Where(s => s.FestivalId == festival.Id && s.Status == SpawnStatus.Published && s.ResourceKey == npcKey)
                .OrderBy(s => s.PublishedUtc).ThenBy(s => s.CreatedUtc)
                .Select(s => s.ZoneId)
                .FirstOrDefaultAsync(cancellation);
            zoneKey = festival.Zones.FirstOrDefault(candidate => candidate.Id == npcZoneId)?.Key ?? string.Empty;
        }

        // The participants a duel streak counts against, named by nickname as the organizer knows them.
        List<Guid>? onlyAgainst = null;
        if (request.Kind == ObjectiveKind.DuelStreak && request.OnlyAgainst is { Count: > 0 } nicknames)
        {
            var wanted = nicknames.Select(name => name.Trim()).Where(name => name.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            var normalized = wanted.Select(Nicknames.Normalize).ToList();
            var found = await db.Players.AsNoTracking()
                .Where(p => p.FestivalId == festival.Id && normalized.Contains(p.NormalizedNickname))
                .Select(p => new { p.Id, p.NormalizedNickname })
                .ToListAsync(cancellation);
            var missing = wanted.Where(name => found.All(p => p.NormalizedNickname != Nicknames.Normalize(name))).ToList();
            if (missing.Count > 0)
            {
                return TypedResults.UnprocessableEntity(ApiError.Of(
                    ApiErrorCode.DraftInvalid, $"Nu există la festival: {string.Join(", ", missing)}."));
            }

            onlyAgainst = found.Select(p => p.Id).ToList();
        }

        var zone = festival.Zones.FirstOrDefault(candidate => candidate.Key == zoneKey);
        var collect = request.Kind == ObjectiveKind.Collect;

        // Only a collecting quest places objects.
        var places = collect ? Math.Clamp(request.Count, 0, QuestDraftValidator.MaxTargets) : 0;

        // What is already on the map (the character itself, chests, other quests' objects): the new
        // objects keep away from it where the zone has room, so nothing lands at the character's feet.
        var taken = await db.Spawns.AsNoTracking()
            .Where(s => s.FestivalId == festival.Id && s.Status == SpawnStatus.Published)
            .OrderBy(s => s.Id)
            .Select(s => new LatLng(s.Lat, s.Lng))
            .ToListAsync(cancellation);
        IReadOnlyList<LatLng> positions = zone is null
            // An unknown zone has no inside; the validator names the zone as the problem.
            ? Enumerable.Repeat(new LatLng(festival.CenterLat, festival.CenterLng), places).ToList()
            : DraftPlacement.Spread(zone, festival.Zones, places, taken);

        var content = new QuestDraftContent(
            title,
            npcKey,
            dialogue,
            Intent,
            new DraftObjective(
                request.Kind,
                collect ? request.ResourceKey?.Trim() ?? string.Empty : string.Empty,
                request.Count,
                zoneKey,
                positions,
                request.DifferentOpponents,
                onlyAgainst),
            new DraftWindow(starts, ends),
            new DraftReward(
                request.RewardTokens,
                string.IsNullOrWhiteSpace(request.RewardPrizeKey) ? null : request.RewardPrizeKey.Trim(),
                request.MaxWinners));

        // A character offers one quest at a time, so one written draft waits per character: writing
        // again replaces it. Under the write lock, so a double tap leaves one draft, and the delete only
        // takes a draft still waiting: one approved in the meantime stays approved.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var waiting = (await db.QuestDrafts.AsNoTracking()
            .Where(d => d.FestivalId == festival.Id && d.ScenarioId == SourceId && d.Status == DraftStatus.Pending)
            .Select(d => new { d.Id, d.ContentJson })
            .ToListAsync(cancellation))
            .Where(d => QuestDrafts.Read(d.ContentJson).NpcKey == content.NpcKey)
            .Select(d => d.Id)
            .ToList();
        if (waiting.Count > 0)
        {
            await db.QuestDrafts
                .Where(d => waiting.Contains(d.Id) && d.Status == DraftStatus.Pending)
                .ExecuteDeleteAsync(cancellation);
        }

        var draft = new QuestDraft
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            ScenarioId = SourceId,
            Intent = Intent,
            ContentJson = QuestDrafts.Write(content),
            Status = DraftStatus.Pending,
            CreatedUtc = now,
        };
        db.QuestDrafts.Add(draft);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return TypedResults.Ok(AdminQuestEndpoints.ToView(
            draft, festival, await AdminQuestEndpoints.DraftWorldAsync(db, festival, now, cancellation)));
    }

    private const int MinutesInAYear = 366 * 24 * 60;

    /// <summary>Text as one line: trimmed, with every run of spaces and line breaks as a single space.</summary>
    private static string OneLine(string? text) => Spaces().Replace(text ?? string.Empty, " ").Trim();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}

/// <summary>
/// Chooses where a quest's objects go inside a zone. The same zone, the same number and the same
/// map always give the same places: near the middle of the zone, away from its edge, apart from
/// each other and from what is already placed there.
/// </summary>
public static class DraftPlacement
{
    /// <summary>How far apart the objects are, tried from the roomiest: a small zone gets them closer.</summary>
    private static readonly double[] Spacings = [14, 10, 7, 4, 0];

    /// <summary>Kept from the zone's edge, so an object is not on the line between two zones.</summary>
    private const double EdgeMarginMeters = 3;

    /// <summary>Kept from what is already on the map, where the zone has room for it.</summary>
    private const double ClearOfOthersMeters = 8;

    private const double FinestStepMeters = 3;

    private const int MostStepsPerSide = 48;

    public static IReadOnlyList<LatLng> Spread(Zone zone, IReadOnlyList<Zone> zones, int count, IReadOnlyList<LatLng>? taken = null)
    {
        if (count < 1 || zone.Polygon.Count < 3)
        {
            return [];
        }

        var origin = new LatLng(zone.Polygon.Average(point => point.Lat), zone.Polygon.Average(point => point.Lng));
        var corners = zone.Polygon.Select(point => Geo.MetersFrom(origin, point)).ToList();
        var (west, east) = (corners.Min(corner => corner.East), corners.Max(corner => corner.East));
        var (south, north) = (corners.Min(corner => corner.North), corners.Max(corner => corner.North));
        var step = Math.Max(FinestStepMeters, Math.Max(east - west, north - south) / MostStepsPerSide);

        // In a zone that accepts resources every place must pass the placement rule too (no forbidden
        // zone on top). A zone that accepts nothing still gets places inside it: the validator then
        // names the zone as the problem, not the places.
        var shapes = zones.Select(candidate => candidate.ToShape()).ToList();
        var accepts = zone.Kind != ZoneKind.Forbidden && zone.IsActive;
        bool Fits(double eastMeters, double northMeters)
        {
            var point = Geo.Offset(origin, eastMeters, northMeters);
            return Geo.IsInside(point, zone.Polygon) && (!accepts || Geo.IsPlacementAllowed(point, shapes));
        }

        var others = (taken ?? []).Select(point => Geo.MetersFrom(origin, point)).ToList();
        bool Clear((double East, double North) place) =>
            others.All(other => Square(other.East - place.East) + Square(other.North - place.North) >= Square(ClearOfOthersMeters));

        var inside = new List<(double East, double North)>();
        var roomy = new List<(double East, double North)>();
        for (var northMeters = south; northMeters <= north; northMeters += step)
        {
            for (var eastMeters = west; eastMeters <= east; eastMeters += step)
            {
                if (!Fits(eastMeters, northMeters))
                {
                    continue;
                }

                inside.Add((eastMeters, northMeters));
                if (Fits(eastMeters + EdgeMarginMeters, northMeters) && Fits(eastMeters - EdgeMarginMeters, northMeters)
                    && Fits(eastMeters, northMeters + EdgeMarginMeters) && Fits(eastMeters, northMeters - EdgeMarginMeters))
                {
                    roomy.Add((eastMeters, northMeters));
                }
            }
        }

        if (inside.Count == 0)
        {
            // A sliver of a zone the grid cannot hit: its middle, which the validator checks like any other place.
            return Enumerable.Repeat(origin, count).ToList();
        }

        // The best ground that still holds every object: away from the edge and from what is placed,
        // then giving up the distance to what is placed, then the distance to the edge.
        List<(double East, double North)>[] grounds = [roomy.Where(Clear).ToList(), roomy, inside.Where(Clear).ToList(), inside];
        var usable = grounds.First(ground => ground.Count >= count || ReferenceEquals(ground, inside));

        // The middle of the usable ground, not of the corners: in an L-shaped zone those differ.
        var (middleEast, middleNorth) = (usable.Average(place => place.East), usable.Average(place => place.North));
        var nearestFirst = usable
            .OrderBy(place => Square(place.East - middleEast) + Square(place.North - middleNorth))
            .ThenBy(place => place.North)
            .ThenBy(place => place.East)
            .ToList();

        foreach (var spacing in Spacings)
        {
            var chosen = new List<(double East, double North)>();
            foreach (var place in nearestFirst)
            {
                if (chosen.All(other => Square(other.East - place.East) + Square(other.North - place.North) >= Square(spacing)))
                {
                    chosen.Add(place);
                    if (chosen.Count == count)
                    {
                        return chosen.Select(spot => Geo.Offset(origin, spot.East, spot.North)).ToList();
                    }
                }
            }
        }

        // Fewer usable places than objects: they share the ones there are.
        return Enumerable.Range(0, count)
            .Select(index => nearestFirst[index % nearestFirst.Count])
            .Select(spot => Geo.Offset(origin, spot.East, spot.North))
            .ToList();
    }

    private static double Square(double value) => value * value;
}
