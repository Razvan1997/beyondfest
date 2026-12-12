using System.Security.Claims;
using System.Text.RegularExpressions;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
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
/// the character says, what to collect, how many and in which zone, and the reward. The window is
/// given in minutes from now, counted on the server's clock. Where exactly the objects go inside
/// the zone is chosen by the server.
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
    string? RewardPrizeKey = null);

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

        // The window is counted from the server's clock, whatever the organizer's phone shows.
        // Out-of-range minutes are kept within what a date can hold; the validator judges the result.
        var now = time.GetUtcNow().UtcDateTime;
        var starts = now.AddMinutes(Math.Clamp(request.StartsInMinutes, -MinutesInAYear, MinutesInAYear));
        var ends = starts.AddMinutes(Math.Clamp(request.DurationMinutes, -MinutesInAYear, MinutesInAYear));

        var zone = festival.Zones.FirstOrDefault(candidate => candidate.Key == request.ZoneKey);
        var places = Math.Clamp(request.Count, 0, QuestDraftValidator.MaxTargets);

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
            request.NpcKey?.Trim() ?? string.Empty,
            dialogue,
            Intent,
            new DraftObjective(ObjectiveKind.Collect, request.ResourceKey?.Trim() ?? string.Empty, request.Count, request.ZoneKey?.Trim() ?? string.Empty, positions),
            new DraftWindow(starts, ends),
            new DraftReward(request.RewardTokens, string.IsNullOrWhiteSpace(request.RewardPrizeKey) ? null : request.RewardPrizeKey.Trim()));

        // A character offers one quest at a time, so one written draft waits per character: writing again replaces it.
        var waiting = await db.QuestDrafts
            .Where(d => d.FestivalId == festival.Id && d.ScenarioId == SourceId && d.Status == DraftStatus.Pending)
            .ToListAsync(cancellation);
        db.QuestDrafts.RemoveRange(waiting.Where(d => QuestDrafts.Read(d.ContentJson).NpcKey == content.NpcKey));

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
