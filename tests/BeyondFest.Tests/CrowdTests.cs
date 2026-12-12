using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Crowd;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// "Trimite publicul aici": the organizer sees how many participants with the app open are in each
/// zone (numbers only, from the zone of their last sample, forgotten after 90 s), puts a wave of chests
/// in a zone, and sees what happened after it. Every chest of a wave opens through the ordinary claim.
/// </summary>
public sealed class CrowdTests
{
    private sealed record Session(HttpClient Http, JoinResponse Join);

    /// <summary>The server's clock for one test: the real one, moved forward when the test says so.</summary>
    private sealed class MovableClock : TimeProvider
    {
        private long _aheadTicks;

        public void Advance(TimeSpan by) => Interlocked.Add(ref _aheadTicks, by.Ticks);

        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + TimeSpan.FromTicks(Interlocked.Read(ref _aheadTicks));
    }

    private sealed record Stage(ServerFactory Root, WebApplicationFactory<Program> Server, MovableClock Clock, HttpClient Admin, AdminWorldResponse World)
        : IDisposable
    {
        public ZoneView Zone(string key) => World.Zones.Single(zone => zone.Key == key);

        public LatLng MiddleOf(string key) => Middle(Zone(key).Polygon);

        public void Dispose()
        {
            Server.Dispose();
            Root.Dispose();
        }
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point, bool demo = false) => new(point.Lat, point.Lng, 8, demo);

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static HttpClient WithToken(WebApplicationFactory<Program> server, string token)
    {
        var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<Stage> StageAsync(int? threshold = null)
    {
        var root = new ServerFactory();
        if (threshold is { } value)
        {
            root.Settings["Game:CrowdAnonymityThreshold"] = value.ToString();
        }

        var clock = new MovableClock();
        var server = root.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        login.EnsureSuccessStatusCode();
        var admin = WithToken(server, (await ReadAsync<AdminLoginResponse>(login)).Token);
        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        return new Stage(root, server, clock, admin, world);
    }

    private static async Task<Session> JoinAsync(Stage stage)
    {
        var response = await stage.Server.CreateClient().PostAsJsonAsync(
            "/api/join", new JoinRequest(ServerFactory.EventCode, ServerFactory.NewNickname()));
        response.EnsureSuccessStatusCode();
        var join = await ReadAsync<JoinResponse>(response);
        return new Session(WithToken(stage.Server, join.Token), join);
    }

    private static async Task HereAsync(Session player, LatLng point, bool demo = false)
    {
        var response = await player.Http.PostAsJsonAsync("/api/crowd/here", new CrowdSampleRequest(At(point, demo)));
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static async Task<CrowdView> CrowdAsync(Stage stage) =>
        (await stage.Admin.GetFromJsonAsync<CrowdView>("/api/admin/crowd", ServerFactory.Json))!;

    private static int? ActiveIn(CrowdView crowd, ZoneView zone) => crowd.Zones.Single(z => z.ZoneId == zone.Id).Active;

    [Fact]
    public async Task Participants_are_counted_in_the_zone_of_their_last_sample_and_only_while_heard_from()
    {
        using var stage = await StageAsync();
        var first = await JoinAsync(stage);
        var second = await JoinAsync(stage);

        await HereAsync(first, stage.MiddleOf("chill-zone"));
        await HereAsync(first, stage.MiddleOf("main-stage"));
        await HereAsync(second, stage.MiddleOf("main-stage"), demo: true);
        var crowd = await CrowdAsync(stage);

        Assert.Equal(2, ActiveIn(crowd, stage.Zone("main-stage")));
        Assert.Equal(1, crowd.Zones.Single(z => z.ZoneId == stage.Zone("main-stage").Id).Demo);
        Assert.Equal(0, ActiveIn(crowd, stage.Zone("chill-zone")));
        Assert.Equal(2, crowd.Total);
        Assert.Equal(1, crowd.TotalDemo);

        // Who they are never reaches the organizer's view.
        var raw = await stage.Admin.GetStringAsync("/api/admin/crowd");
        Assert.DoesNotContain(first.Join.Player.Nickname, raw);
        Assert.DoesNotContain(first.Join.Player.Id.ToString(), raw);

        // A sample from outside the festival: that participant counts nowhere.
        var outside = new LatLng(stage.World.Festival.Center.Lat + 0.02, stage.World.Festival.Center.Lng);
        await HereAsync(second, outside);
        Assert.Equal(1, ActiveIn(await CrowdAsync(stage), stage.Zone("main-stage")));

        // 90 s without a sample: the phone is closed or gone.
        stage.Clock.Advance(CrowdTracker.Window + TimeSpan.FromSeconds(1));
        var later = await CrowdAsync(stage);
        Assert.Equal(0, ActiveIn(later, stage.Zone("main-stage")));
        Assert.Equal(0, later.Total);
    }

    [Fact]
    public async Task Counts_under_the_anonymity_threshold_are_hidden_and_the_total_does_not_give_them_away()
    {
        using var stage = await StageAsync(threshold: 3);
        foreach (var _ in Enumerable.Range(0, 2))
        {
            await HereAsync(await JoinAsync(stage), stage.MiddleOf("main-stage"));
        }

        foreach (var _ in Enumerable.Range(0, 3))
        {
            await HereAsync(await JoinAsync(stage), stage.MiddleOf("chill-zone"));
        }

        var crowd = await CrowdAsync(stage);

        Assert.Equal(3, crowd.AnonymityThreshold);
        Assert.Null(ActiveIn(crowd, stage.Zone("main-stage")));
        Assert.Equal(3, ActiveIn(crowd, stage.Zone("chill-zone")));
        Assert.Equal(3, crowd.Total);
        Assert.Equal(1, crowd.Hidden);
    }

    [Fact]
    public async Task A_wave_puts_its_chests_in_the_zone_live_and_each_chest_gives_once_per_participant()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage);
        var discovery = stage.Zone("discovery-stage");

        var started = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", new StartWaveRequest(discovery.Id, Chests: 3, Tokens: 7, ClaimsPerChest: 2));
        Assert.Equal(HttpStatusCode.OK, started.StatusCode);
        var wave = Assert.Single((await ReadAsync<CrowdView>(started)).Waves);
        Assert.Equal(3, wave.Chests);
        Assert.True(wave.Running);
        Assert.Equal(0, wave.Opened);

        // Published at once, inside the zone, with an announcement there; no prize, so no stock is touched.
        var world = (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;
        var chests = world.Spawns.Where(spawn => spawn.ZoneId == discovery.Id).ToList();
        Assert.Equal(3, chests.Count);
        Assert.All(chests, chest => Assert.True(Geo.IsInside(chest.Position, discovery.Polygon)));
        Assert.Contains(world.Announcements, announcement => announcement.ZoneId == discovery.Id);

        // The same chest, asked for twice at once and once more: one grant.
        var chest = chests[0];
        var request = new ClaimRequest(chest.Id, At(chest.Position));
        var answers = await Task.WhenAll(
            player.Http.PostAsJsonAsync("/api/claims", request),
            player.Http.PostAsJsonAsync("/api/claims", request));
        var again = await player.Http.PostAsJsonAsync("/api/claims", request);
        Assert.All(answers.Append(again), answer => Assert.Equal(HttpStatusCode.OK, answer.StatusCode));
        Assert.Equal(7, (await ReadAsync<ClaimResponse>(again)).Wealth);
        var card = Assert.Single((await CrowdAsync(stage)).Waves);
        Assert.Equal(1, card.Opened);
        Assert.Equal(1, card.Players);
        Assert.NotNull(card.FirstOpenSeconds);
        using var scope = stage.Server.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(1, db.Claims.Count(claim => claim.SpawnId == chest.Id));
        Assert.Equal(1, db.InventoryItems.Count(item => item.PlayerId == player.Join.Player.Id));
    }

    [Fact]
    public async Task A_wave_is_refused_in_a_forbidden_zone_and_stopping_one_takes_its_chests_off_the_map()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage);

        var forbidden = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", new StartWaveRequest(stage.Zone("backstage").Id));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, forbidden.StatusCode);
        var tooMany = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", new StartWaveRequest(stage.Zone("prize-point").Id, Chests: 50));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, tooMany.StatusCode);
        Assert.Empty((await CrowdAsync(stage)).Waves);

        var started = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", new StartWaveRequest(stage.Zone("prize-point").Id, Chests: 2));
        var wave = Assert.Single((await ReadAsync<CrowdView>(started)).Waves);
        var stop = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves/stop", new StopWaveRequest(wave.Id));
        var stoppedTwice = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves/stop", new StopWaveRequest(wave.Id));

        Assert.Equal(HttpStatusCode.OK, stop.StatusCode);
        Assert.Equal(HttpStatusCode.OK, stoppedTwice.StatusCode);
        var card = Assert.Single((await ReadAsync<CrowdView>(stoppedTwice)).Waves);
        Assert.False(card.Running);
        Assert.NotNull(card.StoppedUtc);
        var world = (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;
        Assert.DoesNotContain(world.Spawns, spawn => spawn.ZoneId == wave.ZoneId);
        Assert.DoesNotContain(world.Announcements, announcement => announcement.ZoneId == wave.ZoneId);
    }

    private static async Task<WaveView> StartAsync(Stage stage, string zoneKey, int chests = 2, int claimsPerChest = 3)
    {
        var response = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", new StartWaveRequest(stage.Zone(zoneKey).Id, chests, 10, claimsPerChest));
        response.EnsureSuccessStatusCode();
        return (await ReadAsync<CrowdView>(response)).Waves.First(wave => wave.ZoneId == stage.Zone(zoneKey).Id);
    }

    private static async Task<List<Guid>> PublishedChestsAsync(Stage stage, Guid zoneId)
    {
        using var scope = stage.Server.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Spawns.Where(spawn => spawn.ZoneId == zoneId && spawn.Status == SpawnStatus.Published).Select(spawn => spawn.Id).ToListAsync();
    }

    [Fact]
    public async Task A_stop_that_fails_in_the_database_leaves_the_wave_running_and_a_retry_takes_the_chests_off()
    {
        using var stage = await StageAsync();
        var wave = await StartAsync(stage, "prize-point");
        using (var scope = stage.Server.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlRawAsync(
                "CREATE TRIGGER block_spawn_update BEFORE UPDATE ON Spawns BEGIN SELECT RAISE(ABORT, 'blocked'); END;");
        }

        var failed = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves/stop", new StopWaveRequest(wave.Id));
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        Assert.True(Assert.Single((await CrowdAsync(stage)).Waves).Running);
        Assert.Equal(2, (await PublishedChestsAsync(stage, wave.ZoneId)).Count);

        using (var scope = stage.Server.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlRawAsync("DROP TRIGGER block_spawn_update;");
        }

        var retried = await stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves/stop", new StopWaveRequest(wave.Id));
        Assert.Equal(HttpStatusCode.OK, retried.StatusCode);
        Assert.False(Assert.Single((await ReadAsync<CrowdView>(retried)).Waves).Running);
        Assert.Empty(await PublishedChestsAsync(stage, wave.ZoneId));
    }

    [Fact]
    public async Task A_double_tap_starts_one_wave()
    {
        using var stage = await StageAsync();
        var zone = stage.Zone("chill-zone");
        var request = new StartWaveRequest(zone.Id, 3, 10, 3);

        var answers = await Task.WhenAll(
            stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", request),
            stage.Admin.PostAsJsonAsync("/api/admin/crowd/waves", request));

        Assert.All(answers, answer => Assert.Equal(HttpStatusCode.OK, answer.StatusCode));
        Assert.Single((await CrowdAsync(stage)).Waves);
        Assert.Equal(3, (await PublishedChestsAsync(stage, zone.Id)).Count);
    }

    [Fact]
    public async Task A_wave_chest_never_opens_for_more_participants_than_its_places()
    {
        using var stage = await StageAsync();
        await StartAsync(stage, "discovery-stage", chests: 1, claimsPerChest: 2);
        var players = new List<Session>();
        for (var i = 0; i < 6; i++) players.Add(await JoinAsync(stage));
        var chest = (await players[0].Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!.Spawns
            .Single(spawn => spawn.ZoneId == stage.Zone("discovery-stage").Id);

        var answers = await Task.WhenAll(players.Select(player => player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(chest.Id, At(chest.Position)))));

        Assert.Equal(2, answers.Count(answer => answer.StatusCode == HttpStatusCode.OK));
        using var scope = stage.Server.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(2, db.Claims.Count(claim => claim.SpawnId == chest.Id));
        Assert.Equal(2, db.InventoryItems.Count(item => item.ClaimId != null && db.Claims.Any(claim => claim.Id == item.ClaimId && claim.SpawnId == chest.Id)));
    }

    [Fact]
    public async Task Under_the_anonymity_threshold_a_wave_card_does_not_say_how_many_opened_or_when()
    {
        using var stage = await StageAsync(threshold: 3);
        var wave = await StartAsync(stage, "discovery-stage");
        var player = await JoinAsync(stage);
        var chest = (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!.Spawns.First(spawn => spawn.ZoneId == wave.ZoneId);
        (await player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(chest.Id, At(chest.Position)))).EnsureSuccessStatusCode();

        var card = Assert.Single((await CrowdAsync(stage)).Waves);

        Assert.Null(card.Opened);
        Assert.Null(card.Players);
        Assert.Null(card.FirstOpenSeconds);
        Assert.Null(card.OpenedViaDemo);
    }

    [Fact]
    public async Task Only_the_organizer_sees_the_crowd_or_starts_a_wave()
    {
        using var stage = await StageAsync();
        var player = await JoinAsync(stage);

        Assert.Equal(HttpStatusCode.Forbidden, (await player.Http.GetAsync("/api/admin/crowd")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await player.Http.PostAsJsonAsync("/api/admin/crowd/waves", new StartWaveRequest(stage.Zone("main-stage").Id))).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await player.Http.PostAsJsonAsync("/api/admin/crowd/waves/stop", new StopWaveRequest(Guid.NewGuid()))).StatusCode);
        Assert.NotEqual(
            HttpStatusCode.NoContent,
            (await stage.Admin.PostAsJsonAsync("/api/crowd/here", new CrowdSampleRequest(At(stage.MiddleOf("main-stage"))))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await stage.Server.CreateClient().PostAsJsonAsync(
            "/api/crowd/here", new CrowdSampleRequest(At(stage.MiddleOf("main-stage"))))).StatusCode);
    }
}
