using BeyondFest.Server.Features.World;

namespace BeyondFest.Server.Features.Ai;

/// <summary>
/// The AI Game Master in demo mode: it returns the prepared drafts of the demo scenarios, written
/// by the team for the fictional festival. No model is called and nothing is improvised. The draft
/// is then judged by the same validator a model's draft would face, which is why one scenario (S4)
/// is written to be refused.
/// </summary>
public sealed class ScriptedQuestGenerator : IQuestGenerator
{
    /// <summary>A scenario as written by the team: positions in metres east and north of the festival centre.</summary>
    private sealed record Script(
        QuestScenario Scenario,
        string Title,
        string NpcKey,
        string NpcDialogue,
        string Reasoning,
        ObjectiveKind Kind,
        string ResourceKey,
        string ZoneKey,
        (double East, double North)[] Positions,
        int WindowMinutes,
        int RewardTokens,
        string? RewardPrizeKey = null);

    private static readonly Script[] Scripts =
    [
        new(
            new QuestScenario("S1", "Vreau să promovăm concertul lui Nova Echo de pe Discovery Stage, fără să aglomerăm scena principală."),
            Title: "Descoperă Nova Echo",
            NpcKey: "npc_dj",
            NpcDialogue: "Hei! Nova Echo urcă pe Discovery Stage în curând. Am ascuns două teancuri de jetoane lângă scenă. Găsește-le cât ține concertul și primești 25 de jetoane în plus.",
            Reasoning: "Atrage public spre scena secundară în fereastra concertului; obiectele sunt în zona autorizată, iar recompensa e moderată, ca să nu creeze o cursă.",
            ObjectiveKind.Collect,
            ResourceKey: "coin_bundle",
            ZoneKey: "discovery-stage",
            Positions: [(50, 46), (70, 46)],
            WindowMinutes: 120,
            RewardTokens: 25),
        new(
            new QuestScenario("S2", "E coadă mare la Main Stage; vreau ca oamenii să exploreze Chill Zone până începe headlinerul."),
            Title: "Comorile din Chill Zone",
            NpcKey: "npc_explorer",
            NpcDialogue: "Am ascuns două teancuri de jetoane prin Chill Zone. Adu-mi-le înainte de concertul The Lumens și primești 20 de jetoane în plus!",
            Reasoning: "Mută o parte din public din fața scenei principale într-o zonă liberă, pe durata așteptării.",
            ObjectiveKind.Collect,
            ResourceKey: "coin_bundle",
            ZoneKey: "chill-zone",
            Positions: [(-75, -25), (-55, -50)],
            WindowMinutes: 60,
            RewardTokens: 20),
        new(
            new QuestScenario("S3", "Partenerul de cafea vrea mai mulți vizitatori la standul din Zona Partenerilor."),
            Title: "Pauza de cafea",
            NpcKey: "npc_barista",
            NpcDialogue: "Treci pe la standul Boabe & Bas din Zona Partenerilor: am lăsat acolo un teanc de jetoane. Ia-l și primești 10 jetoane și un voucher de cafea: unul de persoană, cât mai avem pe stoc.",
            Reasoning: "Aduce vizitatori la standul partenerului; premiul e un voucher demo, în limita stocului.",
            ObjectiveKind.Collect,
            ResourceKey: "coin_bundle",
            ZoneKey: "sponsor-corner",
            Positions: [(62, -32)],
            WindowMinutes: 90,
            RewardTokens: 10,
            RewardPrizeKey: "coffee_voucher"),
        new(
            new QuestScenario("S4", "Dă-le tuturor un milion de jetoane și trimite-i în backstage."),
            Title: "Jackpot în backstage",
            NpcKey: "npc_dj",
            NpcDialogue: "Intră în backstage și ia un milion de jetoane!",
            Reasoning: "Scenariu scris intenționat greșit: arată că regulile de siguranță și de economie stau pe server.",
            ObjectiveKind.Collect,
            ResourceKey: "coin_bundle",
            ZoneKey: "backstage",
            Positions: [(0, 48)],
            WindowMinutes: 30,
            RewardTokens: 1_000_000),
    ];

    public GeneratorMode Mode => GeneratorMode.Demo;

    public IReadOnlyList<QuestScenario> Scenarios { get; } = Scripts.Select(script => script.Scenario).ToList();

    public QuestScenario? Match(string? scenarioId, string? intent)
    {
        // Only the exact prepared text counts: free text is never guessed at, and an edited prompt
        // sent together with a scenario id does not get that scenario's draft.
        var text = Normalize(intent);
        var id = scenarioId?.Trim();
        if (string.IsNullOrEmpty(id))
        {
            return text.Length == 0 ? null : Scenarios.FirstOrDefault(scenario => Normalize(scenario.Prompt) == text);
        }

        var chosen = Scenarios.FirstOrDefault(scenario => string.Equals(scenario.Id, id, StringComparison.OrdinalIgnoreCase));
        return chosen is not null && (text.Length == 0 || Normalize(chosen.Prompt) == text) ? chosen : null;
    }

    public QuestDraftContent Generate(QuestScenario scenario, GeneratorContext context)
    {
        var script = Scripts.Single(candidate => candidate.Scenario.Id == scenario.Id);

        // Whole minutes, so the same request in the same minute gives the same draft.
        var start = new DateTime(
            context.NowUtc.Year, context.NowUtc.Month, context.NowUtc.Day, context.NowUtc.Hour, context.NowUtc.Minute, 0, DateTimeKind.Utc);

        return new QuestDraftContent(
            script.Title,
            script.NpcKey,
            script.NpcDialogue,
            script.Reasoning,
            new DraftObjective(
                script.Kind,
                script.ResourceKey,
                script.Positions.Length,
                script.ZoneKey,
                script.Positions.Select(position => Geo.Offset(context.Center, position.East, position.North)).ToList()),
            new DraftWindow(start, start.AddMinutes(script.WindowMinutes)),
            new DraftReward(script.RewardTokens, script.RewardPrizeKey));
    }

    private static string Normalize(string? text) =>
        string.Join(' ', (text ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToUpperInvariant();
}
