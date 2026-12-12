using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The organizer's two rules on a chest: the hour it appears at and how many participants may open
/// it. Both are decided by the server: its clock for the hour, a count inside the claim's
/// transaction for the limit.
/// </summary>
public sealed class ChestRulesTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private sealed record Session(HttpClient Http, JoinResponse Join)
    {
        public Guid PlayerId => Join.Player.Id;
    }

    /// <summary>The server's clock for one test: the real one, moved forward when the test says so.</summary>
    private sealed class MovableClock : TimeProvider
    {
        private long _aheadTicks;

        public void Advance(TimeSpan by) => Interlocked.Add(ref _aheadTicks, by.Ticks);

        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + TimeSpan.FromTicks(Interlocked.Read(ref _aheadTicks));
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point) => new(point.Lat, point.Lng, 8, false);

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

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<WorldResponse> WorldAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;

    private static async Task<SpawnMarker> MarkerAsync(Session player, SpawnView spawn) =>
        (await WorldAsync(player)).Spawns.Single(marker => marker.Id == spawn.Id);

    private static async Task<HttpResponseMessage> PlaceAsync(HttpClient admin, string resourceKey, string zoneKey, SpawnContent? content)
    {
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == zoneKey);
        return await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon), content));
    }

    /// <summary>Places a chest with the given rules in the middle of a zone and publishes it.</summary>
    private static async Task<SpawnView> PublishAsync(HttpClient admin, string zoneKey, SpawnContent content)
    {
        var placed = await PlaceAsync(admin, "chest_starter", zoneKey, content);
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    private static Task<HttpResponseMessage> ClaimAsync(Session player, SpawnView spawn) =>
        player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(spawn.Id, At(spawn.Position)));

    private static async Task<int> WealthAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth;

    private static async Task<T> InDatabaseAsync<T>(WebApplicationFactory<Program> server, Func<AppDbContext, Task<T>> work)
    {
        using var scope = server.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task<HttpClient> AdminAsync() => factory.CreateClientWithToken(await factory.AdminTokenAsync());

    [Fact]
    public async Task Ten_participants_at_once_on_a_chest_for_three_let_exactly_three_in()
    {
        var admin = await AdminAsync();
        var players = new List<Session>();
        for (var index = 0; index < 10; index++)
        {
            players.Add(await JoinAsync(factory));
        }

        var chest = await PublishAsync(admin, "chill-zone", new SpawnContent(5, MaxClaims: 3));
        Assert.Equal(3, chest.MaxClaims);

        var responses = await Task.WhenAll(players.Select(player => ClaimAsync(player, chest)));

        var winners = new List<(Session Player, ClaimResponse Claim)>();
        var losers = new List<Session>();
        foreach (var (player, response) in players.Zip(responses))
        {
            if (response.StatusCode == HttpStatusCode.OK)
            {
                winners.Add((player, await ReadAsync<ClaimResponse>(response)));
                continue;
            }

            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal(ApiErrorCode.SpawnExhausted, (await ReadAsync<ApiError>(response)).Code);
            losers.Add(player);
        }

        Assert.Equal(3, winners.Count);
        Assert.Equal(7, losers.Count);
        Assert.All(winners, winner => Assert.False(winner.Claim.AlreadyClaimed));
        Assert.Equal(3, await InDatabaseAsync(factory, db => db.Claims.CountAsync(claim => claim.SpawnId == chest.Id)));
        foreach (var (player, _) in winners)
        {
            Assert.Equal(5, await WealthAsync(player));
        }

        foreach (var player in losers)
        {
            Assert.Equal(0, await WealthAsync(player));
            Assert.Equal(0, await InDatabaseAsync(factory, db => db.InventoryItems.CountAsync(item => item.PlayerId == player.PlayerId)));
        }

        // Who got in keeps their first answer; who did not, and who comes later, stays out.
        var (lucky, first) = winners[0];
        var again = await ReadAsync<ClaimResponse>(await ClaimAsync(lucky, chest));
        Assert.True(again.AlreadyClaimed);
        Assert.Equal(first.ClaimId, again.ClaimId);
        Assert.Equal(5, again.Wealth);
        var late = await JoinAsync(factory);
        foreach (var player in new[] { losers[0], late })
        {
            var refused = await ClaimAsync(player, chest);
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal(ApiErrorCode.SpawnExhausted, (await ReadAsync<ApiError>(refused)).Code);
        }

        Assert.Equal(3, await InDatabaseAsync(factory, db => db.Claims.CountAsync(claim => claim.SpawnId == chest.Id)));

        // On the map: "used up" for those left out, "taken" for those who got in. The organizer sees the count.
        var mine = await MarkerAsync(lucky, chest);
        Assert.True(mine.ClaimedByMe);
        Assert.False(mine.Exhausted);
        var theirs = await MarkerAsync(late, chest);
        Assert.False(theirs.ClaimedByMe);
        Assert.True(theirs.Exhausted);
        var seenByOrganizer = (await AdminWorldAsync(admin)).Spawns.Single(spawn => spawn.Id == chest.Id);
        Assert.Equal(3, seenByOrganizer.ClaimCount);
        Assert.Equal(3, seenByOrganizer.MaxClaims);
    }

    [Fact]
    public async Task A_participant_is_told_whether_a_chest_is_used_up_but_never_how_many_opened_it()
    {
        var admin = await AdminAsync();
        var player = await JoinAsync(factory);
        var other = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "sponsor-corner", new SpawnContent(5, MaxClaims: 2));

        Assert.False((await MarkerAsync(other, chest)).Exhausted);
        (await ClaimAsync(player, chest)).EnsureSuccessStatusCode();
        // One opening is left: nothing about the first one shows for anybody else.
        Assert.False((await MarkerAsync(other, chest)).Exhausted);

        var json = await other.Http.GetStringAsync("/api/world");
        Assert.Contains("\"exhausted\":false", json);
        Assert.Contains("\"availableFromUtc\":null", json);
        Assert.DoesNotContain("maxClaims", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("claimCount", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task The_last_opening_is_announced_so_every_map_shows_the_chest_as_used_up()
    {
        var admin = await AdminAsync();
        var player = await JoinAsync(factory);
        var watcher = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "prize-point", new SpawnContent(5, MaxClaims: 1));
        var noticed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(watcher.Join.Token);
            })
            .Build();
        connection.On("WorldChanged", () => noticed.TrySetResult());
        await connection.StartAsync();

        (await ClaimAsync(player, chest)).EnsureSuccessStatusCode();

        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.True((await MarkerAsync(watcher, chest)).Exhausted);
    }

    [Fact]
    public async Task A_chest_with_an_hour_gives_nothing_before_it_and_opens_once_the_server_clock_passes_it()
    {
        using var root = new ServerFactory();
        var clock = new MovableClock();
        var server = root.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));

        // The demo festival has fixed dates; for this test it is on right now, whenever the test runs.
        var now = clock.GetUtcNow().UtcDateTime;
        await InDatabaseAsync(server, db => db.Festivals.ExecuteUpdateAsync(update => update
            .SetProperty(festival => festival.StartsUtc, now.AddHours(-2))
            .SetProperty(festival => festival.EndsUtc, now.AddHours(8))));
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        login.EnsureSuccessStatusCode();
        var admin = WithToken(server, (await ReadAsync<AdminLoginResponse>(login)).Token);
        var player = await JoinAsync(server);
        Task<(int Claims, int Items)> RowsAsync() => InDatabaseAsync(server, async db => (
            await db.Claims.CountAsync(), await db.InventoryItems.CountAsync()));

        var hour = now.AddHours(1);
        var chest = await PublishAsync(admin, "chill-zone", new SpawnContent(5, AvailableFromUtc: hour));
        Assert.Equal(hour, chest.AvailableFromUtc);

        // Before the hour: on the map with its hour, and closed even for someone standing on it.
        var teaser = await MarkerAsync(player, chest);
        Assert.Equal(hour, teaser.AvailableFromUtc);
        Assert.False(teaser.ClaimedByMe);
        Assert.Matches("\"availableFromUtc\":\"[^\"]+Z\"", await player.Http.GetStringAsync("/api/world"));
        var early = await ClaimAsync(player, chest);
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        Assert.Equal(ApiErrorCode.SpawnNotYetAvailable, (await ReadAsync<ApiError>(early)).Code);
        Assert.Equal((0, 0), await RowsAsync());
        Assert.Equal(0, await WealthAsync(player));

        clock.Advance(TimeSpan.FromHours(2));

        // After it: an ordinary chest, with nothing left of the hour on the map.
        Assert.Null((await MarkerAsync(player, chest)).AvailableFromUtc);
        var opened = await ClaimAsync(player, chest);
        Assert.Equal(HttpStatusCode.OK, opened.StatusCode);
        Assert.False((await ReadAsync<ClaimResponse>(opened)).AlreadyClaimed);
        Assert.Equal((1, 1), await RowsAsync());
        Assert.Equal(5, await WealthAsync(player));
    }

    [Fact]
    public async Task The_organizer_cannot_set_an_hour_outside_the_festival_or_a_limit_outside_the_range()
    {
        var admin = await AdminAsync();
        var world = await AdminWorldAsync(admin);
        var (starts, ends) = (world.Festival.StartsUtc, world.Festival.EndsUtc);
        Assert.Equal(new ClaimLimitRules(Catalog.MinChestClaims, Catalog.MaxChestClaims), world.ClaimLimits);
        Task<int> StoredAsync() => InDatabaseAsync(factory, db => db.Spawns.CountAsync());
        var before = await StoredAsync();

        SpawnContent[] refused =
        [
            new(5, MaxClaims: 0),
            new(5, MaxClaims: -4),
            new(5, MaxClaims: Catalog.MaxChestClaims + 1),
            new(5, AvailableFromUtc: starts.AddMinutes(-1)),
            new(5, AvailableFromUtc: ends.AddMinutes(1)),
        ];
        foreach (var content in refused)
        {
            var response = await PlaceAsync(admin, "chest_starter", "main-stage", content);
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Equal(ApiErrorCode.ContentNotAllowed, (await ReadAsync<ApiError>(response)).Code);
        }

        // An hour without a time zone could mean two different moments: refused, not guessed.
        var position = Middle(world.Zones.Single(zone => zone.Key == "main-stage").Polygon);
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        var body =
            "{\"resourceKey\":\"chest_starter\",\"position\":{\"lat\":" + position.Lat.ToString("R", invariant) +
            ",\"lng\":" + position.Lng.ToString("R", invariant) + "}," +
            "\"content\":{\"tokens\":5,\"availableFromUtc\":\"" + starts.AddHours(1).ToString("yyyy-MM-ddTHH:mm:ss", invariant) + "\"}}";
        var ambiguous = await admin.PostAsync("/api/admin/spawns", new StringContent(body, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, ambiguous.StatusCode);
        Assert.Equal(ApiErrorCode.ContentNotAllowed, (await ReadAsync<ApiError>(ambiguous)).Code);
        Assert.Equal(before, await StoredAsync());

        // The ends of both ranges are allowed, and what was set is what the organizer reads back.
        foreach (var content in new SpawnContent[]
        {
            new(5, MaxClaims: Catalog.MinChestClaims),
            new(5, MaxClaims: Catalog.MaxChestClaims),
            new(5, AvailableFromUtc: starts),
            new(5, AvailableFromUtc: ends, MaxClaims: 10),
        })
        {
            var response = await PlaceAsync(admin, "chest_starter", "main-stage", content);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var spawn = await ReadAsync<SpawnView>(response);
            Assert.Equal(content.MaxClaims, spawn.MaxClaims);
            Assert.Equal(content.AvailableFromUtc, spawn.AvailableFromUtc);
            Assert.Equal(0, spawn.ClaimCount);
        }

        var json = await admin.GetStringAsync("/api/admin/world");
        Assert.Matches("\"availableFromUtc\":\"[^\"]+Z\"", json);
        Assert.Contains("\"maxClaims\":10}", json);

        // Left out: no hour and no limit. Tokens on the ground and characters never get either.
        var plain = await ReadAsync<SpawnView>(await PlaceAsync(admin, "chest_starter", "main-stage", null));
        Assert.Null(plain.AvailableFromUtc);
        Assert.Null(plain.MaxClaims);
        foreach (var key in new[] { "coin_bundle", "npc_dj" })
        {
            var other = await ReadAsync<SpawnView>(
                await PlaceAsync(admin, key, "main-stage", new SpawnContent(5, AvailableFromUtc: starts.AddHours(1), MaxClaims: 2)));
            Assert.Null(other.AvailableFromUtc);
            Assert.Null(other.MaxClaims);
        }
    }

    [Fact]
    public async Task The_database_refuses_a_limit_of_openings_outside_the_range()
    {
        var admin = await AdminAsync();
        var chest = await PublishAsync(admin, "discovery-stage", new SpawnContent(5, MaxClaims: 5));
        Task<int> SetAsync(int? limit) => InDatabaseAsync(factory, db => db.Spawns
            .Where(spawn => spawn.Id == chest.Id)
            .ExecuteUpdateAsync(update => update.SetProperty(spawn => spawn.MaxClaims, limit)));

        foreach (var limit in new[] { 0, -1, Catalog.MaxChestClaims + 1, int.MaxValue })
        {
            await Assert.ThrowsAsync<SqliteException>(() => SetAsync(limit));
        }

        Assert.Equal(1, await SetAsync(null));
        Assert.Equal(1, await SetAsync(Catalog.MaxChestClaims));
    }
}
