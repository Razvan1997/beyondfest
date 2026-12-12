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

    /// <summary>A presence quest asks for fewer than one minute, more than the limit, or more than its window.</summary>
    DwellOutOfRange,

    /// <summary>The number of winners is below one or above the limit.</summary>
    WinnersOutOfRange,

    /// <summary>Winners × reward goes past what one quest may cost.</summary>
    CostOverBudget,

    /// <summary>A steps quest asks for fewer or more steps than allowed.</summary>
    StepsOutOfRange,
    StreakOutOfRange,
    UnknownOpponent,

    /// <summary>A prize on a quest that may not give one: a duel streak pays tokens only.</summary>
    PrizeNotAllowed,
}

/// <summary>One reason a draft cannot be published, in words for the organizer.</summary>
public sealed record DraftProblem(DraftProblemCode Code, string Message);

/// <summary>The real festival a draft is checked against, read from the database by the caller.</summary>
public sealed record DraftWorld(
    IReadOnlyList<Zone> Zones,
    IReadOnlySet<string> NpcKeysOnMap,
    IReadOnlyDictionary<string, int> PrizesLeft,
    DateTime FestivalEndsUtc,
    DateTime NowUtc,
    IReadOnlySet<Guid>? Players = null);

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

    /// <summary>The longest stay a presence quest may ask for.</summary>
    public const int MaxDwellMinutes = 120;

    /// <summary>The fewest steps a steps quest may ask for: low enough to show it live.</summary>
    public const int MinSteps = 50;

    public const int MaxSteps = 20000;

    /// <summary>The wins in a row a duel streak can ask for.</summary>
    public const int MinStreak = 2;

    public const int MaxStreak = 5;

    public const string StreakTokensOnly = "Seria de dueluri dă doar jetoane: un duel se poate aranja între prieteni.";

    /// <summary>The most participants one quest may reward: a crowd at a concert must not mean a crowd of winners.</summary>
    public const int MaxWinners = 20;

    /// <summary>The most tokens one quest may give in all: winners × reward.</summary>
    public const int MaxQuestCost = 500;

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
        var window = draft.Window;
        switch (objective.Kind)
        {
            case ObjectiveKind.Collect:
                var resource = Catalog.FindResource(objective.ResourceKey);
                if (resource is null || resource.Kind != ResourceKind.Collectible)
                {
                    Add(DraftProblemCode.UnknownResource, "Obiectul de colectat nu există în catalog.");
                }

                if (objective.Count < 1 || objective.Count > MaxTargets || objective.Positions.Count != objective.Count)
                {
                    Add(DraftProblemCode.CountOutOfRange, $"O misiune cere între 1 și {MaxTargets} obiecte, fiecare cu locul lui.");
                }

                break;

            case ObjectiveKind.Attend:
                if (!string.IsNullOrEmpty(objective.ResourceKey) || objective.Positions.Count > 0)
                {
                    Add(DraftProblemCode.ObjectiveNotSupported, "O misiune de prezență nu pune obiecte pe hartă.");
                }

                var windowMinutes = (window.EndsUtc - window.StartsUtc).TotalMinutes;
                if (objective.Count < 1 || objective.Count > MaxDwellMinutes || (windowMinutes > 0 && objective.Count > windowMinutes))
                {
                    Add(DraftProblemCode.DwellOutOfRange, $"Prezența cere între 1 și {MaxDwellMinutes} de minute, cel mult cât ține intervalul misiunii.");
                }

                break;

            case ObjectiveKind.Steps:
                if (!string.IsNullOrEmpty(objective.ResourceKey) || objective.Positions.Count > 0)
                {
                    Add(DraftProblemCode.ObjectiveNotSupported, "O misiune de pași nu pune obiecte pe hartă.");
                }

                if (objective.Count < MinSteps || objective.Count > MaxSteps)
                {
                    Add(DraftProblemCode.StepsOutOfRange, $"Pașii: între {MinSteps} și {Count(MaxSteps)}.");
                }

                break;

            case ObjectiveKind.DuelStreak:
                if (!string.IsNullOrEmpty(objective.ResourceKey) || objective.Positions.Count > 0)
                {
                    Add(DraftProblemCode.ObjectiveNotSupported, "O misiune de dueluri nu pune obiecte pe hartă.");
                }

                var only = objective.OnlyAgainst?.Distinct().ToList() ?? [];
                if (objective.Count < MinStreak || objective.Count > MaxStreak)
                {
                    Add(DraftProblemCode.StreakOutOfRange, $"Victorii la rând: între {MinStreak} și {MaxStreak}.");
                }
                else if (objective.DifferentOpponents && only.Count > 0 && only.Count < objective.Count)
                {
                    Add(DraftProblemCode.StreakOutOfRange,
                        $"{objective.Count} victorii cu adversari diferiți cer cel puțin {objective.Count} participanți în listă, nu {only.Count}.");
                }

                if (world.Players is { } players && only.Any(id => !players.Contains(id)))
                {
                    Add(DraftProblemCode.UnknownOpponent, "Un participant din listă nu e la festival.");
                }

                break;

            default:
                Add(DraftProblemCode.ObjectiveNotSupported, "Tipul de obiectiv nu e suportat.");
                break;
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

        if (reward.MaxWinners < 1 || reward.MaxWinners > MaxWinners)
        {
            Add(DraftProblemCode.WinnersOutOfRange, $"Câștigători: între 1 și {MaxWinners}.");
        }
        else if (reward.Tokens >= MinRewardTokens && reward.Tokens <= MaxRewardTokens && reward.Tokens * reward.MaxWinners > MaxQuestCost)
        {
            Add(DraftProblemCode.CostOverBudget,
                $"Cost maxim peste buget: {reward.MaxWinners} × {reward.Tokens} = {Count(reward.MaxWinners * reward.Tokens)} de jetoane, maximum {MaxQuestCost}.");
        }

        if (reward.PrizeKey is not null && objective.Kind == ObjectiveKind.DuelStreak)
        {
            // Owner's decision: two friends can arrange a duel, so a series of them never wins a real prize.
            Add(DraftProblemCode.PrizeNotAllowed, StreakTokensOnly);
        }
        else if (reward.PrizeKey is not null)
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
