using System.Net;
using System.Net.Http.Json;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

public sealed class IdentityWorldTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private static Task<HttpResponseMessage> PostJoinAsync(HttpClient client, string eventCode, string nickname) =>
        client.PostAsJsonAsync("/api/join", new JoinRequest(eventCode, nickname));

    private static async Task<ApiError> ReadErrorAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!;

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    [Fact]
    public async Task Joining_gives_a_session_that_reads_the_published_world()
    {
        var nickname = ServerFactory.NewNickname();

        var session = await factory.JoinAsync(nickname);
        var client = factory.CreateClientWithToken(session.Token);
        var me = await client.GetFromJsonAsync<PlayerProfile>("/api/me", ServerFactory.Json);
        var world = await client.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json);

        Assert.Equal(nickname, session.Player.Nickname);
        Assert.Equal(session.Player.Id, me!.Id);
        Assert.InRange(session.ExpiresUtc, DateTime.UtcNow.AddDays(2), DateTime.UtcNow.AddDays(8));
        Assert.Equal("BeyondFest Demo", world!.Festival.Name);
        // The venue of the contest (Halo Events Center, Bucharest), until the organizer moves the site.
        Assert.Equal(new LatLng(44.4762178, 26.0631944), world.Festival.Center);
        Assert.Equal("Zona Partenerilor", world.Zones.Single(zone => zone.Key == "sponsor-corner").Name);
        Assert.Equal(
            ["main-stage", "discovery-stage", "chill-zone", "sponsor-corner", "prize-point", "central-alley", "backstage"],
            world.Zones.Select(zone => zone.Key));
        Assert.InRange(world.ServerUtc, DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(1));
    }

    [Fact]
    public async Task The_wire_format_names_coordinates_and_marks_times_as_utc()
    {
        var session = await factory.JoinAsync();
        var client = factory.CreateClientWithToken(session.Token);

        var world = await client.GetStringAsync("/api/world");
        var me = await client.GetStringAsync("/api/me");

        Assert.Contains("\"lat\":", world);
        Assert.Contains("\"lng\":", world);
        Assert.Contains("\"kind\":\"Forbidden\"", world);
        Assert.Contains("\"startsUtc\":\"2026-12-12T08:00:00Z\"", world);
        // Read back from SQLite: must still say UTC, or a browser would read it as local time.
        Assert.Matches("\"createdUtc\":\"[^\"]+Z\"", me);
    }

    [Theory]
    [InlineData("/api/me")]
    [InlineData("/api/world")]
    [InlineData("/api/admin/world")]
    public async Task Nothing_is_readable_without_a_session(string path)
    {
        var response = await factory.CreateClient().GetAsync(path);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_participant_session_cannot_read_the_organizer_world()
    {
        var session = await factory.JoinAsync();

        var response = await factory.CreateClientWithToken(session.Token).GetAsync("/api/admin/world");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task An_organizer_session_is_not_a_participant()
    {
        var client = factory.CreateClientWithToken(await factory.AdminTokenAsync());

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/admin/world")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/me")).StatusCode);
    }

    [Fact]
    public async Task A_token_with_a_changed_signature_is_rejected()
    {
        var session = await factory.JoinAsync();
        var parts = session.Token.Split('.');
        var forged = $"{parts[0]}.{parts[1]}.{new string(parts[2].Reverse().ToArray())}";

        var response = await factory.CreateClientWithToken(forged).GetAsync("/api/world");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_session_of_a_player_that_no_longer_exists_is_rejected()
    {
        var session = await factory.JoinAsync();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Players.Where(player => player.Id == session.Player.Id).ExecuteDeleteAsync();
        }

        var response = await factory.CreateClientWithToken(session.Token).GetAsync("/api/world");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task An_unknown_event_code_is_rejected()
    {
        var response = await PostJoinAsync(factory.CreateClient(), "NOT-A-FEST", ServerFactory.NewNickname());

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(ApiErrorCode.EventNotFound, (await ReadErrorAsync(response)).Code);
    }

    [Fact]
    public async Task The_event_code_is_accepted_in_any_case_and_with_spaces_around()
    {
        var response = await PostJoinAsync(factory.CreateClient(), "  bf-demo ", ServerFactory.NewNickname());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("ab")]
    [InlineData("seventeen_letters")]
    [InlineData("bad!name")]
    [InlineData("   ")]
    [InlineData("two  spaces")]
    [InlineData("<script>")]
    public async Task An_invalid_nickname_is_rejected(string nickname)
    {
        var response = await PostJoinAsync(factory.CreateClient(), ServerFactory.EventCode, nickname);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ApiErrorCode.NicknameInvalid, (await ReadErrorAsync(response)).Code);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"eventCode\":\"BF-DEMO\"}")]
    [InlineData("{\"eventCode\":\"BF-DEMO\",\"nickname\":null}")]
    [InlineData("{\"eventCode\":7,\"nickname\":\"Numbers\"}")]
    [InlineData("not json")]
    public async Task A_malformed_join_is_a_bad_request_not_a_server_error(string body)
    {
        var response = await factory.CreateClient().PostAsync(
            "/api/join", new StringContent(body, Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task A_nickname_is_unique_in_a_festival_whatever_its_case()
    {
        var nickname = ServerFactory.NewNickname();
        await factory.JoinAsync(nickname);

        var response = await PostJoinAsync(factory.CreateClient(), ServerFactory.EventCode, nickname.ToUpperInvariant());
        var error = await ReadErrorAsync(response);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(ApiErrorCode.NicknameTaken, error.Code);
        Assert.NotEmpty(error.Suggestions);
        // A suggestion is a nickname that really is free.
        var retry = await PostJoinAsync(factory.CreateClient(), ServerFactory.EventCode, error.Suggestions[0]);
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
    }

    [Fact]
    public async Task Joins_at_the_same_time_with_one_nickname_create_one_player()
    {
        var nickname = ServerFactory.NewNickname();
        var client = factory.CreateClient();

        var responses = await Task.WhenAll(Enumerable.Range(0, 12).Select(_ =>
            Task.Run(() => PostJoinAsync(client, ServerFactory.EventCode, nickname))));

        Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.OK));
        Assert.Equal(11, responses.Count(response => response.StatusCode == HttpStatusCode.Conflict));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(1, await db.Players.CountAsync(player => player.NormalizedNickname == Nicknames.Normalize(nickname)));
    }

    [Fact]
    public async Task The_organizer_password_opens_the_organizer_world_and_a_wrong_one_does_not()
    {
        var wrong = await factory.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest("not-the-password"));

        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal(ApiErrorCode.WrongPassword, (await ReadErrorAsync(wrong)).Code);

        var client = factory.CreateClientWithToken(await factory.AdminTokenAsync());
        var world = await client.GetFromJsonAsync<WorldResponse>("/api/admin/world", ServerFactory.Json);
        Assert.Equal(7, world!.Zones.Count);
    }

    [Fact]
    public async Task A_zone_switched_off_is_hidden_from_participants_and_kept_for_the_organizer()
    {
        using var isolated = new ServerFactory();
        var session = await isolated.JoinAsync();
        using (var scope = isolated.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Zones.Where(zone => zone.Key == "chill-zone")
                .ExecuteUpdateAsync(update => update.SetProperty(zone => zone.IsActive, false));
        }

        var published = await isolated.CreateClientWithToken(session.Token)
            .GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json);
        var editable = await isolated.CreateClientWithToken(await isolated.AdminTokenAsync())
            .GetFromJsonAsync<WorldResponse>("/api/admin/world", ServerFactory.Json);

        Assert.DoesNotContain(published!.Zones, zone => zone.Key == "chill-zone");
        Assert.False(editable!.Zones.Single(zone => zone.Key == "chill-zone").IsActive);
    }

    [Fact]
    public async Task The_seeded_zones_are_polygons_inside_the_perimeter_and_backstage_is_off_limits()
    {
        var client = factory.CreateClientWithToken(await factory.AdminTokenAsync());
        var world = (await client.GetFromJsonAsync<WorldResponse>("/api/admin/world", ServerFactory.Json))!;
        var shapes = world.Zones.Select(zone => new ZoneShape(zone.Kind, zone.IsActive, zone.Polygon)).ToList();
        IReadOnlyList<LatLng> Polygon(string key) => world.Zones.Single(zone => zone.Key == key).Polygon;

        Assert.All(world.Zones, zone => Assert.True(zone.Polygon.Count >= 3));
        Assert.All(
            world.Zones.SelectMany(zone => zone.Polygon),
            point => Assert.True(Geo.IsInside(point, world.Festival.Perimeter)));
        Assert.True(Geo.IsInside(world.Festival.Center, world.Festival.Perimeter));

        Assert.True(Geo.IsPlacementAllowed(Middle(Polygon("discovery-stage")), shapes));
        Assert.True(Geo.IsPlacementAllowed(Middle(Polygon("prize-point")), shapes));
        Assert.False(Geo.IsPlacementAllowed(Middle(Polygon("backstage")), shapes));
        // The centre lies in the central alley, so the organizer can put a resource down where they stand.
        Assert.True(Geo.IsInside(world.Festival.Center, Polygon("central-alley")));
        Assert.True(Geo.IsPlacementAllowed(world.Festival.Center, shapes));
        // The strip along the fence is inside the perimeter and in no zone.
        var byTheFence = Geo.Offset(world.Festival.Center, 100, 0);
        Assert.True(Geo.IsInside(byTheFence, world.Festival.Perimeter));
        Assert.False(Geo.IsPlacementAllowed(byTheFence, shapes));
    }
}
