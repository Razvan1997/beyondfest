using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;

namespace BeyondFest.Tests;

/// <summary>
/// The organizer drags a resource to another place: checked on the server like a new placement, live
/// for the participants when it is published, and an object a quest placed stays inside its quest's zone.
/// </summary>
public sealed class SpawnMoveTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<ZoneView> ZoneAsync(HttpClient admin, string key) =>
        (await AdminWorldAsync(admin)).Zones.Single(zone => zone.Key == key);

    private static Task<HttpResponseMessage> MoveAsync(HttpClient admin, Guid spawnId, LatLng to) =>
        admin.PostAsJsonAsync("/api/admin/spawns/move", new MoveSpawnRequest(spawnId, to));

    private static async Task<SpawnView> PublishAsync(HttpClient admin, string resourceKey, string zoneKey)
    {
        var zone = await ZoneAsync(admin, zoneKey);
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon)));
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    [Fact]
    public async Task A_published_chest_moves_for_the_participants_at_once_and_may_go_on_the_main_stage()
    {
        var admin = factory.CreateClientWithToken(await factory.AdminTokenAsync());
        var session = await factory.JoinAsync();
        var player = factory.CreateClientWithToken(session.Token);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");
        var mainStage = await ZoneAsync(admin, "main-stage");
        var target = Middle(mainStage.Polygon);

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

        var response = await MoveAsync(admin, chest.Id, target);
        var moved = await ReadAsync<SpawnView>(response);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(mainStage.Id, moved.ZoneId);
        Assert.Equal(SpawnStatus.Published, moved.Status);
        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var marker = (await player.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!.Spawns.Single(spawn => spawn.Id == chest.Id);
        Assert.Equal(target.Lat, marker.Position.Lat, 9);
        Assert.Equal(target.Lng, marker.Position.Lng, 9);
        Assert.Equal(mainStage.Id, marker.ZoneId);
    }

    [Fact]
    public async Task A_move_into_a_forbidden_zone_or_outside_every_zone_is_refused_and_the_chest_stays()
    {
        var admin = factory.CreateClientWithToken(await factory.AdminTokenAsync());
        var chest = await PublishAsync(admin, "chest_starter", "prize-point");
        var backstage = await ZoneAsync(admin, "backstage");
        var world = await AdminWorldAsync(admin);

        var forbidden = await MoveAsync(admin, chest.Id, Middle(backstage.Polygon));
        var outside = await MoveAsync(admin, chest.Id, Geo.Offset(world.Festival.Center, eastMeters: 0, northMeters: 1000));

        Assert.Equal(HttpStatusCode.UnprocessableEntity, forbidden.StatusCode);
        Assert.Equal(ApiErrorCode.PlacementForbidden, (await ReadAsync<ApiError>(forbidden)).Code);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, outside.StatusCode);
        Assert.Equal(ApiErrorCode.PlacementOutsideZones, (await ReadAsync<ApiError>(outside)).Code);
        var after = (await AdminWorldAsync(admin)).Spawns.Single(spawn => spawn.Id == chest.Id);
        Assert.Equal(chest.Position.Lat, after.Position.Lat, 9);
        Assert.Equal(chest.Position.Lng, after.Position.Lng, 9);
        Assert.Equal(chest.ZoneId, after.ZoneId);
    }

    [Fact]
    public async Task Only_the_organizer_moves_and_a_resource_taken_off_the_map_cannot_be_moved()
    {
        var admin = factory.CreateClientWithToken(await factory.AdminTokenAsync());
        var player = factory.CreateClientWithToken((await factory.JoinAsync()).Token);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");
        var to = Middle((await ZoneAsync(admin, "prize-point")).Polygon);

        var byPlayer = await MoveAsync(player, chest.Id, to);
        (await admin.PostAsJsonAsync("/api/admin/spawns/remove", new RemoveSpawnRequest(chest.Id))).EnsureSuccessStatusCode();
        var afterRemoval = await MoveAsync(admin, chest.Id, to);
        var unknown = await MoveAsync(admin, Guid.NewGuid(), to);

        Assert.Equal(HttpStatusCode.Forbidden, byPlayer.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, afterRemoval.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
    }

    [Fact]
    public async Task An_object_a_quest_placed_moves_inside_its_zone_but_not_out_of_it()
    {
        using var isolated = new ServerFactory();
        var admin = isolated.CreateClientWithToken(await isolated.AdminTokenAsync());
        await PublishAsync(admin, "npc_dj", "discovery-stage");
        var draft = await ReadAsync<QuestDraftView>(
            await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S1")));
        (await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id))).EnsureSuccessStatusCode();
        var target = (await AdminWorldAsync(admin)).Spawns.First(spawn => spawn.QuestId is not null && spawn.Status == SpawnStatus.Published);
        var discovery = await ZoneAsync(admin, "discovery-stage");
        var inside = Geo.Offset(Middle(discovery.Polygon), eastMeters: 3, northMeters: 3);

        var within = await MoveAsync(admin, target.Id, inside);
        var away = await MoveAsync(admin, target.Id, Middle((await ZoneAsync(admin, "chill-zone")).Polygon));

        Assert.Equal(HttpStatusCode.OK, within.StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, away.StatusCode);
        Assert.Contains("misiune", (await ReadAsync<ApiError>(away)).Message);
        var after = (await AdminWorldAsync(admin)).Spawns.Single(spawn => spawn.Id == target.Id);
        Assert.Equal(discovery.Id, after.ZoneId);
        Assert.Equal(inside.Lat, after.Position.Lat, 9);
    }
}
