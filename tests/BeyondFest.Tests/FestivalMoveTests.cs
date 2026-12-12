using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The organizer brings the whole site to another place: everything keeps its position relative
/// to the centre, and nothing a participant sees is left behind.
/// </summary>
public sealed class FestivalMoveTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private const double Millimetre = 0.001;

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private async Task<HttpClient> AdminAsync() => factory.CreateClientWithToken(await factory.AdminTokenAsync());

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static Task<HttpResponseMessage> MoveAsync(HttpClient client, LatLng to) =>
        client.PostAsJsonAsync("/api/admin/festival/move", new MoveFestivalRequest(to));

    private static async Task<SpawnView> PublishAsync(HttpClient admin, string resourceKey, string zoneKey)
    {
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == zoneKey);
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon)));
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    /// <summary>The same number of points, each as far east and north of its own centre as before.</summary>
    private static void AssertSameShape(LatLng oldCenter, IReadOnlyList<LatLng> before, LatLng newCenter, IReadOnlyList<LatLng> after)
    {
        Assert.Equal(before.Count, after.Count);
        for (var index = 0; index < before.Count; index++)
        {
            AssertSamePlace(oldCenter, before[index], newCenter, after[index]);
        }
    }

    private static void AssertSamePlace(LatLng oldCenter, LatLng before, LatLng newCenter, LatLng after)
    {
        var was = Geo.MetersFrom(oldCenter, before);
        var now = Geo.MetersFrom(newCenter, after);
        Assert.Equal(was.East, now.East, Millimetre);
        Assert.Equal(was.North, now.North, Millimetre);
    }

    [Fact]
    public async Task Moving_the_festival_carries_zones_resources_and_waiting_drafts_with_it()
    {
        var admin = await AdminAsync();
        var player = factory.CreateClientWithToken((await factory.JoinAsync()).Token);
        await PublishAsync(admin, "npc_dj", "discovery-stage");
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");
        var draft = await ReadAsync<QuestDraftView>(
            await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S1")));
        Assert.Empty(draft.Problems);
        var pinned = await admin.PostAsJsonAsync(
            "/api/admin/announcements", new CreateAnnouncementRequest("Concert surpriză la 21:00", chest.Position));
        Assert.Equal(HttpStatusCode.OK, pinned.StatusCode);
        var before = await AdminWorldAsync(admin);
        var to = new LatLng(46.7712, 23.6236);

        var response = await MoveAsync(admin, to);
        var after = await ReadAsync<AdminWorldResponse>(response);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(to, after.Festival.Center);
        var from = before.Festival.Center;
        AssertSameShape(from, before.Festival.Perimeter, to, after.Festival.Perimeter);
        Assert.Equal(before.Zones.Select(zone => zone.Key), after.Zones.Select(zone => zone.Key));
        foreach (var zone in before.Zones)
        {
            AssertSameShape(from, zone.Polygon, to, after.Zones.Single(z => z.Id == zone.Id).Polygon);
        }

        Assert.Equal(before.Spawns.Count, after.Spawns.Count);
        foreach (var spawn in before.Spawns)
        {
            var moved = after.Spawns.Single(s => s.Id == spawn.Id);
            AssertSamePlace(from, spawn.Position, to, moved.Position);
            Assert.True(Geo.IsInside(moved.Position, after.Zones.Single(zone => zone.Id == moved.ZoneId).Polygon));
        }

        var note = Assert.Single(before.Announcements);
        AssertSamePlace(from, note.Position, to, Assert.Single(after.Announcements).Position);

        // Participants see the site in its new place and play there.
        var world = (await player.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;
        Assert.Equal(to, world.Festival.Center);
        var chestNow = world.Spawns.Single(spawn => spawn.Id == chest.Id);
        Assert.Equal(after.Spawns.Single(spawn => spawn.Id == chest.Id).Position, chestNow.Position);
        var claimed = await player.PostAsJsonAsync(
            "/api/claims", new ClaimRequest(chest.Id, new PositionSample(chestNow.Position.Lat, chestNow.Position.Lng, 8, false)));
        Assert.Equal(HttpStatusCode.OK, claimed.StatusCode);
        var leftBehind = await player.PostAsJsonAsync(
            "/api/claims", new ClaimRequest(chest.Id, new PositionSample(chest.Position.Lat, chest.Position.Lng, 8, false)));
        Assert.Equal(HttpStatusCode.OK, leftBehind.StatusCode);
        Assert.True((await ReadAsync<ClaimResponse>(leftBehind)).AlreadyClaimed);

        // The draft that was waiting still passes the validator, and what it places lands in its zone.
        var approved = await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id));
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        var quest = (await ReadAsync<AdminQuestsResponse>(approved)).Quests.First(q => q.Status == QuestStatus.Published);
        var stage = after.Zones.Single(zone => zone.Key == "discovery-stage");
        var targets = (await AdminWorldAsync(admin)).Spawns.Where(spawn => spawn.QuestId == quest.Id).ToList();
        Assert.Equal(2, targets.Count);
        Assert.All(targets, target => Assert.True(Geo.IsInside(target.Position, stage.Polygon)));

        // The organizer stands at the centre: a resource can be put down right there.
        var here = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest("chest_starter", to));
        Assert.Equal(HttpStatusCode.OK, here.StatusCode);
        Assert.Equal(after.Zones.Single(zone => zone.Key == "central-alley").Id, (await ReadAsync<SpawnView>(here)).ZoneId);
    }

    [Fact]
    public async Task A_restart_keeps_the_centre_the_organizer_chose()
    {
        var admin = await AdminAsync();
        var to = new LatLng(45.7489, 21.2087);
        var moved = await ReadAsync<AdminWorldResponse>(await MoveAsync(admin, to));

        // What the server does at every start, with a configured centre that is somewhere else.
        using (var scope = factory.Services.CreateScope())
        {
            FestivalSeed.Apply(scope.ServiceProvider.GetRequiredService<AppDbContext>(), new LatLng(44.4268, 26.1025));
        }

        var after = await AdminWorldAsync(admin);
        Assert.Equal(to, after.Festival.Center);
        Assert.Equal(moved.Festival.Perimeter, after.Festival.Perimeter);
        foreach (var zone in moved.Zones)
        {
            Assert.Equal(zone.Polygon, after.Zones.Single(z => z.Id == zone.Id).Polygon);
        }
    }

    [Fact]
    public async Task Only_the_organizer_moves_the_festival()
    {
        var admin = await AdminAsync();
        var before = (await AdminWorldAsync(admin)).Festival.Center;
        var player = factory.CreateClientWithToken((await factory.JoinAsync()).Token);
        var to = new LatLng(47.1585, 27.6014);

        Assert.Equal(HttpStatusCode.Forbidden, (await MoveAsync(player, to)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await MoveAsync(factory.CreateClient(), to)).StatusCode);
        Assert.Equal(before, (await AdminWorldAsync(admin)).Festival.Center);
    }

    [Theory]
    [InlineData(91, 26)]
    [InlineData(-86, 26)]
    [InlineData(44, 181)]
    [InlineData(44, -200)]
    public async Task A_position_that_is_not_on_the_map_is_refused(double lat, double lng)
    {
        var admin = await AdminAsync();
        var before = (await AdminWorldAsync(admin)).Festival.Center;

        var response = await MoveAsync(admin, new LatLng(lat, lng));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ApiErrorCode.FestivalPositionInvalid, (await ReadAsync<ApiError>(response)).Code);
        Assert.Equal(before, (await AdminWorldAsync(admin)).Festival.Center);
    }

    [Fact]
    public async Task A_request_without_a_position_is_refused()
    {
        var admin = await AdminAsync();

        var response = await admin.PostAsJsonAsync("/api/admin/festival/move", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
