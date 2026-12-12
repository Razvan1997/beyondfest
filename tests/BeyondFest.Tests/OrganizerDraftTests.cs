using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// A mission written by the organizer in the form is a draft like any other: the same validator
/// judges it, only the organizer's approval publishes it, and writing it gives nothing to anybody.
/// </summary>
public sealed class OrganizerDraftTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private sealed record Session(HttpClient Http, JoinResponse Join);

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point) => new(point.Lat, point.Lng, 8, false);

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static async Task<HttpClient> AdminAsync(ServerFactory server) =>
        server.CreateClientWithToken(await server.AdminTokenAsync());

    private static async Task<Session> JoinAsync(ServerFactory server)
    {
        var join = await server.JoinAsync();
        return new Session(server.CreateClientWithToken(join.Token), join);
    }

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<AdminQuestsResponse> AdminQuestsAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminQuestsResponse>("/api/admin/quests", ServerFactory.Json))!;

    private static async Task<SpawnView> PublishAsync(HttpClient admin, string resourceKey, string zoneKey)
    {
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == zoneKey);
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon)));
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    private static Task<HttpResponseMessage> WriteAsync(HttpClient client, WriteDraftRequest request) =>
        client.PostAsJsonAsync("/api/admin/quest-drafts/manual", request, ServerFactory.Json);

    private static Task<HttpResponseMessage> ApproveAsync(HttpClient admin, Guid draftId) =>
        admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draftId));

    private static async Task<List<QuestView>> QuestsAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests.ToList();

    private static async Task<WorldResponse> WorldAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;

    private static async Task<int> WealthAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth;

    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>A mission the validator has nothing against, once Mira stands in the Chill Zone.</summary>
    private static WriteDraftRequest Mission() => new(
        Title: "Comoara de lângă hamace",
        NpcKey: "npc_explorer",
        NpcDialogue: "Am pierdut două teancuri de jetoane printre hamace. Mi le aduci?",
        ResourceKey: "coin_bundle",
        Count: 2,
        ZoneKey: "chill-zone",
        StartsInMinutes: 0,
        DurationMinutes: 60,
        RewardTokens: 15);

    [Fact]
    public async Task A_mission_written_by_the_organizer_passes_the_validator_and_is_played_after_approval()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);
        var mira = await PublishAsync(admin, "npc_explorer", "chill-zone");
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == "chill-zone");
        var before = await InDatabaseAsync(isolated, async db =>
            (Spawns: await db.Spawns.CountAsync(), Quests: await db.Quests.CountAsync()));

        var written = await WriteAsync(admin, Mission() with { Title = "  Comoara de   lângă hamace \n" });
        var draft = await ReadAsync<QuestDraftView>(written);

        // A draft and nothing else: the validator's verdict comes with it, nothing is on the map yet.
        Assert.Equal(HttpStatusCode.OK, written.StatusCode);
        Assert.Equal(DraftSource.Organizer, draft.Source);
        Assert.Equal(DraftStatus.Pending, draft.Status);
        Assert.Empty(draft.Problems);
        Assert.Equal("Comoara de lângă hamace", draft.Content.Title);
        Assert.Equal(ObjectiveKind.Collect, draft.Content.Objective.Kind);
        Assert.Equal(2, draft.Content.Objective.Positions.Count);
        Assert.All(draft.Content.Objective.Positions, position => Assert.True(Geo.IsInside(position, zone.Polygon)));
        Assert.All(draft.Content.Objective.Positions, position => Assert.True(Geo.DistanceMeters(position, mira.Position) >= 7.5));
        Assert.InRange(draft.Content.Window.StartsUtc, DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(1));
        Assert.Equal(TimeSpan.FromMinutes(60), draft.Content.Window.EndsUtc - draft.Content.Window.StartsUtc);
        Assert.Equal(before, await InDatabaseAsync(isolated, async db =>
            (Spawns: await db.Spawns.CountAsync(), Quests: await db.Quests.CountAsync())));
        Assert.Empty(await QuestsAsync(player));
        Assert.DoesNotContain((await WorldAsync(player)).Spawns, spawn => spawn.Kind == ResourceKind.Collectible);

        // The organizer's approval is what publishes it, through the same route as a scenario's draft.
        var approved = await ApproveAsync(admin, draft.Id);
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        var published = Assert.Single((await ReadAsync<AdminQuestsResponse>(approved)).Quests);
        Assert.Equal(DraftSource.Organizer, published.Source);
        Assert.Equal("Comoara de lângă hamace", published.Title);

        // And it is played like any quest: taken from the character, finished on the server, paid once.
        var offered = Assert.Single(await QuestsAsync(player));
        Assert.Equal(QuestPlayerState.Offered, offered.State);
        var accepted = await player.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(offered.Id, At(mira.Position)));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        var targets = (await WorldAsync(player)).Spawns.Where(spawn => spawn.Kind == ResourceKind.Collectible).ToList();
        Assert.Equal(2, targets.Count);
        foreach (var target in targets)
        {
            var claimed = await player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(target.Id, At(target.Position)));
            Assert.Equal(HttpStatusCode.OK, claimed.StatusCode);
        }

        Assert.Equal(QuestPlayerState.Completed, Assert.Single(await QuestsAsync(player)).State);
        var bundle = Catalog.FindResource("coin_bundle")!.DefaultTokens;
        Assert.Equal((2 * bundle) + 15, await WealthAsync(player));
        Assert.Equal(1, Assert.Single((await AdminQuestsAsync(admin)).Quests).Completed);
    }

    public static TheoryData<string, DraftProblemCode> Refused => new()
    {
        { "reward", DraftProblemCode.RewardOverBudget },
        { "zone", DraftProblemCode.ZoneNotAuthorized },
        { "unknown-zone", DraftProblemCode.UnknownZone },
        { "npc", DraftProblemCode.UnknownNpc },
        { "npc-off-map", DraftProblemCode.NpcNotOnMap },
        { "window", DraftProblemCode.WindowInvalid },
        { "long-window", DraftProblemCode.WindowTooLong },
        { "count", DraftProblemCode.CountOutOfRange },
        { "no-count", DraftProblemCode.CountOutOfRange },
        { "resource", DraftProblemCode.UnknownResource },
        { "prize", DraftProblemCode.UnknownPrize },
        { "text", DraftProblemCode.TextMissing },
    };

    [Theory]
    [MemberData(nameof(Refused))]
    public async Task What_the_validator_refuses_in_a_scenario_it_refuses_in_a_written_mission(string what, DraftProblemCode expected)
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        if (!(await AdminWorldAsync(admin)).Spawns.Any(spawn => spawn.ResourceKey == "npc_explorer"))
        {
            await PublishAsync(admin, "npc_explorer", "chill-zone");
        }

        var request = what switch
        {
            "reward" => Mission() with { RewardTokens = QuestDraftValidator.MaxRewardTokens + 1 },
            "zone" => Mission() with { ZoneKey = "backstage" },
            "unknown-zone" => Mission() with { ZoneKey = "the-moon" },
            "npc" => Mission() with { NpcKey = "npc_ghost" },
            "npc-off-map" => Mission() with { NpcKey = "npc_barista" },
            "window" => Mission() with { StartsInMinutes = -120, DurationMinutes = 60 },
            "long-window" => Mission() with { DurationMinutes = ((int)QuestDraftValidator.MaxWindow.TotalMinutes) + 1 },
            "count" => Mission() with { Count = QuestDraftValidator.MaxTargets + 1 },
            "no-count" => Mission() with { Count = 0 },
            "resource" => Mission() with { ResourceKey = "chest_rare" },
            "prize" => Mission() with { RewardPrizeKey = "golden_ticket" },
            _ => Mission() with { NpcDialogue = "   " },
        };

        var written = await WriteAsync(admin, request);
        var draft = await ReadAsync<QuestDraftView>(written);

        // Saved as a draft with exactly the validator's own verdict, word for word.
        Assert.Equal(HttpStatusCode.OK, written.StatusCode);
        var problem = Assert.Single(draft.Problems);
        Assert.Equal(expected, problem.Code);
        var world = await InDatabaseAsync(factory, async db =>
        {
            var festival = await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleAsync(f => f.EventCode == ServerFactory.EventCode);
            return await AdminQuestEndpoints.DraftWorldAsync(db, festival, DateTime.UtcNow, CancellationToken.None);
        });
        Assert.Equal(QuestDraftValidator.Validate(draft.Content, world).Select(p => p.Message), draft.Problems.Select(p => p.Message));

        // It cannot be published, and participants never hear of it.
        var approved = await ApproveAsync(admin, draft.Id);
        Assert.Equal(HttpStatusCode.Conflict, approved.StatusCode);
        Assert.Equal(ApiErrorCode.DraftInvalid, (await ReadAsync<ApiError>(approved)).Code);
        Assert.Empty(await QuestsAsync(player));
        Assert.Empty((await AdminQuestsAsync(admin)).Quests);
    }

    [Fact]
    public async Task Only_the_organizer_writes_a_mission()
    {
        var player = await JoinAsync(factory);
        var drafts = await InDatabaseAsync(factory, db => db.QuestDrafts.CountAsync());

        Assert.Equal(HttpStatusCode.Forbidden, (await WriteAsync(player.Http, Mission())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await WriteAsync(factory.CreateClient(), Mission())).StatusCode);
        Assert.Equal(drafts, await InDatabaseAsync(factory, db => db.QuestDrafts.CountAsync()));
    }

    [Fact]
    public async Task Texts_longer_than_the_limits_are_refused_before_a_draft_is_saved()
    {
        var admin = await AdminAsync(factory);
        var rules = (await AdminQuestsAsync(admin)).Rules;
        Assert.Equal(OrganizerDrafts.MaxTitleLength, rules.MaxTitleLength);
        Assert.Equal(OrganizerDrafts.MaxDialogueLength, rules.MaxDialogueLength);
        var drafts = await InDatabaseAsync(factory, db => db.QuestDrafts.CountAsync());

        var longTitle = await WriteAsync(admin, Mission() with { Title = new string('a', rules.MaxTitleLength + 1) });
        var longLine = await WriteAsync(admin, Mission() with { NpcDialogue = new string('a', rules.MaxDialogueLength + 1) });

        Assert.Equal(HttpStatusCode.UnprocessableEntity, longTitle.StatusCode);
        Assert.Equal(ApiErrorCode.DraftInvalid, (await ReadAsync<ApiError>(longTitle)).Code);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, longLine.StatusCode);
        Assert.Equal(drafts, await InDatabaseAsync(factory, db => db.QuestDrafts.CountAsync()));
    }

    [Fact]
    public async Task Writing_again_for_the_same_character_replaces_the_draft_that_was_waiting()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        await PublishAsync(admin, "npc_explorer", "chill-zone");
        await PublishAsync(admin, "npc_dj", "discovery-stage");
        var scenario = await ReadAsync<QuestDraftView>(
            await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S2")));

        var first = await ReadAsync<QuestDraftView>(await WriteAsync(admin, Mission()));
        var other = await ReadAsync<QuestDraftView>(await WriteAsync(admin, Mission() with
        {
            NpcKey = "npc_dj", ZoneKey = "discovery-stage", Title = "Sunetul de la scena mică",
        }));
        var second = await ReadAsync<QuestDraftView>(await WriteAsync(admin, Mission() with { RewardTokens = 20 }));

        // One written draft per character; the scenario's draft of the same character is another thing and stays.
        var waiting = (await AdminQuestsAsync(admin)).Drafts.Where(draft => draft.Status == DraftStatus.Pending).ToList();
        Assert.Equal(
            new[] { scenario.Id, other.Id, second.Id }.Order(),
            waiting.Select(draft => draft.Id).Order());
        Assert.DoesNotContain(waiting, draft => draft.Id == first.Id);
        Assert.Equal(DraftSource.Scenario, waiting.Single(draft => draft.Id == scenario.Id).Source);
        Assert.Equal(20, waiting.Single(draft => draft.Id == second.Id).Content.Reward.Tokens);
        Assert.Equal(HttpStatusCode.NotFound, (await ApproveAsync(admin, first.Id)).StatusCode);
    }

    [Fact]
    public async Task The_places_chosen_for_the_objects_are_inside_the_zone_apart_and_always_the_same()
    {
        var zones = await InDatabaseAsync(factory, async db =>
            (await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleAsync(f => f.EventCode == ServerFactory.EventCode)).Zones.ToList());
        var shapes = zones.Select(zone => zone.ToShape()).ToList();

        foreach (var zone in zones.Where(zone => zone.Kind != ZoneKind.Forbidden))
        {
            for (var count = 1; count <= QuestDraftValidator.MaxTargets; count++)
            {
                var places = DraftPlacement.Spread(zone, zones, count);

                Assert.Equal(count, places.Count);
                Assert.All(places, place => Assert.True(Geo.IsInside(place, zone.Polygon), $"{zone.Key}: a place outside the zone"));
                Assert.All(places, place => Assert.True(Geo.IsPlacementAllowed(place, shapes), $"{zone.Key}: a place where nothing may be put"));
                for (var a = 0; a < places.Count; a++)
                {
                    for (var b = a + 1; b < places.Count; b++)
                    {
                        Assert.True(Geo.DistanceMeters(places[a], places[b]) >= 9, $"{zone.Key}: two objects on top of each other");
                    }
                }

                Assert.Equal(places, DraftPlacement.Spread(zone, zones, count));
            }
        }

        // What is already on the map is left alone: nothing lands on the character that offers the quest.
        var chill = zones.Single(zone => zone.Key == "chill-zone");
        var character = DraftPlacement.Spread(chill, zones, 1)[0];
        var around = DraftPlacement.Spread(chill, zones, QuestDraftValidator.MaxTargets, [character]);
        Assert.All(around, place => Assert.True(Geo.DistanceMeters(place, character) >= 7.5, "an object at the character's feet"));
        Assert.All(around, place => Assert.True(Geo.IsInside(place, chill.Polygon)));

        // A zone that accepts nothing still gets places inside it, so the validator blames the zone, not the places.
        var backstage = zones.Single(zone => zone.Key == "backstage");
        Assert.All(DraftPlacement.Spread(backstage, zones, 2), place => Assert.True(Geo.IsInside(place, backstage.Polygon)));
        Assert.Empty(DraftPlacement.Spread(backstage, zones, 0));
    }
}
