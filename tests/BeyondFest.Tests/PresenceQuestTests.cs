using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// A presence quest: be in a zone, inside the quest's window, for a number of minutes. The server
/// decides from the positions the phone reports, on its own clock, and keeps no position.
/// </summary>
public sealed class PresenceQuestTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private sealed record Session(HttpClient Http, JoinResponse Join);

    /// <summary>The server's clock for one test: the real one, moved forward when the test says so.</summary>
    private sealed class MovableClock : TimeProvider
    {
        private long _aheadTicks;

        public void Advance(TimeSpan by) => Interlocked.Add(ref _aheadTicks, by.Ticks);

        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + TimeSpan.FromTicks(Interlocked.Read(ref _aheadTicks));
    }

    /// <summary>One isolated server with its own clock, a festival on right now and Mira in the Chill Zone.</summary>
    private sealed record Stage(
        ServerFactory Root, WebApplicationFactory<Program> Server, MovableClock Clock, HttpClient Admin, SpawnView Mira, AdminWorldResponse World)
        : IDisposable
    {
        public LatLng MiddleOf(string zoneKey) => Middle(World.Zones.Single(zone => zone.Key == zoneKey).Polygon);

        public void Dispose()
        {
            Server.Dispose();
            Root.Dispose();
        }
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point, double accuracy = 8) => new(point.Lat, point.Lng, accuracy, false);

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static HttpClient WithToken(WebApplicationFactory<Program> server, string token)
    {
        var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<Session> JoinAsync(WebApplicationFactory<Program> server)
    {
        var response = await server.CreateClient().PostAsJsonAsync(
            "/api/join", new JoinRequest(ServerFactory.EventCode, ServerFactory.NewNickname()));
        response.EnsureSuccessStatusCode();
        var join = await ReadAsync<JoinResponse>(response);
        return new Session(WithToken(server, join.Token), join);
    }

    private static async Task<T> InDatabaseAsync<T>(WebApplicationFactory<Program> server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static async Task<Stage> StageAsync()
    {
        var root = new ServerFactory();
        var clock = new MovableClock();
        var server = root.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));

        // The demo festival has fixed dates; for these tests it is on right now, whenever they run.
        var now = clock.GetUtcNow().UtcDateTime;
        await InDatabaseAsync(server, db => db.Festivals.ExecuteUpdateAsync(update => update
            .SetProperty(festival => festival.StartsUtc, now.AddHours(-2))
            .SetProperty(festival => festival.EndsUtc, now.AddHours(8))));
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        login.EnsureSuccessStatusCode();
        var admin = WithToken(server, (await ReadAsync<AdminLoginResponse>(login)).Token);

        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        var placed = await admin.PostAsJsonAsync(
            "/api/admin/spawns", new PlaceSpawnRequest("npc_explorer", Middle(world.Zones.Single(z => z.Key == "chill-zone").Polygon)));
        placed.EnsureSuccessStatusCode();
        var mira = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return new Stage(root, server, clock, admin, mira, world);
    }

    /// <summary>"Be at the Main Stage for <paramref name="minutes"/> minutes", written by the organizer, approved.</summary>
    private static async Task<QuestDraftView> PublishPresenceAsync(
        Stage stage, int minutes, int durationMinutes = 60, int reward = 15, int winners = DraftReward.DefaultWinners)
    {
        var written = await WriteAsync(stage.Admin, new WriteDraftRequest(
            "Fii la Main Stage", "npc_explorer", "Vino la Main Stage și stai puțin acolo.", null, minutes, "main-stage",
            0, durationMinutes, reward, Kind: ObjectiveKind.Attend, MaxWinners: winners));
        written.EnsureSuccessStatusCode();
        var draft = await ReadAsync<QuestDraftView>(written);
        Assert.Empty(draft.Problems);
        (await stage.Admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id))).EnsureSuccessStatusCode();
        return draft;
    }

    private static async Task<QuestView> AcceptAsync(Stage stage, Session player)
    {
        var offered = Assert.Single((await player.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests);
        var accepted = await player.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(offered.Id, At(stage.Mira.Position)));
        accepted.EnsureSuccessStatusCode();
        return await ReadAsync<QuestView>(accepted);
    }

    private static async Task<QuestView> ReportAsync(Session player, LatLng where, double accuracy = 8)
    {
        var reported = await player.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(where, accuracy)));
        Assert.Equal(HttpStatusCode.OK, reported.StatusCode);
        return Assert.Single((await ReadAsync<QuestsResponse>(reported)).Quests);
    }

    private static Task<HttpResponseMessage> WriteAsync(HttpClient admin, WriteDraftRequest request) =>
        admin.PostAsJsonAsync("/api/admin/quest-drafts/manual", request, ServerFactory.Json);

    private static async Task<int> WealthAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth;

    private static Task<int> CompletionsAsync(Stage stage, Session player) =>
        InDatabaseAsync(stage.Server, db => db.QuestCompletions.CountAsync(c => c.PlayerId == player.Join.Player.Id));

    [Fact]
    public async Task A_presence_quest_finishes_once_after_its_minutes_inside_the_zone_and_pays_once()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage.Server);
        var draft = await PublishPresenceAsync(stage, minutes: 2);

        // A presence quest places nothing on the map and has no collectible.
        Assert.Equal(ObjectiveKind.Attend, draft.Content.Objective.Kind);
        Assert.Empty(draft.Content.Objective.Positions);
        Assert.Equal(0, await InDatabaseAsync(stage.Server, db => db.Spawns.CountAsync(s => s.QuestId != null)));

        var quest = await AcceptAsync(stage, player);
        Assert.Equal(ObjectiveKind.Attend, quest.ObjectiveKind);
        Assert.Equal(2, quest.TargetCount);
        var stage1 = stage.MiddleOf("main-stage");

        Assert.Equal(0, (await ReportAsync(player, stage1)).Collected);
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        var halfway = await ReportAsync(player, stage1);
        Assert.Equal(QuestPlayerState.Accepted, halfway.State);
        Assert.Equal(1, halfway.Collected);
        Assert.Equal(0, await WealthAsync(player));

        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        var done = await ReportAsync(player, stage1);
        Assert.Equal(QuestPlayerState.Completed, done.State);
        Assert.Equal(2, done.Collected);
        Assert.Equal(15, await WealthAsync(player));

        // Staying longer gives nothing more.
        for (var more = 0; more < 3; more++)
        {
            stage.Clock.Advance(TimeSpan.FromSeconds(60));
            Assert.Equal(QuestPlayerState.Completed, (await ReportAsync(player, stage1)).State);
        }

        Assert.Equal(15, await WealthAsync(player));
        Assert.Equal(1, await CompletionsAsync(stage, player));
        var organizer = (await stage.Admin.GetFromJsonAsync<AdminQuestsResponse>("/api/admin/quests", ServerFactory.Json))!;
        var published = Assert.Single(organizer.Quests);
        Assert.Equal(ObjectiveKind.Attend, published.ObjectiveKind);
        Assert.Equal(1, published.Completed);
    }

    [Fact]
    public async Task Leaving_the_zone_or_going_silent_starts_the_stay_again_and_a_weak_signal_counts_for_nothing()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage.Server);
        await PublishPresenceAsync(stage, minutes: 2);
        await AcceptAsync(stage, player);
        var inside = stage.MiddleOf("main-stage");
        var outside = stage.MiddleOf("central-alley");

        await ReportAsync(player, inside);
        stage.Clock.Advance(TimeSpan.FromSeconds(70));
        Assert.Equal(1, (await ReportAsync(player, inside)).Collected);

        // A step outside the zone ends the stay.
        stage.Clock.Advance(TimeSpan.FromSeconds(20));
        Assert.Equal(0, (await ReportAsync(player, outside)).Collected);
        stage.Clock.Advance(TimeSpan.FromSeconds(20));
        Assert.Equal(0, (await ReportAsync(player, inside)).Collected);

        // A weak signal is refused and changes nothing, even from inside.
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        var weak = await player.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside, accuracy: 400)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, weak.StatusCode);
        Assert.Equal(ApiErrorCode.WeakSignal, (await ReadAsync<ApiError>(weak)).Code);

        // No good sample for longer than the phone's reporting allows: the stay starts again.
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        Assert.Equal(0, (await ReportAsync(player, inside)).Collected);
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        Assert.Equal(1, (await ReportAsync(player, inside)).Collected);
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        Assert.Equal(QuestPlayerState.Completed, (await ReportAsync(player, inside)).State);
        Assert.Equal(15, await WealthAsync(player));
    }

    [Fact]
    public async Task Minutes_after_the_window_closes_do_not_count()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage.Server);
        await PublishPresenceAsync(stage, minutes: 2, durationMinutes: 2);
        var quest = await AcceptAsync(stage, player);
        var inside = stage.MiddleOf("main-stage");

        stage.Clock.Advance(TimeSpan.FromSeconds(20));
        await ReportAsync(player, inside);
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        await ReportAsync(player, inside);

        // Two minutes inside, but the last one after the window closed: not finished, no reward.
        stage.Clock.Advance(TimeSpan.FromSeconds(60));
        var reported = await player.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)));
        Assert.Equal(HttpStatusCode.OK, reported.StatusCode);
        Assert.DoesNotContain((await ReadAsync<QuestsResponse>(reported)).Quests, view => view.Id == quest.Id && view.State == QuestPlayerState.Completed);
        Assert.Equal(0, await CompletionsAsync(stage, player));
        Assert.Equal(0, await WealthAsync(player));
    }

    [Fact]
    public async Task Simultaneous_samples_finish_the_quest_once_and_pay_once()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage.Server);
        await PublishPresenceAsync(stage, minutes: 1, reward: 20);
        await AcceptAsync(stage, player);
        var inside = stage.MiddleOf("main-stage");

        await ReportAsync(player, inside);
        stage.Clock.Advance(TimeSpan.FromSeconds(61));
        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ =>
            player.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)))));

        Assert.All(answers, answer => Assert.Equal(HttpStatusCode.OK, answer.StatusCode));
        Assert.Equal(1, await CompletionsAsync(stage, player));
        Assert.Equal(20, await WealthAsync(player));
        Assert.Equal(1, await InDatabaseAsync(stage.Server, db => db.InventoryItems.CountAsync(item =>
            item.PlayerId == player.Join.Player.Id && item.QuestId != null)));
    }

    [Fact]
    public async Task Of_five_participants_finishing_at_once_only_the_first_two_are_rewarded()
    {
        using var stage = await StageAsync();
        await PublishPresenceAsync(stage, minutes: 1, reward: 10, winners: 2);
        var players = new List<Session>();
        for (var index = 0; index < 5; index++)
        {
            var player = await JoinAsync(stage.Server);
            await AcceptAsync(stage, player);
            players.Add(player);
        }

        // Joins before the clock moves: a token is checked against the real clock.
        var newcomer = await JoinAsync(stage.Server);
        var inside = stage.MiddleOf("main-stage");
        foreach (var player in players)
        {
            Assert.Equal(2, (await ReportAsync(player, inside)).PlacesLeft);
        }

        stage.Clock.Advance(TimeSpan.FromSeconds(61));
        var answers = await Task.WhenAll(players.Select(player =>
            player.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)))));

        Assert.All(answers, answer => Assert.Equal(HttpStatusCode.OK, answer.StatusCode));
        Assert.Equal(2, await InDatabaseAsync(stage.Server, db => db.QuestCompletions.CountAsync()));
        var wealth = await Task.WhenAll(players.Select(WealthAsync));
        Assert.Equal(2, wealth.Count(value => value == 10));
        Assert.Equal(3, wealth.Count(value => value == 0));

        // The others see that the places are gone, and nobody can take the quest any more.
        var late = players.First(player => WealthAsync(player).Result == 0);
        var seen = await ReportAsync(late, inside);
        Assert.Equal(QuestPlayerState.Accepted, seen.State);
        Assert.Equal(0, seen.PlacesLeft);
        var offered = Assert.Single((await newcomer.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests);
        var refused = await newcomer.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(offered.Id, At(stage.Mira.Position)));
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("S-au dus toate locurile", (await ReadAsync<ApiError>(refused)).Message);
    }

    [Fact]
    public async Task A_participant_without_the_quest_reports_for_nothing_and_only_participants_report()
    {
        using var stage = await StageAsync();
        var bystander = await JoinAsync(stage.Server);
        await PublishPresenceAsync(stage, minutes: 1);
        var inside = stage.MiddleOf("main-stage");

        // Not accepted: the samples count for nothing.
        await bystander.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)));
        stage.Clock.Advance(TimeSpan.FromSeconds(90));
        var reported = await bystander.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)));
        Assert.Equal(HttpStatusCode.OK, reported.StatusCode);
        Assert.Equal(QuestPlayerState.Offered, Assert.Single((await ReadAsync<QuestsResponse>(reported)).Quests).State);
        Assert.Equal(0, await CompletionsAsync(stage, bystander));

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await stage.Server.CreateClient().PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await stage.Admin.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(At(inside)))).StatusCode);
    }

    [Fact]
    public async Task The_organizer_can_set_the_window_as_two_moments()
    {
        using var stage = await StageAsync();
        var starts = new DateTime(stage.Clock.GetUtcNow().UtcDateTime.AddHours(1).Ticks / TimeSpan.TicksPerMinute * TimeSpan.TicksPerMinute, DateTimeKind.Utc);
        var ends = starts.AddHours(2);

        var written = await WriteAsync(stage.Admin, new WriteDraftRequest(
            "Seara la Main Stage", "npc_explorer", "Fii la Main Stage între 22:00 și 00:00.", null, 30, "main-stage",
            0, 0, 15, Kind: ObjectiveKind.Attend, StartsUtc: starts, EndsUtc: ends));
        var draft = await ReadAsync<QuestDraftView>(written);

        Assert.Equal(HttpStatusCode.OK, written.StatusCode);
        Assert.Empty(draft.Problems);
        Assert.Equal(starts, draft.Content.Window.StartsUtc);
        Assert.Equal(ends, draft.Content.Window.EndsUtc);

        var halfWindow = await WriteAsync(stage.Admin, new WriteDraftRequest(
            "Seara la Main Stage", "npc_explorer", "Fii la Main Stage.", null, 30, "main-stage",
            0, 0, 15, Kind: ObjectiveKind.Attend, StartsUtc: starts));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, halfWindow.StatusCode);

        // Raw JSON, as a browser would send it: a moment without "Z" is refused, one with an offset is understood.
        static string Body(string starts, string ends) =>
            $$"""
            {"title":"Seara la Main Stage","npcKey":"npc_explorer","npcDialogue":"Fii la Main Stage.","resourceKey":null,"count":30,
             "zoneKey":"main-stage","startsInMinutes":0,"durationMinutes":0,"rewardTokens":15,"kind":"Attend",
             "startsUtc":"{{starts}}","endsUtc":"{{ends}}","maxWinners":5}
            """;
        Task<HttpResponseMessage> PostAsync(string json) =>
            stage.Admin.PostAsync("/api/admin/quest-drafts/manual", new StringContent(json, System.Text.Encoding.UTF8, "application/json"));

        var noZone = await PostAsync(Body(starts.ToString("yyyy-MM-ddTHH:mm:ss"), ends.ToString("yyyy-MM-ddTHH:mm:ss")));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, noZone.StatusCode);
        Assert.Contains("UTC, cu Z", (await ReadAsync<ApiError>(noZone)).Message);

        var offset = await PostAsync(Body(starts.AddHours(2).ToString("yyyy-MM-ddTHH:mm:ss") + "+02:00", ends.AddHours(2).ToString("yyyy-MM-ddTHH:mm:ss") + "+02:00"));
        Assert.Equal(HttpStatusCode.OK, offset.StatusCode);
        var fromOffset = await ReadAsync<QuestDraftView>(offset);
        Assert.Equal(starts, fromOffset.Content.Window.StartsUtc);
        Assert.Equal(ends, fromOffset.Content.Window.EndsUtc);
    }

    [Fact]
    public async Task The_validator_refuses_presence_quests_that_ask_too_little_too_much_or_place_objects()
    {
        var zones = await InDatabaseAsync(factory, async db =>
            (await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleAsync(f => f.EventCode == ServerFactory.EventCode)).Zones.ToList());
        var now = DateTime.UtcNow;
        var world = new DraftWorld(zones, new HashSet<string> { "npc_explorer" }, new Dictionary<string, int>(), now.AddHours(10), now);
        var valid = new QuestDraftContent(
            "Fii la Main Stage", "npc_explorer", "Stai la Main Stage.", "Scrisă de organizator.",
            new DraftObjective(ObjectiveKind.Attend, string.Empty, 30, "main-stage", []),
            new DraftWindow(now, now.AddHours(2)),
            new DraftReward(15));
        var somewhere = Middle(zones.Single(zone => zone.Key == "main-stage").Polygon);

        Assert.Empty(QuestDraftValidator.Validate(valid, world));
        (QuestDraftContent Draft, DraftProblemCode Expected)[] refused =
        [
            (valid with { Objective = valid.Objective with { Count = 0 } }, DraftProblemCode.DwellOutOfRange),
            (valid with { Objective = valid.Objective with { Count = QuestDraftValidator.MaxDwellMinutes + 1 } }, DraftProblemCode.DwellOutOfRange),
            (valid with { Objective = valid.Objective with { Count = 90 }, Window = new DraftWindow(now, now.AddHours(1)) }, DraftProblemCode.DwellOutOfRange),
            (valid with { Objective = valid.Objective with { ResourceKey = "coin_bundle" } }, DraftProblemCode.ObjectiveNotSupported),
            (valid with { Objective = valid.Objective with { Positions = [somewhere] } }, DraftProblemCode.ObjectiveNotSupported),
            (valid with { Objective = valid.Objective with { ZoneKey = "backstage" } }, DraftProblemCode.ZoneNotAuthorized),
            (valid with { Objective = valid.Objective with { ZoneKey = "the-moon" } }, DraftProblemCode.UnknownZone),
            (valid with { Window = new DraftWindow(now.AddHours(-3), now.AddHours(-1)) }, DraftProblemCode.WindowInvalid),
        ];
        foreach (var (draft, expected) in refused)
        {
            Assert.Equal(expected, Assert.Single(QuestDraftValidator.Validate(draft, world)).Code);
        }
    }
}
