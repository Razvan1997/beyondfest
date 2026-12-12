using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Identity;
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
/// The organizer's announcements on the map: checked by the server when pinned, shown to
/// participants only between their hours by the server's clock, changed only by the organizer.
/// </summary>
public sealed class AnnouncementTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    /// <summary>The server's clock for one test: the real one, moved forward when the test says so.</summary>
    private sealed class MovableClock : TimeProvider
    {
        private long _aheadTicks;

        public void Advance(TimeSpan by) => Interlocked.Add(ref _aheadTicks, by.Ticks);

        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + TimeSpan.FromTicks(Interlocked.Read(ref _aheadTicks));
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    /// <summary>A point of the festival that no zone covers, looked for on a grid, so the test does not depend on how the seed is drawn.</summary>
    private static LatLng BetweenZones(AdminWorldResponse world)
    {
        var perimeter = world.Festival.Perimeter;
        var (south, north) = (perimeter.Min(point => point.Lat), perimeter.Max(point => point.Lat));
        var (west, east) = (perimeter.Min(point => point.Lng), perimeter.Max(point => point.Lng));
        const int steps = 60;
        for (var row = 1; row < steps; row++)
        {
            for (var column = 1; column < steps; column++)
            {
                var point = new LatLng(south + (north - south) * row / steps, west + (east - west) * column / steps);
                if (Geo.IsInside(point, perimeter) && !world.Zones.Any(zone => Geo.IsInside(point, zone.Polygon)))
                {
                    return point;
                }
            }
        }

        throw new InvalidOperationException("The seed leaves no room between its zones.");
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static HttpClient WithToken(WebApplicationFactory<Program> server, string token)
    {
        var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<JoinResponse> JoinAsync(WebApplicationFactory<Program> server)
    {
        var response = await server.CreateClient().PostAsJsonAsync(
            "/api/join", new JoinRequest(ServerFactory.EventCode, ServerFactory.NewNickname()));
        response.EnsureSuccessStatusCode();
        return await ReadAsync<JoinResponse>(response);
    }

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<WorldResponse> WorldAsync(HttpClient player) =>
        (await player.GetFromJsonAsync<WorldResponse>("/api/world", ServerFactory.Json))!;

    private static Task<HttpResponseMessage> PinAsync(
        HttpClient admin, string text, LatLng position, DateTime? from = null, DateTime? until = null) =>
        admin.PostAsJsonAsync("/api/admin/announcements", new CreateAnnouncementRequest(text, position, from, until));

    /// <summary>Pins an announcement and returns it as the organizer reads it back (the newest of the list).</summary>
    private static async Task<AnnouncementView> PinnedAsync(
        HttpClient admin, string text, LatLng position, DateTime? from = null, DateTime? until = null)
    {
        var response = await PinAsync(admin, text, position, from, until);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await ReadAsync<AdminWorldResponse>(response)).Announcements[^1];
    }

    private static async Task<T> InDatabaseAsync<T>(WebApplicationFactory<Program> server, Func<AppDbContext, Task<T>> work)
    {
        using var scope = server.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task<HttpClient> AdminAsync() => factory.CreateClientWithToken(await factory.AdminTokenAsync());

    private async Task<HttpClient> PlayerAsync() => factory.CreateClientWithToken((await factory.JoinAsync()).Token);

    [Fact]
    public async Task An_announcement_is_pinned_at_once_with_its_zone_and_every_participant_sees_it()
    {
        var admin = await AdminAsync();
        var player = await PlayerAsync();
        var world = await AdminWorldAsync(admin);
        var stage = world.Zones.Single(zone => zone.Key == "main-stage");
        Assert.Equal(new AnnouncementRules(Announcement.MaxTextLength), world.AnnouncementRules);

        var onStage = await PinnedAsync(admin, "  Fii aici la 22:00:\n cântă  Trupa Demo ", Middle(stage.Polygon));
        var between = await PinnedAsync(admin, "Punct de întâlnire", BetweenZones(world));

        // One line of text, the zone found by the server, nothing to publish.
        Assert.Equal("Fii aici la 22:00: cântă Trupa Demo", onStage.Text);
        Assert.Equal(stage.Id, onStage.ZoneId);
        Assert.Null(between.ZoneId);
        Assert.Null(onStage.VisibleFromUtc);
        Assert.Null(onStage.VisibleUntilUtc);
        Assert.Equal(0, (await AdminWorldAsync(admin)).UnpublishedChanges);

        var seen = await WorldAsync(player);
        Assert.Equal(onStage, seen.Announcements.Single(announcement => announcement.Id == onStage.Id));
        Assert.Contains(seen.Announcements, announcement => announcement.Id == between.Id);
        var json = await player.GetStringAsync("/api/world");
        Assert.Contains("\"announcements\":[{\"id\":\"", json);
        Assert.Contains("\"text\":\"Fii aici la 22:00: c", json);
        Assert.Matches("\"createdUtc\":\"[^\"]+Z\"", json);
    }

    [Fact]
    public async Task What_cannot_be_an_announcement_is_refused_and_nothing_is_stored()
    {
        var admin = await AdminAsync();
        var world = await AdminWorldAsync(admin);
        var inside = Middle(world.Zones.Single(zone => zone.Key == "chill-zone").Polygon);
        var now = DateTime.UtcNow;
        Task<int> StoredAsync() => InDatabaseAsync(factory, db => db.Announcements.CountAsync());
        var before = await StoredAsync();

        (string Text, LatLng Position, DateTime? From, DateTime? Until, ApiErrorCode Code)[] refused =
        [
            ("", inside, null, null, ApiErrorCode.AnnouncementInvalid),
            ("  \n\t ", inside, null, null, ApiErrorCode.AnnouncementInvalid),
            (new string('a', Announcement.MaxTextLength + 1), inside, null, null, ApiErrorCode.AnnouncementInvalid),
            ("Se termină înainte să înceapă", inside, now.AddHours(2), now.AddHours(1), ApiErrorCode.AnnouncementInvalid),
            ("Începe și se termină deodată", inside, now.AddHours(1), now.AddHours(1), ApiErrorCode.AnnouncementInvalid),
            ("A expirat deja", inside, null, now.AddMinutes(-1), ApiErrorCode.AnnouncementInvalid),
            ("În afara festivalului", Geo.Offset(world.Festival.Center, 500, 0), null, null, ApiErrorCode.AnnouncementOutsideFestival),
        ];
        foreach (var (text, position, from, until, code) in refused)
        {
            var response = await PinAsync(admin, text, position, from, until);
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Equal(code, (await ReadAsync<ApiError>(response)).Code);
        }

        // An hour without a time zone could mean two different moments: refused, not guessed.
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        var body =
            "{\"text\":\"Ora fără fus\",\"position\":{\"lat\":" + inside.Lat.ToString("R", invariant) +
            ",\"lng\":" + inside.Lng.ToString("R", invariant) + "},\"visibleUntilUtc\":\"" +
            now.AddHours(3).ToString("yyyy-MM-ddTHH:mm:ss", invariant) + "\"}";
        var ambiguous = await admin.PostAsync("/api/admin/announcements", new StringContent(body, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, ambiguous.StatusCode);
        Assert.Equal(ApiErrorCode.AnnouncementInvalid, (await ReadAsync<ApiError>(ambiguous)).Code);
        Assert.Equal(before, await StoredAsync());

        // The longest text allowed is accepted, on the edge of the range.
        var longest = await PinnedAsync(admin, new string('b', Announcement.MaxTextLength), inside);
        Assert.Equal(Announcement.MaxTextLength, longest.Text.Length);
    }

    [Fact]
    public async Task A_participant_sees_only_the_announcements_shown_at_this_moment_of_the_server_clock()
    {
        using var root = new ServerFactory();
        var clock = new MovableClock();
        var server = root.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(clock)));
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        login.EnsureSuccessStatusCode();
        var admin = WithToken(server, (await ReadAsync<AdminLoginResponse>(login)).Token);
        var player = WithToken(server, (await JoinAsync(server)).Token);
        var point = Middle((await AdminWorldAsync(admin)).Zones.Single(zone => zone.Key == "discovery-stage").Polygon);
        var now = clock.GetUtcNow().UtcDateTime;

        var always = await PinnedAsync(admin, "Mereu aici", point);
        var later = await PinnedAsync(admin, "De la o oră încolo", point, from: now.AddHours(1));
        var ending = await PinnedAsync(admin, "Doar încă o jumătate de oră", point, from: now.AddHours(-1), until: now.AddMinutes(30));

        // The organizer keeps all three; the participant gets the two shown now and when to look again.
        Assert.Equal(3, (await AdminWorldAsync(admin)).Announcements.Count);
        var first = await WorldAsync(player);
        Assert.Equal(new[] { always.Id, ending.Id }, first.Announcements.Select(announcement => announcement.Id));
        Assert.Equal(ending.VisibleUntilUtc, first.NextChangeUtc);

        clock.Advance(TimeSpan.FromMinutes(45));
        var second = await WorldAsync(player);
        Assert.Equal(new[] { always.Id }, second.Announcements.Select(announcement => announcement.Id));
        Assert.Equal(later.VisibleFromUtc, second.NextChangeUtc);

        clock.Advance(TimeSpan.FromMinutes(30));
        var third = await WorldAsync(player);
        Assert.Equal(new[] { always.Id, later.Id }, third.Announcements.Select(announcement => announcement.Id));
        Assert.Null(third.NextChangeUtc);
        Assert.Equal(3, (await AdminWorldAsync(admin)).Announcements.Count);
    }

    [Fact]
    public async Task Removing_an_announcement_takes_it_off_every_map_and_a_second_removal_is_reported()
    {
        var admin = await AdminAsync();
        var player = await PlayerAsync();
        var point = Middle((await AdminWorldAsync(admin)).Zones.Single(zone => zone.Key == "sponsor-corner").Polygon);
        var pinned = await PinnedAsync(admin, "Cafea gratis la stand, 15 minute", point);
        Assert.Contains((await WorldAsync(player)).Announcements, announcement => announcement.Id == pinned.Id);

        var removed = await admin.PostAsJsonAsync("/api/admin/announcements/remove", new RemoveAnnouncementRequest(pinned.Id));
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        Assert.DoesNotContain((await ReadAsync<AdminWorldResponse>(removed)).Announcements, announcement => announcement.Id == pinned.Id);
        Assert.DoesNotContain((await WorldAsync(player)).Announcements, announcement => announcement.Id == pinned.Id);

        var again = await admin.PostAsJsonAsync("/api/admin/announcements/remove", new RemoveAnnouncementRequest(pinned.Id));
        Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
        Assert.Equal(ApiErrorCode.AnnouncementNotFound, (await ReadAsync<ApiError>(again)).Code);
    }

    [Theory]
    [InlineData("/api/admin/announcements", """{"text":"Salut","position":{"lat":44.4268,"lng":26.1025}}""")]
    [InlineData("/api/admin/announcements/remove", """{"announcementId":"00000000-0000-0000-0000-000000000001"}""")]
    public async Task Only_the_organizer_can_pin_or_remove_an_announcement(string path, string body)
    {
        var player = await PlayerAsync();
        StringContent Content() => new(body, Encoding.UTF8, "application/json");
        var before = await InDatabaseAsync(factory, db => db.Announcements.CountAsync());

        var anonymous = await factory.CreateClient().PostAsync(path, Content());
        var participant = await player.PostAsync(path, Content());

        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, participant.StatusCode);
        Assert.Equal(before, await InDatabaseAsync(factory, db => db.Announcements.CountAsync()));
    }

    [Fact]
    public async Task A_new_announcement_is_announced_to_connected_participants()
    {
        var admin = await AdminAsync();
        var session = await factory.JoinAsync();
        var point = Middle((await AdminWorldAsync(admin)).Zones.Single(zone => zone.Key == "prize-point").Polygon);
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

        await PinnedAsync(admin, "Premiile se ridică aici", point);

        await noticed.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task The_database_refuses_an_announcement_that_is_empty_too_long_or_ends_before_it_starts()
    {
        Task<int> AddAsync(string text, DateTime? from = null, DateTime? until = null) => InDatabaseAsync(factory, async db =>
        {
            db.Announcements.Add(new Announcement
            {
                Id = Guid.NewGuid(),
                FestivalId = FestivalSeed.FestivalId,
                Text = text,
                Lat = 44.4268,
                Lng = 26.1025,
                VisibleFromUtc = from,
                VisibleUntilUtc = until,
                CreatedUtc = DateTime.UtcNow,
            });
            return await db.SaveChangesAsync();
        });
        var now = DateTime.UtcNow;

        await Assert.ThrowsAsync<DbUpdateException>(() => AddAsync(""));
        await Assert.ThrowsAsync<DbUpdateException>(() => AddAsync(new string('c', Announcement.MaxTextLength + 1)));
        var backwards = await Assert.ThrowsAsync<DbUpdateException>(() => AddAsync("Invers", now.AddHours(2), now.AddHours(1)));
        Assert.IsType<SqliteException>(backwards.InnerException);
        Assert.Equal(1, await AddAsync("În regulă", now, now.AddHours(1)));
    }
}
