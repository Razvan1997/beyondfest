using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;

namespace BeyondFest.Tests;

/// <summary>
/// The organizer draws the festival's zones: the server checks every outline, a zone takes effect
/// at once, and a zone that something stands in cannot be taken from under it. Each test has a
/// server of its own, so a zone drawn in one never shapes another.
/// </summary>
public sealed class ZoneTests
{
    private const double Millimetre = 0.001;

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static async Task<HttpClient> AdminAsync(ServerFactory server) =>
        server.CreateClientWithToken(await server.AdminTokenAsync());

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<WorldResponse> WorldAsync(HttpClient player) =>
        (await player.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;

    /// <summary>A rectangle given in metres east and north of the festival's centre.</summary>
    private static List<LatLng> Box(LatLng center, double west, double south, double east, double north) =>
    [
        Geo.Offset(center, west, south), Geo.Offset(center, east, south), Geo.Offset(center, east, north), Geo.Offset(center, west, north),
    ];

    /// <summary>A strip at the east edge of the site that no zone of the festival covers.</summary>
    private static List<LatLng> FreeStrip(LatLng center) => Box(center, 97, -60, 104, -20);

    private static Task<HttpResponseMessage> DrawAsync(HttpClient client, string name, ZoneKind kind, IReadOnlyList<LatLng> polygon) =>
        client.PostAsJsonAsync("/api/admin/zones", new CreateZoneRequest(name, kind, polygon), ServerFactory.Json);

    private static Task<HttpResponseMessage> UpdateAsync(HttpClient client, UpdateZoneRequest request) =>
        client.PostAsJsonAsync("/api/admin/zones/update", request, ServerFactory.Json);

    private static Task<HttpResponseMessage> RemoveAsync(HttpClient client, Guid zoneId) =>
        client.PostAsJsonAsync("/api/admin/zones/remove", new RemoveZoneRequest(zoneId));

    private static Task<HttpResponseMessage> PlaceAsync(HttpClient admin, string resourceKey, LatLng position) =>
        admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, position));

    /// <summary>Draws a zone and returns it as the organizer reads it back.</summary>
    private static async Task<ZoneView> DrawnAsync(HttpClient admin, string name, ZoneKind kind, IReadOnlyList<LatLng> polygon)
    {
        var response = await DrawAsync(admin, name, kind, polygon);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await ReadAsync<AdminWorldResponse>(response)).Zones.Single(zone => zone.Name == name);
    }

    /// <summary>The refusal, with the sentence the organizer is shown.</summary>
    private static async Task<ApiError> AssertRefusedAsync(HttpResponseMessage response, HttpStatusCode status, ApiErrorCode code)
    {
        Assert.Equal(status, response.StatusCode);
        var error = await ReadAsync<ApiError>(response);
        Assert.Equal(code, error.Code);
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
        return error;
    }

    [Fact]
    public async Task Only_the_organizer_changes_zones()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var world = await AdminWorldAsync(admin);
        var anonymous = server.CreateClient();
        var participant = server.CreateClientWithToken((await server.JoinAsync()).Token);
        var existing = world.Zones[0];

        foreach (var (client, expected) in new[] { (anonymous, HttpStatusCode.Unauthorized), (participant, HttpStatusCode.Forbidden) })
        {
            Assert.Equal(expected, (await DrawAsync(client, "Zona mea", ZoneKind.Authorized, FreeStrip(world.Festival.Center))).StatusCode);
            Assert.Equal(expected, (await UpdateAsync(client, new UpdateZoneRequest(existing.Id, Name: "Altfel"))).StatusCode);
            Assert.Equal(expected, (await RemoveAsync(client, existing.Id)).StatusCode);
        }

        var after = await AdminWorldAsync(admin);
        Assert.Equal(world.Zones.Select(zone => (zone.Id, zone.Name)), after.Zones.Select(zone => (zone.Id, zone.Name)));
    }

    [Fact]
    public async Task A_drawn_zone_takes_a_resource_at_once_and_participants_see_it_after_the_notice()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var session = await server.JoinAsync();
        var player = server.CreateClientWithToken(session.Token);
        var world = await AdminWorldAsync(admin);
        var strip = FreeStrip(world.Festival.Center);
        var inside = Geo.Offset(world.Festival.Center, 100.5, -40);

        // Before the zone exists nothing can be put there.
        await AssertRefusedAsync(
            await PlaceAsync(admin, "chest_starter", inside), HttpStatusCode.UnprocessableEntity, ApiErrorCode.PlacementOutsideZones);

        var noticed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => server.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(session.Token);
            })
            .Build();
        connection.On("WorldChanged", () => noticed.TrySetResult());
        await connection.StartAsync();

        // Sent closed, with spaces around the name: the server keeps one outline and one clean name.
        var drawn = await DrawAsync(admin, "  Zona   de street food ", ZoneKind.Authorized, [.. strip, strip[0]]);
        Assert.Equal(HttpStatusCode.OK, drawn.StatusCode);
        var zone = (await ReadAsync<AdminWorldResponse>(drawn)).Zones[^1];

        Assert.Equal("Zona de street food", zone.Name);
        Assert.StartsWith("zona-de-street-food-", zone.Key);
        Assert.Equal(ZoneKind.Authorized, zone.Kind);
        Assert.True(zone.IsActive);
        Assert.False(zone.Prepared);
        Assert.Equal(strip.Count, zone.Polygon.Count);

        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Contains((await WorldAsync(player)).Zones, seen => seen.Id == zone.Id && seen.Name == "Zona de street food");

        var placed = await PlaceAsync(admin, "chest_starter", inside);
        Assert.Equal(HttpStatusCode.OK, placed.StatusCode);
        Assert.Equal(zone.Id, (await ReadAsync<SpawnView>(placed)).ZoneId);
    }

    [Fact]
    public async Task Two_zones_with_the_same_name_get_keys_of_their_own()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var center = (await AdminWorldAsync(admin)).Festival.Center;

        (await DrawAsync(admin, "Food court", ZoneKind.Authorized, Box(center, 97, -60, 104, -40))).EnsureSuccessStatusCode();
        var second = await DrawAsync(admin, "Food court", ZoneKind.Authorized, Box(center, 97, -30, 104, -10));

        var keys = (await ReadAsync<AdminWorldResponse>(second)).Zones.Where(zone => zone.Name == "Food court").Select(zone => zone.Key).ToList();
        Assert.Equal(2, keys.Distinct().Count());
        Assert.All(keys, key => Assert.StartsWith("food-court-", key));
    }

    [Fact]
    public async Task The_server_refuses_an_outline_or_a_name_that_breaks_a_rule()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var world = await AdminWorldAsync(admin);
        var center = world.Festival.Center;
        var good = FreeStrip(center);

        var twoPoints = good.Take(2).ToList();
        var tooMany = Enumerable.Range(0, world.ZoneRules.MaxPoints + 1)
            .Select(step => Geo.Offset(center, 100 + 3 * Math.Cos(step * 2 * Math.PI / 41), -40 + 15 * Math.Sin(step * 2 * Math.PI / 41)))
            .ToList();
        var leavesTheFestival = Box(center, 97, -60, 140, -20);
        var tiny = Box(center, 100, -40, 102, -38);
        // A bow tie: the second and third corners are swapped, so two sides cut through each other.
        var bowTie = new List<LatLng> { good[0], good[2], good[1], good[3] };

        foreach (var outline in new[] { twoPoints, tooMany, leavesTheFestival, tiny, bowTie })
        {
            await AssertRefusedAsync(
                await DrawAsync(admin, "Zona nouă", ZoneKind.Authorized, outline), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ZoneInvalid);
        }

        foreach (var name in new[] { "", "   ", new string('z', world.ZoneRules.MaxNameLength + 1) })
        {
            await AssertRefusedAsync(
                await DrawAsync(admin, name, ZoneKind.Authorized, good), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ZoneInvalid);
        }

        // The same rules hold when an existing zone is redrawn or renamed.
        var zone = await DrawnAsync(admin, "Zona bună", ZoneKind.Authorized, good);
        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(zone.Id, Polygon: bowTie)), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ZoneInvalid);
        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(zone.Id, Name: " ")), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ZoneInvalid);

        var after = await AdminWorldAsync(admin);
        Assert.Equal(world.Zones.Count + 1, after.Zones.Count);
        Assert.Equal("Zona bună", after.Zones.Single(saved => saved.Id == zone.Id).Name);
    }

    [Fact]
    public async Task A_forbidden_zone_drawn_over_a_place_blocks_placement_there()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var center = (await AdminWorldAsync(admin)).Festival.Center;
        // Inside the Chill Zone of the festival.
        var spot = Geo.Offset(center, -80, -50);
        (await PlaceAsync(admin, "chest_starter", Geo.Offset(center, -60, -30))).EnsureSuccessStatusCode();

        await DrawnAsync(admin, "Zonă tehnică", ZoneKind.Forbidden, Box(center, -90, -60, -70, -40));

        await AssertRefusedAsync(
            await PlaceAsync(admin, "chest_starter", spot), HttpStatusCode.UnprocessableEntity, ApiErrorCode.PlacementForbidden);
        // Next to it, the Chill Zone still takes resources.
        Assert.Equal(HttpStatusCode.OK, (await PlaceAsync(admin, "chest_starter", Geo.Offset(center, -60, -20))).StatusCode);
    }

    [Fact]
    public async Task A_zone_cannot_turn_forbidden_over_what_is_on_the_map()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var world = await AdminWorldAsync(admin);
        var center = world.Festival.Center;
        var chill = world.Zones.Single(zone => zone.Key == "chill-zone");
        var placed = await ReadAsync<SpawnView>(await PlaceAsync(admin, "chest_rare", Geo.Offset(center, -80, -50)));

        // Drawn over it.
        var drawn = await DrawAsync(admin, "Zonă tehnică", ZoneKind.Forbidden, Box(center, -90, -60, -70, -40));
        Assert.Contains(placed.Name, (await AssertRefusedAsync(drawn, HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse)).Message);

        // Its own zone turned forbidden.
        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(chill.Id, Kind: ZoneKind.Forbidden)), HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse);

        // A forbidden zone grown over it.
        var beside = await DrawnAsync(admin, "Zonă tehnică", ZoneKind.Forbidden, Box(center, -60, -60, -50, -40));
        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(beside.Id, Polygon: Box(center, -90, -60, -50, -40))),
            HttpStatusCode.Conflict,
            ApiErrorCode.ZoneInUse);

        // Once the resource is off the map, the zone can turn forbidden.
        (await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(placed.Id))).EnsureSuccessStatusCode();
        var turned = await UpdateAsync(admin, new UpdateZoneRequest(chill.Id, Kind: ZoneKind.Forbidden));
        Assert.Equal(HttpStatusCode.OK, turned.StatusCode);
        Assert.Equal(ZoneKind.Forbidden, (await ReadAsync<AdminWorldResponse>(turned)).Zones.Single(zone => zone.Id == chill.Id).Kind);
    }

    [Fact]
    public async Task A_zone_that_holds_a_resource_cannot_be_redrawn_away_from_it_or_removed()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var center = (await AdminWorldAsync(admin)).Festival.Center;
        var zone = await DrawnAsync(admin, "Food court", ZoneKind.Authorized, FreeStrip(center));
        var placed = await ReadAsync<SpawnView>(await PlaceAsync(admin, "chest_starter", Geo.Offset(center, 100.5, -50)));

        // The new outline would leave the chest outside.
        var away = await UpdateAsync(admin, new UpdateZoneRequest(zone.Id, Polygon: Box(center, 97, -40, 104, -20)));
        Assert.Contains(placed.Name, (await AssertRefusedAsync(away, HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse)).Message);
        await AssertRefusedAsync(await RemoveAsync(admin, zone.Id), HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse);

        // An outline that still goes around the chest is fine.
        var around = await UpdateAsync(admin, new UpdateZoneRequest(zone.Id, Polygon: Box(center, 98, -58, 103, -42)));
        Assert.Equal(HttpStatusCode.OK, around.StatusCode);
        Assert.Equal(4, (await ReadAsync<AdminWorldResponse>(around)).Zones.Single(saved => saved.Id == zone.Id).Polygon.Count);

        // With the draft gone, the zone can go too.
        (await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(placed.Id))).EnsureSuccessStatusCode();
        var removed = await RemoveAsync(admin, zone.Id);
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        Assert.DoesNotContain((await ReadAsync<AdminWorldResponse>(removed)).Zones, saved => saved.Id == zone.Id);
        await AssertRefusedAsync(await RemoveAsync(admin, zone.Id), HttpStatusCode.NotFound, ApiErrorCode.ZoneNotFound);
        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(zone.Id, Name: "Altfel")), HttpStatusCode.NotFound, ApiErrorCode.ZoneNotFound);
    }

    [Fact]
    public async Task A_zone_where_a_quest_is_running_keeps_its_place()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var world = await AdminWorldAsync(admin);
        var stage = world.Zones.Single(zone => zone.Key == "discovery-stage");
        var middle = new LatLng(stage.Polygon.Average(point => point.Lat), stage.Polygon.Average(point => point.Lng));
        (await PlaceAsync(admin, "npc_dj", middle)).EnsureSuccessStatusCode();
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        var draft = await ReadAsync<QuestDraftView>(await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S1")));
        Assert.Empty(draft.Problems);
        (await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id))).EnsureSuccessStatusCode();

        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(stage.Id, Kind: ZoneKind.Forbidden)), HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse);
        // A sliver in a corner of the stage: what the quest placed would be left outside.
        var corner = stage.Polygon[0];
        await AssertRefusedAsync(
            await UpdateAsync(admin, new UpdateZoneRequest(stage.Id, Polygon: Box(corner, 1, 1, 8, 8))), HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse);
        await AssertRefusedAsync(await RemoveAsync(admin, stage.Id), HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse);

        var after = (await AdminWorldAsync(admin)).Zones.Single(zone => zone.Id == stage.Id);
        Assert.Equal(ZoneKind.Stage, after.Kind);
        Assert.Equal(stage.Polygon.Count, after.Polygon.Count);
    }

    [Fact]
    public async Task A_zone_of_the_prepared_festival_can_be_renamed_redrawn_and_switched_off_but_not_removed()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var player = server.CreateClientWithToken((await server.JoinAsync()).Token);
        var world = await AdminWorldAsync(admin);
        var center = world.Festival.Center;
        var prize = world.Zones.Single(zone => zone.Key == "prize-point");
        Assert.True(prize.Prepared);

        var changed = await UpdateAsync(admin, new UpdateZoneRequest(prize.Id, Name: "Cortul premiilor", Polygon: Box(center, -18, -66, 18, -30)));
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        var saved = (await ReadAsync<AdminWorldResponse>(changed)).Zones.Single(zone => zone.Id == prize.Id);
        Assert.Equal("Cortul premiilor", saved.Name);
        Assert.Equal("prize-point", saved.Key);
        Assert.Equal(prize.Kind, saved.Kind);
        var (east, north) = Geo.MetersFrom(center, saved.Polygon[0]);
        Assert.Equal(-18, east, Millimetre);
        Assert.Equal(-66, north, Millimetre);
        Assert.Contains((await WorldAsync(player)).Zones, zone => zone.Id == prize.Id && zone.Name == "Cortul premiilor");

        // Switched off: participants no longer get it, and nothing can be placed in it.
        (await UpdateAsync(admin, new UpdateZoneRequest(prize.Id, IsActive: false))).EnsureSuccessStatusCode();
        Assert.DoesNotContain((await WorldAsync(player)).Zones, zone => zone.Id == prize.Id);
        await AssertRefusedAsync(
            await PlaceAsync(admin, "chest_starter", Geo.Offset(center, 0, -48)), HttpStatusCode.UnprocessableEntity, ApiErrorCode.PlacementOutsideZones);

        await AssertRefusedAsync(await RemoveAsync(admin, prize.Id), HttpStatusCode.Conflict, ApiErrorCode.ZoneInUse);
        Assert.Contains((await AdminWorldAsync(admin)).Zones, zone => zone.Id == prize.Id && !zone.IsActive);
    }

    [Fact]
    public async Task Moving_the_festival_carries_a_drawn_zone_with_it()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var center = (await AdminWorldAsync(admin)).Festival.Center;
        var zone = await DrawnAsync(admin, "Food court", ZoneKind.Authorized, FreeStrip(center));

        var to = new LatLng(center.Lat + 0.01, center.Lng - 0.02);
        var moved = await admin.PostAsJsonAsync("/api/admin/festival/move", new MoveFestivalRequest(to));
        Assert.Equal(HttpStatusCode.OK, moved.StatusCode);

        var after = (await ReadAsync<AdminWorldResponse>(moved)).Zones.Single(saved => saved.Id == zone.Id);
        Assert.Equal(zone.Polygon.Count, after.Polygon.Count);
        for (var index = 0; index < zone.Polygon.Count; index++)
        {
            var was = Geo.MetersFrom(center, zone.Polygon[index]);
            var now = Geo.MetersFrom(to, after.Polygon[index]);
            Assert.Equal(was.East, now.East, Millimetre);
            Assert.Equal(was.North, now.North, Millimetre);
        }

        // And it still takes a resource where it is now.
        Assert.Equal(HttpStatusCode.OK, (await PlaceAsync(admin, "chest_starter", Geo.Offset(to, 100.5, -40))).StatusCode);
    }
}
