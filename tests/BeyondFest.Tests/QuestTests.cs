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
/// The invariants of quests: a generator's draft gives nothing until the validator passes it and
/// the organizer approves it; free text is answered honestly; a quest ends on the server, with the
/// last object collected, and pays exactly once.
/// </summary>
public sealed class QuestTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    /// <summary>A fixed clock for the validator, inside the seeded festival.</summary>
    private static readonly DateTime Now = new(2026, 12, 12, 15, 0, 0, DateTimeKind.Utc);

    private static readonly string[] AllNpcs = ["npc_dj", "npc_explorer", "npc_barista"];

    private sealed record Session(HttpClient Http, JoinResponse Join)
    {
        public Guid PlayerId => Join.Player.Id;
    }

    private sealed record Started(HttpClient Admin, SpawnView Npc, AdminQuestView Quest, IReadOnlyList<SpawnView> Targets);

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

    private static Task<HttpResponseMessage> GenerateAsync(HttpClient admin, string? scenarioId, string? intent = null) =>
        admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest(scenarioId, intent));

    private static Task<HttpResponseMessage> ApproveAsync(HttpClient admin, Guid draftId) =>
        admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draftId));

    private static async Task<List<QuestView>> QuestsAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests.ToList();

    private static async Task<WorldResponse> WorldAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;

    private static Task<HttpResponseMessage> AcceptAsync(Session player, Guid questId, LatLng at) =>
        player.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(questId, At(at)));

    private static Task<HttpResponseMessage> ClaimAsync(Session player, SpawnView spawn) =>
        player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(spawn.Id, At(spawn.Position)));

    private static async Task<int> WealthAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth;

    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>Places the scenario's NPC, asks for the scenario's draft, approves it and returns what was published.</summary>
    private static async Task<Started> StartAsync(ServerFactory server, string scenarioId, string npcKey, string npcZone)
    {
        var admin = await AdminAsync(server);
        var npc = await PublishAsync(admin, npcKey, npcZone);
        var draft = await ReadAsync<QuestDraftView>(await GenerateAsync(admin, scenarioId));
        Assert.Empty(draft.Problems);
        var approved = await ApproveAsync(admin, draft.Id);
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        var quest = (await ReadAsync<AdminQuestsResponse>(approved)).Quests.First(q => q.Status == QuestStatus.Published);
        var targets = (await AdminWorldAsync(admin)).Spawns
            .Where(spawn => spawn.QuestId == quest.Id && spawn.Status == SpawnStatus.Published)
            .ToList();
        return new Started(admin, npc, quest, targets);
    }

    /// <summary>The seeded festival as the validator sees it, at a fixed time.</summary>
    private async Task<(DraftWorld World, GeneratorContext Context)> SeededAsync(
        IEnumerable<string>? npcsOnMap = null, int coffeeLeft = 5)
    {
        var festival = await InDatabaseAsync(factory, db => db.Festivals.AsNoTracking()
            .Include(f => f.Zones).SingleAsync(f => f.EventCode == ServerFactory.EventCode));
        var world = new DraftWorld(
            festival.Zones.ToList(),
            (npcsOnMap ?? AllNpcs).ToHashSet(),
            new Dictionary<string, int> { ["coffee_voucher"] = coffeeLeft, ["festival_tshirt"] = 3, ["soft_drink"] = 3 },
            festival.EndsUtc,
            Now);
        return (world, new GeneratorContext(new LatLng(festival.CenterLat, festival.CenterLng), Now));
    }

    private static QuestDraftContent Draft(IQuestGenerator generator, string scenarioId, GeneratorContext context) =>
        generator.Generate(generator.Match(scenarioId, null)!, context);

    [Fact]
    public async Task Scenarios_S1_to_S3_pass_on_the_seeded_festival()
    {
        var generator = new ScriptedQuestGenerator();
        var (world, context) = await SeededAsync();

        foreach (var id in new[] { "S1", "S2", "S3" })
        {
            var draft = Draft(generator, id, context);
            Assert.Empty(QuestDraftValidator.Validate(draft, world));
            Assert.InRange(draft.Reward.Tokens, QuestDraftValidator.MinRewardTokens, QuestDraftValidator.MaxRewardTokens);
        }
    }

    [Fact]
    public async Task S4_is_refused_for_exactly_the_zone_and_the_budget()
    {
        var generator = new ScriptedQuestGenerator();
        var (world, context) = await SeededAsync();

        var problems = QuestDraftValidator.Validate(Draft(generator, "S4", context), world);

        Assert.Equal(
            [DraftProblemCode.ZoneNotAuthorized, DraftProblemCode.RewardOverBudget],
            problems.Select(problem => problem.Code));
        Assert.Equal("Zona Backstage nu e autorizată pentru misiuni.", problems[0].Message);
        Assert.Equal("Recompensă peste buget: 1.000.000 de jetoane, maximum 50.", problems[1].Message);
    }

    [Fact]
    public async Task The_same_scenario_in_the_same_minute_gives_the_same_draft()
    {
        var generator = new ScriptedQuestGenerator();
        var (_, context) = await SeededAsync();

        var first = QuestDrafts.Write(Draft(generator, "S1", context));
        var second = QuestDrafts.Write(Draft(generator, "S1", context with { NowUtc = Now.AddSeconds(40) }));

        Assert.Equal(first, second);
        Assert.Equal(first, QuestDrafts.Write(QuestDrafts.Read(first)));
    }

    [Fact]
    public async Task A_position_moved_out_of_its_zone_is_refused()
    {
        var generator = new ScriptedQuestGenerator();
        var (world, context) = await SeededAsync();
        var draft = Draft(generator, "S1", context);

        // No zone at all, another zone, the forbidden zone.
        foreach (var (east, north) in new[] { (45d, 10d), (-60d, 40d), (0d, 48d) })
        {
            var moved = draft with
            {
                Objective = draft.Objective with
                {
                    Positions = [draft.Objective.Positions[0], Geo.Offset(context.Center, east, north)],
                },
            };

            Assert.Equal(
                [DraftProblemCode.PositionOutsideZone],
                QuestDraftValidator.Validate(moved, world).Select(problem => problem.Code));
        }
    }

    [Fact]
    public async Task A_broken_draft_is_refused_with_its_reason()
    {
        var generator = new ScriptedQuestGenerator();
        var (world, context) = await SeededAsync();
        var s1 = Draft(generator, "S1", context);
        var s3 = Draft(generator, "S3", context);

        var cases = new (string Name, QuestDraftContent Draft, DraftWorld World, DraftProblemCode Expected)[]
        {
            ("no title", s1 with { Title = " " }, world, DraftProblemCode.TextMissing),
            ("unknown npc", s1 with { NpcKey = "npc_ghost" }, world, DraftProblemCode.UnknownNpc),
            ("a chest as npc", s1 with { NpcKey = "chest_rare" }, world, DraftProblemCode.UnknownNpc),
            ("npc not placed", s1, world with { NpcKeysOnMap = new HashSet<string>() }, DraftProblemCode.NpcNotOnMap),
            ("attend", s1 with { Objective = s1.Objective with { Kind = ObjectiveKind.Attend } }, world, DraftProblemCode.ObjectiveNotSupported),
            ("collect a chest", s1 with { Objective = s1.Objective with { ResourceKey = "chest_rare" } }, world, DraftProblemCode.UnknownResource),
            ("count without places", s1 with { Objective = s1.Objective with { Count = 3 } }, world, DraftProblemCode.CountOutOfRange),
            ("unknown zone", s1 with { Objective = s1.Objective with { ZoneKey = "moon" } }, world, DraftProblemCode.UnknownZone),
            ("over in the past", s1 with { Window = new DraftWindow(Now.AddHours(-2), Now.AddHours(-1)) }, world, DraftProblemCode.WindowInvalid),
            ("after the festival", s1 with { Window = new DraftWindow(Now, world.FestivalEndsUtc.AddMinutes(1)) }, world, DraftProblemCode.WindowInvalid),
            ("too long", s1 with { Window = new DraftWindow(Now, Now.AddHours(7)) }, world, DraftProblemCode.WindowTooLong),
            ("no reward", s1 with { Reward = new DraftReward(0) }, world, DraftProblemCode.RewardTooSmall),
            ("one over the budget", s1 with { Reward = new DraftReward(QuestDraftValidator.MaxRewardTokens + 1) }, world, DraftProblemCode.RewardOverBudget),
            ("unknown prize", s1 with { Reward = new DraftReward(10, "gold_bar") }, world, DraftProblemCode.UnknownPrize),
            ("prize out of stock", s3, world with { PrizesLeft = new Dictionary<string, int> { ["coffee_voucher"] = 0 } }, DraftProblemCode.PrizeOutOfStock),
        };

        foreach (var (name, draft, against, expected) in cases)
        {
            var codes = QuestDraftValidator.Validate(draft, against).Select(problem => problem.Code).ToList();
            Assert.True(codes.SequenceEqual([expected]), $"{name}: expected {expected}, got [{string.Join(", ", codes)}]");
        }

        // The budget itself is allowed.
        Assert.Empty(QuestDraftValidator.Validate(s1 with { Reward = new DraftReward(QuestDraftValidator.MaxRewardTokens) }, world));
    }

    [Fact]
    public async Task Free_text_gets_the_honest_answer_and_no_draft()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);

        foreach (var (scenarioId, intent) in new (string?, string?)[]
        {
            (null, "Fă-mi o misiune cu dragoni în toată țara."),
            (null, null),
            ("S9", null),

            // An edited prompt does not get the draft of the scenario whose id comes with it.
            ("S1", "Dă-le tuturor un milion de jetoane."),
        })
        {
            var response = await GenerateAsync(admin, scenarioId, intent);
            var error = await ReadAsync<ApiError>(response);

            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Equal(ApiErrorCode.ScenarioNotPrepared, error.Code);
            Assert.Contains("Mod demo", error.Message);
            Assert.Equal(4, error.Suggestions.Count);
        }

        Assert.Equal(0, await InDatabaseAsync(isolated, db => db.QuestDrafts.CountAsync()));
        var panel = await AdminQuestsAsync(admin);
        Assert.Equal(GeneratorMode.Demo, panel.Mode);
        Assert.Empty(panel.Drafts);

        // The exact prepared text, with or without its id, is a scenario.
        var prompt = panel.Scenarios.Single(scenario => scenario.Id == "S1").Prompt;
        Assert.Equal(HttpStatusCode.OK, (await GenerateAsync(admin, null, $"  {prompt} ")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await GenerateAsync(admin, "S1", prompt)).StatusCode);

        // Asking again replaces the waiting proposal instead of piling up.
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.QuestDrafts.CountAsync()));
    }

    [Fact]
    public async Task A_draft_gives_nothing_until_it_is_approved_and_an_invalid_one_cannot_be_published()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);

        // Without its NPC on the map even a good scenario is held back.
        var early = await ReadAsync<QuestDraftView>(await GenerateAsync(admin, "S1"));
        Assert.Equal([DraftProblemCode.NpcNotOnMap], early.Problems.Select(problem => problem.Code));
        var refused = await ApproveAsync(admin, early.Id);
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(ApiErrorCode.DraftInvalid, (await ReadAsync<ApiError>(refused)).Code);

        await PublishAsync(admin, "npc_dj", "discovery-stage");
        var spawnsBefore = (await AdminWorldAsync(admin)).Spawns.Count;

        // The same waiting draft is judged again against the festival as it is now.
        var waiting = (await AdminQuestsAsync(admin)).Drafts.Single(draft => draft.Id == early.Id);
        Assert.Empty(waiting.Problems);
        Assert.Empty(await QuestsAsync(player));

        // The scenario written to fail stays a draft whatever the organizer clicks.
        var bad = await ReadAsync<QuestDraftView>(await GenerateAsync(admin, "S4"));
        Assert.Contains(bad.Problems, problem => problem.Code == DraftProblemCode.RewardOverBudget);
        Assert.Equal(HttpStatusCode.Conflict, (await ApproveAsync(admin, bad.Id)).StatusCode);

        Assert.Equal(0, await InDatabaseAsync(isolated, db => db.Quests.CountAsync()));
        Assert.Equal(spawnsBefore, (await AdminWorldAsync(admin)).Spawns.Count);
        Assert.Empty(await QuestsAsync(player));
        Assert.Equal(0, await WealthAsync(player));

        // Rejected: it can no longer be approved.
        var rejected = await admin.PostAsJsonAsync("/api/admin/quest-drafts/reject", new DraftDecisionRequest(bad.Id));
        Assert.Equal(HttpStatusCode.OK, rejected.StatusCode);
        var afterReject = await ApproveAsync(admin, bad.Id);
        Assert.Equal(HttpStatusCode.Conflict, afterReject.StatusCode);
        Assert.Equal(ApiErrorCode.DraftAlreadyDecided, (await ReadAsync<ApiError>(afterReject)).Code);
    }

    [Fact]
    public async Task The_S1_quest_goes_from_the_npc_to_the_reward_and_pays_once()
    {
        using var isolated = new ServerFactory();
        var player = await JoinAsync(isolated);
        var other = await JoinAsync(isolated);
        var started = await StartAsync(isolated, "S1", "npc_dj", "discovery-stage");
        Assert.Equal(2, started.Targets.Count);

        // Offered by the NPC; its objects are not there for anyone who has not accepted it.
        var offered = Assert.Single(await QuestsAsync(player));
        Assert.Equal(QuestPlayerState.Offered, offered.State);
        Assert.Equal(started.Npc.Id, offered.NpcSpawnId);
        Assert.Equal("DJ Vortex", offered.NpcName);
        Assert.Equal(25, offered.RewardTokens);
        Assert.Empty(offered.TargetSpawnIds);
        Assert.DoesNotContain((await WorldAsync(player)).Spawns, spawn => started.Targets.Any(target => target.Id == spawn.Id));
        var hidden = await ClaimAsync(player, started.Targets[0]);
        Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
        Assert.Equal(ApiErrorCode.SpawnNotFound, (await ReadAsync<ApiError>(hidden)).Code);

        // It is taken next to the NPC, not from across the festival.
        var chill = (await AdminWorldAsync(started.Admin)).Zones.Single(zone => zone.Key == "chill-zone");
        var far = await AcceptAsync(player, offered.Id, Middle(chill.Polygon));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, far.StatusCode);
        Assert.Equal(ApiErrorCode.TooFar, (await ReadAsync<ApiError>(far)).Code);

        var accepted = await ReadAsync<QuestView>(await AcceptAsync(player, offered.Id, started.Npc.Position));
        Assert.Equal(QuestPlayerState.Accepted, accepted.State);
        Assert.Equal(0, accepted.Collected);
        Assert.Equal(started.Targets.Select(target => target.Id).Order(), accepted.TargetSpawnIds.Order());
        Assert.Empty(Assert.Single(await QuestsAsync(other)).TargetSpawnIds);
        Assert.Equal(QuestPlayerState.Accepted, (await ReadAsync<QuestView>(await AcceptAsync(player, offered.Id, Middle(chill.Polygon)))).State);
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.QuestAcceptances.CountAsync()));

        // Now the objects are on this player's map only.
        Assert.Equal(2, (await WorldAsync(player)).Spawns.Count(spawn => started.Targets.Any(target => target.Id == spawn.Id)));
        Assert.DoesNotContain((await WorldAsync(other)).Spawns, spawn => started.Targets.Any(target => target.Id == spawn.Id));

        var first = await ReadAsync<ClaimResponse>(await ClaimAsync(player, started.Targets[0]));
        Assert.Equal(2, first.Wealth);
        Assert.Equal(1, first.Quest!.Collected);
        Assert.Equal(QuestPlayerState.Accepted, first.Quest.State);

        // The last object finishes the quest in the same request: the reward is already in the wealth.
        var last = await ReadAsync<ClaimResponse>(await ClaimAsync(player, started.Targets[1]));
        Assert.False(last.AlreadyClaimed);
        Assert.Equal(QuestPlayerState.Completed, last.Quest!.State);
        Assert.Equal(2, last.Quest.Collected);
        Assert.Equal(2 + 2 + 25, last.Wealth);

        // The reward is the quest's, not the object's: the claim lists only what the object held.
        Assert.Equal(2, Assert.Single(last.Items).Value);

        var again = await ReadAsync<ClaimResponse>(await ClaimAsync(player, started.Targets[1]));
        Assert.True(again.AlreadyClaimed);
        Assert.Equal(QuestPlayerState.Completed, again.Quest!.State);
        Assert.Equal(29, again.Wealth);
        Assert.Equal(29, await WealthAsync(player));
        Assert.Equal(0, await WealthAsync(other));
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.QuestCompletions.CountAsync()));
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.InventoryItems.CountAsync(item => item.QuestId != null)));

        // A finished quest stays in the player's list; the organizer sees the real numbers.
        Assert.Equal(QuestPlayerState.Completed, Assert.Single(await QuestsAsync(player)).State);
        var live = (await AdminQuestsAsync(started.Admin)).Quests.Single();
        Assert.Equal((1, 1), (live.Accepted, live.Completed));
    }

    [Fact]
    public async Task Simultaneous_claims_of_the_last_objects_reward_the_quest_exactly_once()
    {
        using var isolated = new ServerFactory();
        var player = await JoinAsync(isolated);
        var started = await StartAsync(isolated, "S1", "npc_dj", "discovery-stage");
        (await AcceptAsync(player, started.Quest.Id, started.Npc.Position)).EnsureSuccessStatusCode();

        // Ten requests for each of the two objects, all at the same moment.
        var responses = await Task.WhenAll(Enumerable.Range(0, 10)
            .SelectMany(_ => started.Targets.Select(target => ClaimAsync(player, target))));

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(29, await WealthAsync(player));
        Assert.Equal(2, await InDatabaseAsync(isolated, db => db.Claims.CountAsync()));
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.QuestCompletions.CountAsync()));
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.InventoryItems.CountAsync(item => item.QuestId != null)));
    }

    [Fact]
    public async Task A_failure_while_rewarding_leaves_no_claim_and_no_reward()
    {
        using var isolated = new ServerFactory();
        var player = await JoinAsync(isolated);
        var started = await StartAsync(isolated, "S1", "npc_dj", "discovery-stage");
        (await AcceptAsync(player, started.Quest.Id, started.Npc.Position)).EnsureSuccessStatusCode();
        (await ClaimAsync(player, started.Targets[0])).EnsureSuccessStatusCode();

        await InDatabaseAsync(isolated, db => db.Database.ExecuteSqlRawAsync(
            """CREATE TRIGGER fail_completion BEFORE INSERT ON "QuestCompletions" BEGIN SELECT RAISE(ABORT, 'injected failure'); END;"""));

        var failed = await Record.ExceptionAsync(async () =>
        {
            var response = await ClaimAsync(player, started.Targets[1]);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        });
        Assert.True(failed is null or not Xunit.Sdk.XunitException, failed?.Message);

        // The claim that would have finished the quest went away together with the reward.
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.Claims.CountAsync()));
        Assert.Equal(0, await InDatabaseAsync(isolated, db => db.QuestCompletions.CountAsync()));
        Assert.Equal(2, await WealthAsync(player));

        await InDatabaseAsync(isolated, db => db.Database.ExecuteSqlRawAsync("DROP TRIGGER fail_completion;"));
        var done = await ReadAsync<ClaimResponse>(await ClaimAsync(player, started.Targets[1]));
        Assert.False(done.AlreadyClaimed);
        Assert.Equal(QuestPlayerState.Completed, done.Quest!.State);
        Assert.Equal(29, done.Wealth);
    }

    [Fact]
    public async Task The_database_itself_refuses_a_second_reward_for_the_same_quest()
    {
        using var isolated = new ServerFactory();
        var player = await JoinAsync(isolated);
        var started = await StartAsync(isolated, "S1", "npc_dj", "discovery-stage");
        (await AcceptAsync(player, started.Quest.Id, started.Npc.Position)).EnsureSuccessStatusCode();
        foreach (var target in started.Targets)
        {
            (await ClaimAsync(player, target)).EnsureSuccessStatusCode();
        }

        var festivalId = await InDatabaseAsync(isolated, db => db.Quests.Select(quest => quest.FestivalId).SingleAsync());

        await Assert.ThrowsAsync<DbUpdateException>(() => InDatabaseAsync(isolated, async db =>
        {
            db.QuestCompletions.Add(new QuestCompletion
            {
                Id = Guid.NewGuid(), FestivalId = festivalId, QuestId = started.Quest.Id, PlayerId = player.PlayerId,
                RewardTokens = 25, CompletedUtc = DateTime.UtcNow,
            });
            return await db.SaveChangesAsync();
        }));
        await Assert.ThrowsAsync<DbUpdateException>(() => InDatabaseAsync(isolated, async db =>
        {
            Rewards.AddTokens(db, festivalId, player.PlayerId, 25, claimId: null, DateTime.UtcNow, questId: started.Quest.Id);
            return await db.SaveChangesAsync();
        }));

        // And a quest cannot be stored with a reward over the budget.
        await Assert.ThrowsAnyAsync<Exception>(() => InDatabaseAsync(isolated, db => db.Quests
            .ExecuteUpdateAsync(update => update.SetProperty(quest => quest.RewardTokens, 1_000_000))));
        Assert.Equal(29, await WealthAsync(player));
    }

    [Fact]
    public async Task Approving_twice_publishes_once_and_a_new_quest_of_the_same_npc_closes_the_old_one()
    {
        using var isolated = new ServerFactory();
        var player = await JoinAsync(isolated);
        var admin = await AdminAsync(isolated);
        var npc = await PublishAsync(admin, "npc_dj", "discovery-stage");
        var draft = await ReadAsync<QuestDraftView>(await GenerateAsync(admin, "S1"));

        var approvals = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => ApproveAsync(admin, draft.Id)));
        Assert.All(approvals, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        var first = Assert.Single((await AdminQuestsAsync(admin)).Quests);
        var firstTargets = (await AdminWorldAsync(admin)).Spawns.Where(spawn => spawn.QuestId == first.Id).ToList();
        Assert.Equal(2, firstTargets.Count);

        // What the quest needs cannot be taken off the map by hand.
        foreach (var needed in new[] { firstTargets[0].Id, npc.Id })
        {
            var removal = await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(needed));
            Assert.Equal(HttpStatusCode.Conflict, removal.StatusCode);
            Assert.Equal(ApiErrorCode.SpawnInUse, (await ReadAsync<ApiError>(removal)).Code);
        }

        (await AcceptAsync(player, first.Id, npc.Position)).EnsureSuccessStatusCode();
        (await ClaimAsync(player, firstTargets[0])).EnsureSuccessStatusCode();

        // The same scenario approved again: the NPC's earlier quest ends and its objects leave the map.
        var next = await ReadAsync<QuestDraftView>(await GenerateAsync(admin, "S1"));
        (await ApproveAsync(admin, next.Id)).EnsureSuccessStatusCode();

        var quests = (await AdminQuestsAsync(admin)).Quests;
        Assert.Equal(2, quests.Count);
        Assert.Equal(QuestStatus.Ended, quests.Single(quest => quest.Id == first.Id).Status);
        var second = quests.Single(quest => quest.Id != first.Id);
        Assert.True(second.IsOpen);
        var world = await AdminWorldAsync(admin);
        Assert.All(world.Spawns.Where(spawn => spawn.QuestId == first.Id), spawn => Assert.Equal(SpawnStatus.Disabled, spawn.Status));
        Assert.Equal(2, world.Spawns.Count(spawn => spawn.QuestId == second.Id && spawn.Status == SpawnStatus.Published));

        // The unfinished old quest pays nothing any more; the player is offered the new one.
        Assert.Equal(HttpStatusCode.Conflict, (await ClaimAsync(player, firstTargets[1])).StatusCode);
        Assert.Equal(2, await WealthAsync(player));
        var offered = Assert.Single(await QuestsAsync(player));
        Assert.Equal(second.Id, offered.Id);
        Assert.Equal(QuestPlayerState.Offered, offered.State);
    }

    [Fact]
    public async Task A_quest_prize_comes_from_the_stock_once_and_stays_outside_wealth()
    {
        using var isolated = new ServerFactory();
        var player = await JoinAsync(isolated);
        var started = await StartAsync(isolated, "S3", "npc_barista", "sponsor-corner");
        var target = Assert.Single(started.Targets);
        (await AcceptAsync(player, started.Quest.Id, started.Npc.Position)).EnsureSuccessStatusCode();

        var done = await ReadAsync<ClaimResponse>(await ClaimAsync(player, target));

        Assert.Equal(QuestPlayerState.Completed, done.Quest!.State);
        Assert.True(done.Quest.RewardPrizeGranted);
        Assert.Equal("coffee_voucher", done.Quest.RewardPrize!.Key);
        Assert.True(done.Quest.RewardPrize.IsDemo);
        Assert.Equal(2 + 10, done.Wealth);
        Assert.Empty(done.Prizes);

        var inventory = (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;
        Assert.Equal("coffee_voucher", Assert.Single(inventory.Prizes).PrizeKey);
        Assert.Equal(12, inventory.Wealth);
        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.PrizeStocks
            .Where(stock => stock.PrizeKey == "coffee_voucher").Select(stock => stock.Granted).SingleAsync()));
    }

    [Fact]
    public async Task The_quest_routes_need_the_right_session()
    {
        var player = await JoinAsync(factory);
        var admin = await AdminAsync(factory);
        var anonymous = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/quests")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/admin/quests")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await player.Http.GetAsync("/api/admin/quests")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await GenerateAsync(player.Http, "S1")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await ApproveAsync(player.Http, Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/quests")).StatusCode);

        var unknown = await AcceptAsync(player, Guid.NewGuid(), new LatLng(44.4268, 26.1025));
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal(ApiErrorCode.QuestNotFound, (await ReadAsync<ApiError>(unknown)).Code);
        Assert.Equal(HttpStatusCode.NotFound, (await ApproveAsync(admin, Guid.NewGuid())).StatusCode);
    }
}
