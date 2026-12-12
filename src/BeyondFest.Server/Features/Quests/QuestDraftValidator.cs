using System.Globalization;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.World;

namespace BeyondFest.Server.Features.Quests;

public enum DraftProblemCode
{
    TextMissing,
    UnknownNpc,
    NpcNotOnMap,
    ObjectiveNotSupported,
    UnknownResource,
    CountOutOfRange,
    UnknownZone,
    ZoneNotAuthorized,
    PositionOutsideZone,
    WindowInvalid,
    WindowTooLong,
    RewardTooSmall,
    RewardOverBudget,
    UnknownPrize,
    PrizeOutOfStock,
}

/// <summary>One reason a draft cannot be published, in words for the organizer.</summary>
public sealed record DraftProblem(DraftProblemCode Code, string Message);

/// <summary>The real festival a draft is checked against, read from the database by the caller.</summary>
public sealed record DraftWorld(
    IReadOnlyList<Zone> Zones,
    IReadOnlySet<string> NpcKeysOnMap,
    IReadOnlyDictionary<string, int> PrizesLeft,
    DateTime FestivalEndsUtc,
    DateTime NowUtc);

/// <summary>
/// Decides whether a quest draft may be published. It does not care who wrote the draft (a prepared
/// scenario today, a language model later): every identifier must exist, the place must be an
/// authorized zone, the time window must make sense and the reward must fit the budget.
/// It reads nothing and writes nothing.
/// </summary>
public static class QuestDraftValidator
{
    /// <summary>The most tokens one quest may give: about what two rare chests give.</summary>
    public const int MaxRewardTokens = 50;

    public const int MinRewardTokens = 1;

    public const int MaxTargets = 5;

    public static readonly TimeSpan MaxWindow = TimeSpan.FromHours(6);

    public static IReadOnlyList<DraftProblem> Validate(QuestDraftContent draft, DraftWorld world)
    {
        var problems = new List<DraftProblem>();
        void Add(DraftProblemCode code, string message) => problems.Add(new DraftProblem(code, message));

        if (string.IsNullOrWhiteSpace(draft.Title) || string.IsNullOrWhiteSpace(draft.NpcDialogue))
        {
            Add(DraftProblemCode.TextMissing, "Lipsește titlul sau replica personajului.");
        }

        var npc = Catalog.FindResource(draft.NpcKey);
        if (npc is null || npc.Kind != ResourceKind.Npc)
        {
            Add(DraftProblemCode.UnknownNpc, "Personajul din draft nu există în catalog.");
        }
        else if (!world.NpcKeysOnMap.Contains(npc.Key))
        {
            Add(DraftProblemCode.NpcNotOnMap, $"{npc.Name} nu e pe hartă. Plasează-l și publică-l, apoi aprobă misiunea.");
        }

        var objective = draft.Objective;
        if (objective.Kind != ObjectiveKind.Collect)
        {
            Add(DraftProblemCode.ObjectiveNotSupported, "Tipul de obiectiv nu e suportat încă. Azi se pot juca doar misiunile de colectare.");
        }

        var resource = Catalog.FindResource(objective.ResourceKey);
        if (resource is null || resource.Kind != ResourceKind.Collectible)
        {
            Add(DraftProblemCode.UnknownResource, "Obiectul de colectat nu există în catalog.");
        }

        if (objective.Count < 1 || objective.Count > MaxTargets || objective.Positions.Count != objective.Count)
        {
            Add(DraftProblemCode.CountOutOfRange, $"O misiune cere între 1 și {MaxTargets} obiecte, fiecare cu locul lui.");
        }

        var zone = world.Zones.FirstOrDefault(candidate => candidate.Key == objective.ZoneKey);
        if (zone is null)
        {
            Add(DraftProblemCode.UnknownZone, "Zona din draft nu există în festival.");
        }
        else if (zone.Kind == ZoneKind.Forbidden || !zone.IsActive)
        {
            Add(DraftProblemCode.ZoneNotAuthorized, $"Zona {zone.Name} nu e autorizată pentru misiuni.");
        }
        else if (objective.Positions.Any(position =>
            !Geo.IsInside(position, zone.Polygon) || !Geo.IsPlacementAllowed(position, world.Zones.Select(z => z.ToShape()))))
        {
            Add(DraftProblemCode.PositionOutsideZone, $"Cel puțin un obiect ar ajunge în afara zonei {zone.Name}.");
        }

        var window = draft.Window;
        if (window.EndsUtc <= window.StartsUtc || window.EndsUtc <= world.NowUtc || window.EndsUtc > world.FestivalEndsUtc)
        {
            Add(DraftProblemCode.WindowInvalid, "Intervalul misiunii nu e valid: trebuie să se termine în viitor, înainte de sfârșitul festivalului.");
        }
        else if (window.EndsUtc - window.StartsUtc > MaxWindow)
        {
            Add(DraftProblemCode.WindowTooLong, $"O misiune ține cel mult {MaxWindow.TotalHours:0} ore.");
        }

        var reward = draft.Reward;
        if (reward.Tokens < MinRewardTokens)
        {
            Add(DraftProblemCode.RewardTooSmall, "Recompensa trebuie să aibă cel puțin un jeton.");
        }
        else if (reward.Tokens > MaxRewardTokens)
        {
            Add(DraftProblemCode.RewardOverBudget, $"Recompensă peste buget: {Count(reward.Tokens)} de jetoane, maximum {MaxRewardTokens}.");
        }

        if (reward.PrizeKey is not null)
        {
            var prize = Catalog.FindPrize(reward.PrizeKey);
            if (prize is null)
            {
                Add(DraftProblemCode.UnknownPrize, "Premiul din draft nu există în catalog.");
            }
            else if (world.PrizesLeft.GetValueOrDefault(prize.Key) < 1)
            {
                Add(DraftProblemCode.PrizeOutOfStock, $"{prize.Name} nu mai e pe stoc.");
            }
        }

        return problems;
    }

    /// <summary>A number as it is written in Romanian: 1.000.000.</summary>
    private static string Count(int value) => value.ToString("#,0", CultureInfo.InvariantCulture).Replace(',', '.');
}
