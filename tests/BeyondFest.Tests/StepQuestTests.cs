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
/// The steps mission: steps are estimated on the server from the distance between trusted samples,
/// never from a number the phone sends, and GPS noise, jumps, gaps and the demo location never count.
/// </summary>
public sealed class StepQuestTests
{
    private static readonly DateTime T0 = new(2026, 12, 12, 20, 0, 0, DateTimeKind.Utc);

    private static readonly LatLng Here = new(44.4268, 26.1025);

    /// <summary>The point <paramref name="north"/> and <paramref name="east"/> metres from <paramref name="from"/>.</summary>
    private static LatLng Moved(LatLng from, double north, double east = 0) =>
        new(from.Lat + north / 111_320d, from.Lng + east / (111_320d * Math.Cos(from.Lat * Math.PI / 180)));

    private static double Feed(StepTracker tracker, Guid player, IEnumerable<(double Seconds, LatLng Point, double Accuracy)> samples) =>
        samples.Sum(sample => tracker.Walk(player, sample.Point, sample.Accuracy, T0.AddSeconds(sample.Seconds)).Meters);

    [Fact]
    public void A_400_metre_walk_is_about_533_steps()
    {
        // 1.33 m/s, a sample every 10 s, good GPS.
        var walked = Feed(new StepTracker(), Guid.NewGuid(),
            Enumerable.Range(0, 31).Select(i => (i * 10d, Moved(Here, i * 400d / 30), 5d)));

        Assert.InRange(walked, 395, 401);
        Assert.InRange(StepTracker.StepsFor(walked), 527, 534);
    }

    [Fact]
    public void Standing_still_while_the_fix_wobbles_is_no_step()
    {
        var tracker = new StepTracker();

        // Two points 6 m apart, every 3 s, at ±4 m: one spot seen twice, for a full minute.
        Assert.Equal(0, Feed(tracker, Guid.NewGuid(),
            Enumerable.Range(0, 21).Select(i => (i * 3d, Moved(Here, i % 2 == 0 ? 0 : 6), 4d))));

        // ±3 m around one spot, every 3 s, at ±4 m.
        var random = new Random(7);
        Assert.Equal(0, Feed(tracker, Guid.NewGuid(),
            Enumerable.Range(0, 21).Select(i => (i * 3d, Moved(Here, random.NextDouble() * 6 - 3, random.NextDouble() * 6 - 3), 4d))));
    }

    [Fact]
    public void A_jump_of_the_fix_is_no_step()
    {
        var tracker = new StepTracker();
        var player = Guid.NewGuid();

        // 29 s of wobble, then a 65 m multipath jump 2 s after the last sample.
        var wobble = Feed(tracker, player, Enumerable.Range(0, 10).Select(i => (i * 3d, Moved(Here, i % 2 == 0 ? -1.5 : 1.5), 4d)));
        var jump = tracker.Walk(player, Moved(Here, 65), 4, T0.AddSeconds(29)).Meters;
        Assert.Equal(0, wobble + jump);

        // 500 m in 10 s.
        var other = Guid.NewGuid();
        Assert.Equal(0, Feed(tracker, other, [(0, Here, 4), (10, Moved(Here, 500), 4)]));

        // Walking on from where the fix landed counts again, but the jump itself never does.
        Assert.InRange(tracker.Walk(other, Moved(Here, 512), 4, T0.AddSeconds(16)).Meters, 11.9, 12.1);
    }

    [Fact]
    public void Nothing_counts_across_a_gap_but_walking_on_does()
    {
        var tracker = new StepTracker();
        var player = Guid.NewGuid();
        Assert.Equal(0, tracker.Walk(player, Here, 3, T0).Meters);

        // 31 s without a sample: 40 m at walking speed, but nobody saw the way.
        Assert.Equal(0, tracker.Walk(player, Moved(Here, 40), 3, T0.AddSeconds(31)).Meters);

        // The next 7 m in 4 s counts.
        Assert.InRange(tracker.Walk(player, Moved(Here, 47), 3, T0.AddSeconds(35)).Meters, 6.9, 7.1);
    }

    [Fact]
    public void One_segment_counts_at_most_ten_seconds_of_walking()
    {
        var tracker = new StepTracker();
        var player = Guid.NewGuid();
        tracker.Walk(player, Here, 15, T0);

        // Slow, noisy fixes: 40 m from the counted point after 29 s, each sample at walking speed.
        var walked = Feed(tracker, player, Enumerable.Range(1, 9).Select(i => (i * 3.2, Moved(Here, i * 40d / 9), 15d)));

        Assert.InRange(walked, 0, StepTracker.MaxSpeedMetersPerSecond * StepTracker.MaxSegmentSeconds + 0.01);
    }

    // The whole route, with its server, its clock and the database.

    private sealed record Session(HttpClient Http, JoinResponse Join);

    private sealed class MovableClock : TimeProvider
    {
        private long _aheadTicks;

        public void Advance(TimeSpan by) => Interlocked.Add(ref _aheadTicks, by.Ticks);

        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + TimeSpan.FromTicks(Interlocked.Read(ref _aheadTicks));
    }

    private sealed record Stage(ServerFactory Root, WebApplicationFactory<Program> Server, MovableClock Clock, HttpClient Admin, LatLng Mira, LatLng Start)
        : IDisposable
    {
        public void Dispose()
        {
            Server.Dispose();
            Root.Dispose();
        }
    }

    private static HttpClient WithToken(WebApplicationFactory<Program> server, string token)
    {
        var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;
    }

    private static async Task<T> InDatabaseAsync<T>(WebApplicationFactory<Program> server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>A festival on right now, Mira in the Chill Zone and a published "50 steps" mission from her. Walks go south from the Main Stage, which is about 33 m from the north edge.</summary>
    private static async Task<Stage> StageAsync(int winners = 10)
    {
        var root = new ServerFactory();
        var clock = new MovableClock();
        var server = root.WithWebHostBuilder(builder => builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));
        var now = clock.GetUtcNow().UtcDateTime;
        await InDatabaseAsync(server, db => db.Festivals.ExecuteUpdateAsync(update => update
            .SetProperty(festival => festival.StartsUtc, now.AddHours(-2))
            .SetProperty(festival => festival.EndsUtc, now.AddHours(8))));
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        var admin = WithToken(server, (await ReadAsync<AdminLoginResponse>(login)).Token);

        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        LatLng Middle(string key) => world.Zones.Single(z => z.Key == key).Polygon is var polygon
            ? new LatLng(polygon.Average(p => p.Lat), polygon.Average(p => p.Lng))
            : throw new InvalidOperationException();
        var mira = await ReadAsync<SpawnView>(await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest("npc_explorer", Middle("chill-zone"))));
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();

        var draft = await ReadAsync<QuestDraftView>(await admin.PostAsJsonAsync("/api/admin/quest-drafts/manual", new WriteDraftRequest(
            "Plimbarea festivalului", "npc_explorer", "Fă câțiva pași prin festival.", null, 50, null, 0, 60, 15,
            Kind: ObjectiveKind.Steps, MaxWinners: winners), ServerFactory.Json));
        Assert.Empty(draft.Problems);
        (await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id))).EnsureSuccessStatusCode();
        return new Stage(root, server, clock, admin, mira.Position, Middle("main-stage"));
    }

    private static async Task<Session> JoinAndAcceptAsync(Stage stage)
    {
        var joined = await stage.Server.CreateClient().PostAsJsonAsync("/api/join", new JoinRequest(ServerFactory.EventCode, ServerFactory.NewNickname()));
        var join = await ReadAsync<JoinResponse>(joined);
        var player = new Session(WithToken(stage.Server, join.Token), join);
        var offered = Assert.Single((await player.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests);
        await ReadAsync<QuestView>(await player.Http.PostAsJsonAsync(
            "/api/quests/accept", new AcceptQuestRequest(offered.Id, new PositionSample(stage.Mira.Lat, stage.Mira.Lng, 8, false))));
        return player;
    }

    private static async Task<QuestView> ReportAsync(Session player, LatLng where, bool demo = false)
    {
        var reported = await player.Http.PostAsJsonAsync("/api/quests/position", new QuestPositionRequest(new PositionSample(where.Lat, where.Lng, 4, demo)));
        Assert.Equal(HttpStatusCode.OK, reported.StatusCode);
        return Assert.Single((await ReadAsync<QuestsResponse>(reported)).Quests);
    }

    private static async Task<int> WealthAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth;

    [Fact]
    public async Task The_demo_location_never_counts_as_a_walk()
    {
        using var stage = await StageAsync();
        var player = await JoinAndAcceptAsync(stage);

        // 50 m "walked" with the demo location, 10 m every 5 s.
        for (var i = 0; i <= 5; i++)
        {
            Assert.Equal(0, (await ReportAsync(player, Moved(stage.Start, -i * 10), demo: true)).Collected);
            stage.Clock.Advance(TimeSpan.FromSeconds(5));
        }

        Assert.Equal(0, await InDatabaseAsync(stage.Server, db => db.QuestStepCounts.CountAsync()));

        // Back on GPS: the hop from the demo point is not a walk; the 10 m after it are.
        Assert.Equal(0, (await ReportAsync(player, Moved(stage.Start, -60))).Collected);
        stage.Clock.Advance(TimeSpan.FromSeconds(5));
        Assert.Equal(StepTracker.StepsFor(10), (await ReportAsync(player, Moved(stage.Start, -70))).Collected);
    }

    [Fact]
    public async Task Of_four_who_walk_together_only_the_first_two_are_rewarded_once_each()
    {
        using var stage = await StageAsync(winners: 2);
        var players = new List<Session>();
        for (var i = 0; i < 4; i++)
        {
            players.Add(await JoinAndAcceptAsync(stage));
        }

        // Everybody walks 10 m every 5 s, each sample posted twice at once: 40 m make 53 steps of 50.
        for (var round = 0; round <= 5; round++)
        {
            var point = Moved(stage.Start, -round * 10);
            await Task.WhenAll(players.SelectMany(player => new[] { ReportAsync(player, point), ReportAsync(player, point) }));
            stage.Clock.Advance(TimeSpan.FromSeconds(5));
        }

        var completions = await InDatabaseAsync(stage.Server, db => db.QuestCompletions.Select(c => c.PlayerId).ToListAsync());
        Assert.Equal(2, completions.Count);
        Assert.Equal(2, completions.Distinct().Count());
        var wealth = await Task.WhenAll(players.Select(WealthAsync));
        Assert.Equal(2, wealth.Count(value => value == 15));
        Assert.Equal(2, wealth.Count(value => value == 0));

        // With the places gone, nobody's steps are written any more.
        var counts = await InDatabaseAsync(stage.Server, db => db.QuestStepCounts.SumAsync(c => c.Meters));
        await Task.WhenAll(players.Select(player => ReportAsync(player, Moved(stage.Start, -60))));
        Assert.Equal(counts, await InDatabaseAsync(stage.Server, db => db.QuestStepCounts.SumAsync(c => c.Meters)));
        Assert.Equal(2, await InDatabaseAsync(stage.Server, db => db.QuestCompletions.CountAsync()));
    }
}
