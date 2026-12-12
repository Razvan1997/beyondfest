using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The invariants of collecting: once per player whatever the client does, wealth derived from the
/// inventory, the position checked on the server, prizes within stock and outside wealth.
/// </summary>
public sealed class ChestClaimTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private sealed record Session(HttpClient Http, JoinResponse Join)
    {
        public Guid PlayerId => Join.Player.Id;
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point, double accuracyMeters = 8, bool isDemo = false) =>
        new(point.Lat, point.Lng, accuracyMeters, isDemo);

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

    /// <summary>Places a resource in the middle of a zone and publishes it.</summary>
    private static async Task<SpawnView> PublishAsync(HttpClient admin, string resourceKey, string zoneKey)
    {
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == zoneKey);
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon)));
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    private static Task<HttpResponseMessage> ClaimAsync(Session player, SpawnView spawn, PositionSample? position = null) =>
        player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(spawn.Id, position ?? At(spawn.Position)));

    private static async Task<InventoryResponse> InventoryAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;

    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    [Fact]
    public async Task A_chest_gives_its_item_once_and_wealth_is_the_sum_of_the_inventory()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var other = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");

        var first = await ClaimAsync(player, chest);
        var granted = await ReadAsync<ClaimResponse>(first);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.False(granted.AlreadyClaimed);
        var item = Assert.Single(granted.Items);
        Assert.Equal(Catalog.TokenKey, item.ItemKey);
        Assert.Equal(5, item.Value);
        Assert.Empty(granted.Prizes);
        Assert.Equal(5, granted.Wealth);

        // The same request again: the same answer, nothing new.
        var again = await ReadAsync<ClaimResponse>(await ClaimAsync(player, chest));
        Assert.True(again.AlreadyClaimed);
        Assert.Equal(granted.ClaimId, again.ClaimId);
        Assert.Equal(item.Id, Assert.Single(again.Items).Id);
        Assert.Equal(5, again.Wealth);

        var inventory = await InventoryAsync(player);
        Assert.Single(inventory.Items);
        Assert.Equal(inventory.Items.Sum(owned => owned.Value), inventory.Wealth);
        Assert.Equal(0, (await InventoryAsync(other)).Wealth);

        // The opened chest stays on the map, marked for the one who opened it only.
        var mine = (await player.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;
        var theirs = (await other.Http.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;
        Assert.True(mine.Spawns.Single(spawn => spawn.Id == chest.Id).ClaimedByMe);
        Assert.False(theirs.Spawns.Single(spawn => spawn.Id == chest.Id).ClaimedByMe);
    }

    [Fact]
    public async Task Twenty_simultaneous_claims_by_one_player_grant_exactly_once()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "chest_rare", "sponsor-corner");

        var responses = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => ClaimAsync(player, chest)));
        var results = new List<ClaimResponse>();
        foreach (var response in responses)
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            results.Add(await ReadAsync<ClaimResponse>(response));
        }

        Assert.Single(results.Select(result => result.ClaimId).Distinct());
        Assert.Single(results, result => !result.AlreadyClaimed);
        Assert.All(results, result => Assert.Equal(20, result.Wealth));
        Assert.Equal(1, await InDatabaseAsync(factory, db =>
            db.Claims.CountAsync(claim => claim.SpawnId == chest.Id && claim.PlayerId == player.PlayerId)));
        Assert.Equal(1, await InDatabaseAsync(factory, db =>
            db.InventoryItems.CountAsync(owned => owned.PlayerId == player.PlayerId)));
        Assert.Equal(20, (await InventoryAsync(player)).Wealth);
    }

    [Fact]
    public async Task Many_players_claiming_at_once_each_get_the_chest_once()
    {
        var admin = await AdminAsync(factory);
        var players = new List<Session>();
        for (var index = 0; index < 6; index++)
        {
            players.Add(await JoinAsync(factory));
        }

        var chest = await PublishAsync(admin, "chest_starter", "prize-point");

        // Every player sends the request twice, all at the same moment.
        var responses = await Task.WhenAll(players.Concat(players).Select(player => ClaimAsync(player, chest)));

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(players.Count, await InDatabaseAsync(factory, db => db.Claims.CountAsync(claim => claim.SpawnId == chest.Id)));
        foreach (var player in players)
        {
            Assert.Equal(5, (await InventoryAsync(player)).Wealth);
        }
    }

    [Fact]
    public async Task The_database_itself_refuses_a_second_claim_row()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");
        (await ClaimAsync(player, chest)).EnsureSuccessStatusCode();

        var failure = await Assert.ThrowsAsync<DbUpdateException>(() => InDatabaseAsync(factory, async db =>
        {
            db.Claims.Add(new SpawnClaim
            {
                Id = Guid.NewGuid(),
                FestivalId = FestivalSeed.FestivalId,
                SpawnId = chest.Id,
                PlayerId = player.PlayerId,
                ClaimedUtc = DateTime.UtcNow,
            });
            return await db.SaveChangesAsync();
        }));

        Assert.True(failure.IsUniqueViolation());
    }

    [Theory]
    [InlineData(60, 8, ApiErrorCode.TooFar)]
    [InlineData(0, 80, ApiErrorCode.WeakSignal)]
    [InlineData(0, -1, ApiErrorCode.WeakSignal)]
    [InlineData(500, 8, ApiErrorCode.OutsidePerimeter)]
    public async Task A_position_that_does_not_unlock_the_chest_grants_nothing(
        double metresEast, double accuracyMeters, ApiErrorCode expected)
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");

        var response = await ClaimAsync(player, chest, At(Geo.Offset(chest.Position, metresEast, 0), accuracyMeters));

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal(expected, (await ReadAsync<ApiError>(response)).Code);
        var inventory = await InventoryAsync(player);
        Assert.Empty(inventory.Items);
        Assert.Equal(0, inventory.Wealth);
        Assert.Equal(0, await InDatabaseAsync(factory, db => db.Claims.CountAsync(claim => claim.PlayerId == player.PlayerId)));
    }

    [Fact]
    public async Task A_claim_without_a_position_is_refused()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");

        var response = await player.Http.PostAsJsonAsync("/api/claims", new { spawnId = chest.Id });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty((await InventoryAsync(player)).Items);
    }

    [Fact]
    public async Task A_demo_location_is_refused_where_the_event_does_not_allow_it()
    {
        using var isolated = new ServerFactory { Settings = { ["Game:AllowDemoLocation"] = "false" } };
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");

        var demo = await ClaimAsync(player, chest, At(chest.Position, isDemo: true));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, demo.StatusCode);
        Assert.Equal(ApiErrorCode.DemoLocationOff, (await ReadAsync<ApiError>(demo)).Code);
        Assert.Empty((await InventoryAsync(player)).Items);

        var real = await ClaimAsync(player, chest, At(chest.Position));
        Assert.Equal(HttpStatusCode.OK, real.StatusCode);
    }

    [Fact]
    public async Task What_the_client_sends_besides_the_spawn_and_the_position_is_ignored()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var other = await JoinAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");

        var response = await player.Http.PostAsJsonAsync("/api/claims", new
        {
            spawnId = chest.Id,
            position = At(chest.Position),
            playerId = other.PlayerId,
            value = 999_999,
            wealth = 999_999,
            alreadyClaimed = false,
            items = new[] { new { itemKey = "crown", value = 5000 } },
            prizes = new[] { new { prizeKey = "coffee_voucher" } },
        });

        var granted = await ReadAsync<ClaimResponse>(response);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(5, Assert.Single(granted.Items).Value);
        Assert.Empty(granted.Prizes);
        Assert.Equal(5, granted.Wealth);
        Assert.Equal(5, (await InventoryAsync(player)).Wealth);
        Assert.Equal(0, (await InventoryAsync(other)).Wealth);
    }

    [Fact]
    public async Task Only_what_is_published_and_collectable_can_be_claimed()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var late = await JoinAsync(factory);

        // Unknown, and a draft: both answered the same way.
        var unknown = await player.Http.PostAsJsonAsync(
            "/api/claims", new ClaimRequest(Guid.NewGuid(), At(new LatLng(44.4268, 26.1025))));
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal(ApiErrorCode.SpawnNotFound, (await ReadAsync<ApiError>(unknown)).Code);

        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == "chill-zone");
        var draft = await ReadAsync<SpawnView>(await admin.PostAsJsonAsync(
            "/api/admin/spawns", new PlaceSpawnRequest("chest_starter", Middle(zone.Polygon))));
        var onDraft = await ClaimAsync(player, draft);
        Assert.Equal(HttpStatusCode.NotFound, onDraft.StatusCode);
        Assert.Equal(ApiErrorCode.SpawnNotFound, (await ReadAsync<ApiError>(onDraft)).Code);

        // A character is talked to, not taken.
        var npc = await PublishAsync(admin, "npc_dj", "discovery-stage");
        var onNpc = await ClaimAsync(player, npc);
        Assert.Equal(HttpStatusCode.BadRequest, onNpc.StatusCode);
        Assert.Equal(ApiErrorCode.NotClaimable, (await ReadAsync<ApiError>(onNpc)).Code);

        // Taken off the map: nobody new can claim it, but who already did keeps the same answer.
        (await ClaimAsync(player, draft)).EnsureSuccessStatusCode();
        (await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(draft.Id))).EnsureSuccessStatusCode();
        var afterRemoval = await ClaimAsync(late, draft);
        Assert.Equal(HttpStatusCode.Conflict, afterRemoval.StatusCode);
        Assert.Equal(ApiErrorCode.SpawnUnavailable, (await ReadAsync<ApiError>(afterRemoval)).Code);
        Assert.Empty((await InventoryAsync(late)).Items);
        var repeated = await ReadAsync<ClaimResponse>(await ClaimAsync(player, draft));
        Assert.True(repeated.AlreadyClaimed);
        Assert.Equal(5, (await InventoryAsync(player)).Wealth);
    }

    [Fact]
    public async Task Only_a_participant_can_claim()
    {
        var admin = await AdminAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");
        var request = new ClaimRequest(chest.Id, At(chest.Position));

        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().PostAsJsonAsync("/api/claims", request)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsJsonAsync("/api/claims", request)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync("/api/inventory")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/leaderboard")).StatusCode);
    }

    [Fact]
    public async Task The_sponsor_chest_also_gives_the_demo_prize_which_never_counts_as_wealth()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);
        var chest = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");

        var response = await ClaimAsync(player, chest);
        var body = await response.Content.ReadAsStringAsync();
        var granted = await ReadAsync<ClaimResponse>(await ClaimAsync(player, chest));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var prize = Assert.Single(granted.Prizes);
        Assert.Equal("coffee_voucher", prize.PrizeKey);
        Assert.True(prize.IsDemo);
        Assert.False(prize.PickedUp);
        Assert.Equal("Punct de premii", prize.PickupZoneName);
        Assert.Equal(10, Assert.Single(granted.Items).Value);
        Assert.Equal(10, granted.Wealth);

        var inventory = await InventoryAsync(player);
        Assert.Single(inventory.Prizes);
        Assert.Equal(10, inventory.Wealth);

        // The pick-up code exists on the server and is not sent to the client.
        Assert.DoesNotContain("pickupCode", body, StringComparison.OrdinalIgnoreCase);
        var code = await InDatabaseAsync(isolated, db => db.PrizeGrants.Select(grant => grant.PickupCode).SingleAsync());
        Assert.Equal(6, code.Length);
        Assert.DoesNotContain(code, body, StringComparison.Ordinal);

        // The wire format the client is generated from.
        Assert.Contains("\"alreadyClaimed\":false", body, StringComparison.Ordinal);
        Assert.Contains("\"itemKey\":\"token\"", body, StringComparison.Ordinal);
        Assert.Matches("\"acquiredUtc\":\"[^\"]+Z\"", body);
        Assert.Matches("\"claimedUtc\":\"[^\"]+Z\"", body);
        Assert.Matches("\"grantedUtc\":\"[^\"]+Z\"", body);

        var stock = (await AdminWorldAsync(admin)).Prizes.Single(p => p.Key == "coffee_voucher");
        Assert.Equal(1, stock.Granted);
        Assert.Equal(Catalog.FindPrize("coffee_voucher")!.Stock, stock.Stock);
    }

    [Fact]
    public async Task Prizes_are_never_given_beyond_the_stock_even_with_simultaneous_claims()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        await InDatabaseAsync(isolated, db => db.PrizeStocks
            .Where(stock => stock.PrizeKey == "coffee_voucher")
            .ExecuteUpdateAsync(update => update.SetProperty(stock => stock.Total, 3)));
        var players = new List<Session>();
        for (var index = 0; index < 8; index++)
        {
            players.Add(await JoinAsync(isolated));
        }

        var chest = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");

        var responses = await Task.WhenAll(players.Select(player => ClaimAsync(player, chest)));
        var results = new List<ClaimResponse>();
        foreach (var response in responses)
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            results.Add(await ReadAsync<ClaimResponse>(response));
        }

        // Everybody gets the game item; only three get the prize.
        Assert.All(results, result => Assert.Single(result.Items));
        Assert.Equal(3, results.Count(result => result.Prizes.Count == 1));
        Assert.Equal(3, await InDatabaseAsync(isolated, db => db.PrizeGrants.CountAsync()));
        Assert.Equal(3, await InDatabaseAsync(isolated, db => db.PrizeStocks
            .Where(stock => stock.PrizeKey == "coffee_voucher").Select(stock => stock.Granted).SingleAsync()));
        Assert.Equal(3, await InDatabaseAsync(isolated, db => db.PrizeGrants.Select(grant => grant.PickupCode).Distinct().CountAsync()));

        // The database refuses a stock counter above its total.
        await Assert.ThrowsAsync<SqliteException>(() => InDatabaseAsync(isolated, db => db.PrizeStocks
            .Where(stock => stock.PrizeKey == "coffee_voucher")
            .ExecuteUpdateAsync(update => update.SetProperty(stock => stock.Granted, 4))));
    }

    [Fact]
    public async Task Restarting_the_server_does_not_refill_the_prize_stock()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);
        var chest = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");
        (await ClaimAsync(player, chest)).EnsureSuccessStatusCode();

        // What every start runs.
        await InDatabaseAsync(isolated, db =>
        {
            FestivalSeed.Apply(db, new LatLng(44.4268, 26.1025));
            return Task.FromResult(0);
        });

        Assert.Equal(1, await InDatabaseAsync(isolated, db => db.PrizeStocks
            .Where(stock => stock.PrizeKey == "coffee_voucher").Select(stock => stock.Granted).SingleAsync()));
        Assert.Equal(Catalog.Prizes.Count, await InDatabaseAsync(isolated, db => db.PrizeStocks.CountAsync()));
    }

    [Fact]
    public async Task The_leaderboard_is_ordered_by_wealth_summed_from_the_inventory()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var rich = await JoinAsync(isolated);
        var modest = await JoinAsync(isolated);
        var newcomer = await JoinAsync(isolated);
        var starter = await PublishAsync(admin, "chest_starter", "chill-zone");
        var rare = await PublishAsync(admin, "chest_rare", "sponsor-corner");
        (await ClaimAsync(modest, starter)).EnsureSuccessStatusCode();
        (await ClaimAsync(rich, starter)).EnsureSuccessStatusCode();
        (await ClaimAsync(rich, rare, At(rare.Position, isDemo: true))).EnsureSuccessStatusCode();

        var board = (await newcomer.Http.GetFromJsonAsync<LeaderboardResponse>("/api/leaderboard", ServerFactory.Json))!;

        Assert.Equal(3, board.Players);
        Assert.Equal(
            [(1, rich.PlayerId, 25), (2, modest.PlayerId, 5), (3, newcomer.PlayerId, 0)],
            board.Top.Select(entry => (entry.Rank, entry.PlayerId, entry.Wealth)).ToArray());
        Assert.Equal(3, board.Me!.Rank);
        Assert.Equal(newcomer.Join.Player.Nickname, board.Me.Nickname);

        // The organizer's counters come from the same rows.
        var world = await AdminWorldAsync(admin);
        Assert.Equal(new WorldStats(Players: 3, Claims: 3, DemoLocationClaims: 1, PrizesGranted: 0), world.Stats);
        Assert.Equal(2, world.Spawns.Single(spawn => spawn.Id == starter.Id).ClaimCount);
        Assert.Equal(1, world.Spawns.Single(spawn => spawn.Id == rare.Id).ClaimCount);
    }

    [Fact]
    public async Task A_saved_claim_is_announced_and_a_refused_one_is_not()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var watcher = await factory.JoinAsync();
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");
        var noticed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(watcher.Token);
            })
            .Build();
        connection.On("LeaderboardChanged", () => noticed.TrySetResult());
        await connection.StartAsync();

        await ClaimAsync(player, chest, At(Geo.Offset(chest.Position, 60, 0)));
        await Task.Delay(300);
        Assert.False(noticed.Task.IsCompleted, "A refused claim changes nothing, so nothing should be announced.");

        (await ClaimAsync(player, chest)).EnsureSuccessStatusCode();

        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task The_organizer_chooses_what_a_chest_holds_and_the_server_keeps_it_within_limits()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == "sponsor-corner");
        var position = Middle(zone.Polygon);
        Task<HttpResponseMessage> Place(string key, SpawnContent? content) =>
            admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(key, position, content));

        var tooMany = await Place("chest_starter", new SpawnContent(Catalog.MaxChestTokens + 1, null));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, tooMany.StatusCode);
        Assert.Equal(ApiErrorCode.ContentNotAllowed, (await ReadAsync<ApiError>(tooMany)).Code);
        var none = await Place("chest_starter", new SpawnContent(0, null));
        Assert.Equal(ApiErrorCode.ContentNotAllowed, (await ReadAsync<ApiError>(none)).Code);
        var unknownPrize = await Place("chest_starter", new SpawnContent(5, "golden_ticket"));
        Assert.Equal(HttpStatusCode.BadRequest, unknownPrize.StatusCode);
        Assert.Equal(ApiErrorCode.UnknownPrize, (await ReadAsync<ApiError>(unknownPrize)).Code);

        // Left out: the catalog's proposal.
        Assert.Equal(5, (await ReadAsync<SpawnView>(await Place("chest_starter", null))).Tokens);
        var sponsor = await ReadAsync<SpawnView>(await Place("chest_sponsor", null));
        Assert.Equal(10, sponsor.Tokens);
        Assert.Equal("coffee_voucher", sponsor.PrizeKey);
        Assert.Null((await ReadAsync<SpawnView>(await Place("chest_sponsor", new SpawnContent(10, null)))).PrizeKey);

        // Tokens on the ground and characters keep the catalog's content whatever is sent.
        var onTheGround = await ReadAsync<SpawnView>(await Place("coin_bundle", new SpawnContent(99, "festival_tshirt")));
        Assert.Equal(2, onTheGround.Tokens);
        Assert.Null(onTheGround.PrizeKey);
        var npc = await ReadAsync<SpawnView>(await Place("npc_dj", new SpawnContent(50, "festival_tshirt")));
        Assert.Equal(0, npc.Tokens);
        Assert.Null(npc.PrizeKey);

        // What the organizer chose is exactly what the participant receives.
        var chosen = await ReadAsync<SpawnView>(await Place("chest_starter", new SpawnContent(15, "festival_tshirt")));
        Assert.Equal(15, chosen.Tokens);
        Assert.Equal("festival_tshirt", chosen.PrizeKey);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();

        var granted = await ReadAsync<ClaimResponse>(await ClaimAsync(player, chosen));
        Assert.Equal(15, Assert.Single(granted.Items).Value);
        Assert.Equal("festival_tshirt", Assert.Single(granted.Prizes).PrizeKey);
        Assert.Equal(15, granted.Wealth);
    }

    [Fact]
    public async Task A_failure_while_granting_leaves_no_claim_no_tokens_and_no_prize()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);
        var chest = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");
        Task<(int Claims, int Items, int Grants, int Taken)> RowsAsync() => InDatabaseAsync(isolated, async db => (
            await db.Claims.CountAsync(),
            await db.InventoryItems.CountAsync(),
            await db.PrizeGrants.CountAsync(),
            await db.PrizeStocks.SumAsync(stock => stock.Granted)));

        // The last table written by a claim refuses its row: everything saved before it must go too.
        await InDatabaseAsync(isolated, db => db.Database.ExecuteSqlRawAsync(
            """CREATE TRIGGER fail_prize BEFORE INSERT ON "PrizeGrants" BEGIN SELECT RAISE(ABORT, 'injected failure'); END;"""));

        var failed = await Record.ExceptionAsync(async () =>
        {
            var response = await ClaimAsync(player, chest);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        });
        Assert.True(failed is null or not Xunit.Sdk.XunitException, failed?.Message);
        Assert.Equal((0, 0, 0, 0), await RowsAsync());
        Assert.Equal(0, (await InventoryAsync(player)).Wealth);

        // Once the fault is gone the same request is a first claim, not a repeated one.
        await InDatabaseAsync(isolated, db => db.Database.ExecuteSqlRawAsync("DROP TRIGGER fail_prize;"));
        var granted = await ReadAsync<ClaimResponse>(await ClaimAsync(player, chest));
        Assert.False(granted.AlreadyClaimed);
        Assert.Equal(10, granted.Wealth);
        Assert.Single(granted.Prizes);
        Assert.Equal((1, 1, 1, 1), await RowsAsync());
    }

    [Fact]
    public async Task The_database_refuses_a_spawn_with_more_tokens_than_a_chest_may_hold()
    {
        var admin = await AdminAsync(factory);
        var chest = await PublishAsync(admin, "chest_starter", "main-stage");

        foreach (var tokens in new[] { Catalog.MaxChestTokens + 1, 1_000_000, -5 })
        {
            await Assert.ThrowsAsync<SqliteException>(() => InDatabaseAsync(factory, db => db.Spawns
                .Where(spawn => spawn.Id == chest.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(spawn => spawn.Tokens, tokens))));
        }
    }

    [Fact]
    public async Task Every_participant_can_look_at_another_ones_inventory_and_change_nothing()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var owner = await JoinAsync(isolated);
        var visitor = await JoinAsync(isolated);
        var chest = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");
        (await ClaimAsync(owner, chest)).EnsureSuccessStatusCode();

        var response = await visitor.Http.PostAsJsonAsync("/api/players/inventory", new PlayerInventoryRequest(owner.PlayerId));
        var body = await response.Content.ReadAsStringAsync();
        var seen = JsonSerializer.Deserialize<PlayerInventoryResponse>(body, ServerFactory.Json)!;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(owner.PlayerId, seen.PlayerId);
        Assert.Equal(owner.Join.Player.Nickname, seen.Nickname);
        Assert.Equal(10, seen.Wealth);
        Assert.Equal(10, Assert.Single(seen.Items).Value);
        Assert.Equal("coffee_voucher", Assert.Single(seen.Prizes).PrizeKey);

        // The pick-up code stays on the server: seeing a prize must not let anyone collect it.
        var code = await InDatabaseAsync(isolated, db => db.PrizeGrants.Select(grant => grant.PickupCode).SingleAsync());
        Assert.DoesNotContain("pickupCode", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(code, body, StringComparison.Ordinal);

        var visitorsOwn = await InventoryAsync(visitor);
        Assert.Empty(visitorsOwn.Items);
        Assert.Empty(visitorsOwn.Prizes);

        var unknown = await visitor.Http.PostAsJsonAsync("/api/players/inventory", new PlayerInventoryRequest(Guid.NewGuid()));
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal(ApiErrorCode.PlayerNotFound, (await ReadAsync<ApiError>(unknown)).Code);
        var request = new PlayerInventoryRequest(owner.PlayerId);
        Assert.Equal(HttpStatusCode.Unauthorized, (await isolated.CreateClient().PostAsJsonAsync("/api/players/inventory", request)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsJsonAsync("/api/players/inventory", request)).StatusCode);
    }

    [Fact]
    public async Task A_new_player_is_announced_so_counters_and_the_leaderboard_stay_current()
    {
        var watcher = await factory.JoinAsync();
        var noticed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(watcher.Token);
            })
            .Build();
        connection.On("LeaderboardChanged", () => noticed.TrySetResult());
        await connection.StartAsync();

        await factory.JoinAsync();

        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public void Every_catalog_prize_is_complete_and_is_not_counted_in_tokens()
    {
        Assert.Equal(Catalog.Prizes.Count, Catalog.Prizes.Select(prize => prize.Key).Distinct().Count());
        Assert.All(Catalog.Prizes, prize =>
        {
            Assert.True(prize.Stock > 0);
            // A prize is never the token: it cannot be summed into wealth.
            Assert.NotEqual(Catalog.TokenKey, prize.Key);
            Assert.True(prize.IsDemo, "Every prize of the demo festival is fictional and must say so.");
        });
    }
}
