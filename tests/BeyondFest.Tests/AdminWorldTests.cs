using System.Net;
using System.Net.Http.Json;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

public sealed class AdminWorldTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static Task<HttpResponseMessage> PlaceAsync(HttpClient admin, string resourceKey, LatLng position) =>
        admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, position));

    private async Task<HttpClient> AdminAsync() => factory.CreateClientWithToken(await factory.AdminTokenAsync());

    private async Task<HttpClient> PlayerAsync() => factory.CreateClientWithToken((await factory.JoinAsync()).Token);

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<WorldResponse> WorldAsync(HttpClient player) =>
        (await player.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;

    private static async Task<ZoneView> ZoneAsync(HttpClient admin, string key) =>
        (await AdminWorldAsync(admin)).Zones.Single(zone => zone.Key == key);

    [Fact]
    public async Task A_placed_resource_stays_a_draft_until_the_organizer_publishes_it()
    {
        var admin = await AdminAsync();
        var player = await PlayerAsync();
        var zone = await ZoneAsync(admin, "chill-zone");
        var position = Middle(zone.Polygon);

        var placed = await PlaceAsync(admin, "chest_starter", position);
        var draft = await ReadAsync<SpawnView>(placed);

        Assert.Equal(HttpStatusCode.OK, placed.StatusCode);
        Assert.Equal(SpawnStatus.Draft, draft.Status);
        Assert.Equal(ResourceKind.Chest, draft.Kind);
        Assert.Equal(zone.Id, draft.ZoneId);
        Assert.Equal(30, draft.RadiusMeters);
        Assert.Null(draft.PublishedUtc);
        Assert.DoesNotContain((await WorldAsync(player)).Spawns, spawn => spawn.Id == draft.Id);
        var before = await AdminWorldAsync(admin);
        Assert.Contains(before.Spawns, spawn => spawn.Id == draft.Id && spawn.Status == SpawnStatus.Draft);
        Assert.True(before.UnpublishedChanges >= 1);

        var after = await ReadAsync<AdminWorldResponse>(await admin.PostAsync("/api/admin/world/publish", null));

        Assert.Equal(0, after.UnpublishedChanges);
        var published = after.Spawns.Single(spawn => spawn.Id == draft.Id);
        Assert.Equal(SpawnStatus.Published, published.Status);
        Assert.NotNull(published.PublishedUtc);
        var marker = (await WorldAsync(player)).Spawns.Single(spawn => spawn.Id == draft.Id);
        Assert.Equal(ResourceKind.Chest, marker.Kind);
        Assert.Equal("Cufăr de început", marker.Name);
        Assert.Equal("chest_starter", marker.AssetKey);
        Assert.Equal(position.Lat, marker.Position.Lat, 9);
        Assert.Equal(position.Lng, marker.Position.Lng, 9);
        Assert.Equal(zone.Id, marker.ZoneId);
    }

    [Fact]
    public async Task Placement_is_refused_in_a_forbidden_zone_and_nothing_is_stored()
    {
        var admin = await AdminAsync();
        var backstage = await ZoneAsync(admin, "backstage");
        var countBefore = (await AdminWorldAsync(admin)).Spawns.Count;

        var response = await PlaceAsync(admin, "chest_starter", Middle(backstage.Polygon));
        var error = await ReadAsync<ApiError>(response);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal(ApiErrorCode.PlacementForbidden, error.Code);
        Assert.Contains("Backstage", error.Message);
        Assert.Equal(countBefore, (await AdminWorldAsync(admin)).Spawns.Count);
    }

    [Fact]
    public async Task Placement_is_refused_outside_every_zone()
    {
        var admin = await AdminAsync();
        var world = await AdminWorldAsync(admin);
        var farAway = Geo.Offset(world.Festival.Center, eastMeters: 0, northMeters: 1000);

        var response = await PlaceAsync(admin, "chest_starter", farAway);
        var error = await ReadAsync<ApiError>(response);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal(ApiErrorCode.PlacementOutsideZones, error.Code);
    }

    [Fact]
    public async Task Placement_is_refused_in_a_zone_that_is_switched_off()
    {
        using var isolated = new ServerFactory();
        var admin = isolated.CreateClientWithToken(await isolated.AdminTokenAsync());
        var zone = await ZoneAsync(admin, "prize-point");
        using (var scope = isolated.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Zones.Where(z => z.Key == "prize-point")
                .ExecuteUpdateAsync(update => update.SetProperty(z => z.IsActive, false));
        }

        var response = await PlaceAsync(admin, "chest_starter", Middle(zone.Polygon));

        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal(ApiErrorCode.PlacementOutsideZones, (await ReadAsync<ApiError>(response)).Code);
    }

    [Fact]
    public async Task An_unknown_resource_is_refused()
    {
        var admin = await AdminAsync();
        var zone = await ZoneAsync(admin, "chill-zone");

        var response = await PlaceAsync(admin, "chest_of_everything", Middle(zone.Polygon));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ApiErrorCode.UnknownResource, (await ReadAsync<ApiError>(response)).Code);
    }

    [Fact]
    public async Task The_client_cannot_choose_the_status_the_radius_or_the_zone()
    {
        var admin = await AdminAsync();
        var player = await PlayerAsync();
        var zone = await ZoneAsync(admin, "sponsor-corner");
        var backstage = await ZoneAsync(admin, "backstage");
        var position = Middle(zone.Polygon);
        var body = $$"""
            {"resourceKey":"coin_bundle","position":{"lat":{{position.Lat.ToString("R", System.Globalization.CultureInfo.InvariantCulture)}},"lng":{{position.Lng.ToString("R", System.Globalization.CultureInfo.InvariantCulture)}}},
             "status":"Published","radiusMeters":5000,"zoneId":"{{backstage.Id}}","publishedUtc":"2026-12-12T08:00:00Z"}
            """;

        var response = await admin.PostAsync(
            "/api/admin/spawns", new StringContent(body, Encoding.UTF8, "application/json"));
        var spawn = await ReadAsync<SpawnView>(response);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(SpawnStatus.Draft, spawn.Status);
        Assert.Equal(20, spawn.RadiusMeters);
        Assert.Equal(zone.Id, spawn.ZoneId);
        Assert.Null(spawn.PublishedUtc);
        Assert.DoesNotContain((await WorldAsync(player)).Spawns, marker => marker.Id == spawn.Id);
    }

    [Theory]
    [InlineData("/api/admin/spawns", """{"resourceKey":"chest_starter","position":{"lat":44.4268,"lng":26.1025}}""")]
    [InlineData("/api/admin/spawns/remove", """{"spawnId":"00000000-0000-0000-0000-000000000001"}""")]
    [InlineData("/api/admin/world/publish", "")]
    public async Task Only_the_organizer_can_change_the_world(string path, string body)
    {
        var player = await PlayerAsync();
        StringContent Content() => new(body, Encoding.UTF8, "application/json");

        var anonymous = await factory.CreateClient().PostAsync(path, Content());
        var participant = await player.PostAsync(path, Content());

        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, participant.StatusCode);
    }

    [Fact]
    public async Task Removing_a_draft_deletes_it()
    {
        var admin = await AdminAsync();
        var zone = await ZoneAsync(admin, "chill-zone");
        var draft = await ReadAsync<SpawnView>(await PlaceAsync(admin, "coin_bundle", Middle(zone.Polygon)));

        var response = await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(draft.Id));
        var world = await ReadAsync<AdminWorldResponse>(response);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.DoesNotContain(world.Spawns, spawn => spawn.Id == draft.Id);
    }

    [Fact]
    public async Task Removing_a_published_resource_hides_it_from_participants_but_keeps_its_record()
    {
        var admin = await AdminAsync();
        var player = await PlayerAsync();
        var zone = await ZoneAsync(admin, "main-stage");
        var spawn = await ReadAsync<SpawnView>(await PlaceAsync(admin, "npc_dj", Middle(zone.Polygon)));
        await admin.PostAsync("/api/admin/world/publish", null);
        Assert.Contains((await WorldAsync(player)).Spawns, marker => marker.Id == spawn.Id);

        var world = await ReadAsync<AdminWorldResponse>(
            await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(spawn.Id)));

        Assert.Equal(SpawnStatus.Disabled, world.Spawns.Single(s => s.Id == spawn.Id).Status);
        Assert.DoesNotContain((await WorldAsync(player)).Spawns, marker => marker.Id == spawn.Id);
        // Publishing again must not bring a removed resource back.
        var republished = await ReadAsync<AdminWorldResponse>(await admin.PostAsync("/api/admin/world/publish", null));
        Assert.Equal(SpawnStatus.Disabled, republished.Spawns.Single(s => s.Id == spawn.Id).Status);
    }

    [Fact]
    public async Task Removing_a_resource_that_is_not_on_the_map_is_reported()
    {
        var admin = await AdminAsync();

        var response = await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(Guid.NewGuid()));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(ApiErrorCode.SpawnNotFound, (await ReadAsync<ApiError>(response)).Code);
    }

    [Fact]
    public async Task The_organizer_world_carries_the_catalog_and_uses_the_agreed_wire_format()
    {
        var admin = await AdminAsync();
        var zone = await ZoneAsync(admin, "discovery-stage");
        await PlaceAsync(admin, "chest_rare", Middle(zone.Polygon));

        var json = await admin.GetStringAsync("/api/admin/world");
        var world = await AdminWorldAsync(admin);

        Assert.Contains("\"status\":\"Draft\"", json);
        Assert.Contains("\"position\":{\"lat\":", json);
        Assert.Contains("\"kind\":\"Chest\"", json);
        Assert.Contains("\"defaultTokens\":20", json);
        Assert.Matches("\"createdUtc\":\"[^\"]+Z\"", json);
        // Written by a bulk update and read back from SQLite: must still say UTC.
        var published = await (await admin.PostAsync("/api/admin/world/publish", null)).Content.ReadAsStringAsync();
        Assert.Matches("\"publishedUtc\":\"[^\"]+Z\"", published);
        var starter = world.Catalog.Single(entry => entry.Key == "chest_starter");
        Assert.Equal(ResourceKind.Chest, starter.Kind);
        Assert.Equal(5, starter.DefaultTokens);
        Assert.Null(starter.DefaultPrizeKey);
        Assert.Equal("coffee_voucher", world.Catalog.Single(entry => entry.Key == "chest_sponsor").DefaultPrizeKey);
        Assert.Equal(0, world.Catalog.Single(entry => entry.Key == "npc_dj").DefaultTokens);
        Assert.Equal(Catalog.Prizes.Select(prize => prize.Key), world.Prizes.Select(prize => prize.Key));
        Assert.Equal(new ContentRules(Catalog.MinChestTokens, Catalog.MaxChestTokens), world.Rules);
    }

    [Fact]
    public async Task Publishing_tells_connected_participants_and_a_draft_tells_them_nothing()
    {
        var admin = await AdminAsync();
        var session = await factory.JoinAsync();
        var zone = await ZoneAsync(admin, "prize-point");
        var noticed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(session.Token);
            })
            .Build();
        connection.On("WorldChanged", () => noticed.TrySetResult());
        await connection.StartAsync();

        await PlaceAsync(admin, "chest_starter", Middle(zone.Polygon));
        await Task.Delay(300);
        Assert.False(noticed.Task.IsCompleted, "A draft is not visible to participants, so nothing should be announced.");

        await admin.PostAsync("/api/admin/world/publish", null);

        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public void Every_catalog_resource_is_complete()
    {
        Assert.Equal(Catalog.Resources.Count, Catalog.Resources.Select(resource => resource.Key).Distinct().Count());
        Assert.All(Catalog.Resources, resource =>
        {
            Assert.True(resource.DefaultRadiusMeters > 0);
            // A chest or tokens on the ground give tokens; an NPC gives nothing by itself.
            Assert.Equal(resource.Kind != ResourceKind.Npc, resource.DefaultTokens > 0);
            Assert.True(resource.DefaultTokens <= Catalog.MaxChestTokens);
            Assert.True(resource.DefaultPrizeKey is null || Catalog.FindPrize(resource.DefaultPrizeKey) is not null);
        });
    }

    [Fact]
    public void A_forbidden_zone_wins_over_an_overlapping_zone_unless_it_is_switched_off()
    {
        LatLng[] square = [new(0, 0), new(0, 1), new(1, 1), new(1, 0)];
        Zone Make(string key, ZoneKind kind, bool active, int order) => new()
        {
            Id = Guid.NewGuid(), Key = key, Name = key, Kind = kind, IsActive = active, SortOrder = order, Polygon = [.. square],
        };
        var inside = new LatLng(0.5, 0.5);
        var allowed = Make("allowed", ZoneKind.Authorized, true, 1);

        var blocked = PlacementRules.Evaluate(inside, [allowed, Make("closed", ZoneKind.Forbidden, true, 2)]);
        var open = PlacementRules.Evaluate(inside, [allowed, Make("closed", ZoneKind.Forbidden, false, 2)]);
        var nowhere = PlacementRules.Evaluate(new LatLng(5, 5), [allowed]);

        Assert.Equal(PlacementVerdict.Forbidden, blocked.Verdict);
        Assert.Equal("closed", blocked.Zone!.Key);
        Assert.Equal(PlacementVerdict.Allowed, open.Verdict);
        Assert.Equal(allowed.Id, open.Zone!.Id);
        Assert.Equal(PlacementVerdict.OutsideZones, nowhere.Verdict);
    }
}
