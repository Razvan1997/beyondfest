using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Metrics;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The organizer's "Festivalieri" view: read-only, counted from saved rows, and never wider than
/// the organizer's own festival.
/// </summary>
public sealed class AdminPlayersTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private sealed record Session(HttpClient Http, JoinResponse Join)
    {
        public Guid PlayerId => Join.Player.Id;
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point) => new(point.Lat, point.Lng, 8, false);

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

    private static async Task<AdminPlayersResponse> PlayersAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminPlayersResponse>("/api/admin/players", ServerFactory.Json))!;

    private static Task<HttpResponseMessage> InventoryOfAsync(HttpClient client, Guid playerId) =>
        client.PostAsJsonAsync("/api/admin/players/inventory", new PlayerInventoryRequest(playerId));

    private static async Task<InventoryResponse> OwnInventoryAsync(Session player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;

    private static async Task<SpawnView> PublishAsync(HttpClient admin, string resourceKey, string zoneKey)
    {
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == zoneKey);
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon)));
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    private static async Task ClaimAsync(Session player, SpawnView spawn) =>
        (await player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(spawn.Id, At(spawn.Position)))).EnsureSuccessStatusCode();

    [Fact]
    public async Task Only_the_organizer_reads_the_participants()
    {
        var player = await JoinAsync(factory);
        var anonymous = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Forbidden, (await player.Http.GetAsync("/api/admin/players")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await InventoryOfAsync(player.Http, player.PlayerId)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/admin/players")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await InventoryOfAsync(anonymous, player.PlayerId)).StatusCode);
    }

    [Fact]
    public async Task The_list_counts_what_each_participant_got_and_the_totals_add_up()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var rich = await JoinAsync(isolated);
        var poor = await JoinAsync(isolated);
        var starter = await PublishAsync(admin, "chest_starter", "chill-zone");
        var partner = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");
        var tokens = await PublishAsync(admin, "coin_bundle", "prize-point");
        await ClaimAsync(rich, starter);
        await ClaimAsync(rich, partner);
        await ClaimAsync(rich, tokens);
        await ClaimAsync(poor, tokens);
        var stockBefore = (await AdminWorldAsync(admin)).Prizes.Sum(prize => prize.Stock - prize.Granted);

        var list = await PlayersAsync(admin);

        // Wealth is the participant's own number, read the same way; nothing is stored for the list.
        var richOwn = await OwnInventoryAsync(rich);
        var poorOwn = await OwnInventoryAsync(poor);
        Assert.True(richOwn.Wealth > poorOwn.Wealth && poorOwn.Wealth > 0);
        Assert.Equal([rich.PlayerId, poor.PlayerId], list.Players.Select(row => row.PlayerId));
        Assert.Equal([1, 2], list.Players.Select(row => row.Rank));

        var first = list.Players[0];
        Assert.Equal(rich.Join.Player.Nickname, first.Nickname);
        Assert.Equal(richOwn.Wealth, first.Wealth);
        Assert.Equal(0, first.TokensOnHold);
        Assert.Equal(richOwn.Prizes.Count, first.Prizes);
        Assert.Equal(1, first.Prizes);
        Assert.Equal(0, first.PrizesPickedUp);
        Assert.Equal(3, first.Claims);
        Assert.Equal(2, first.ChestsOpened);
        Assert.Equal(0, first.QuestsCompleted);
        Assert.InRange(first.JoinedUtc, DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddMinutes(1));
        Assert.Equal(DateTimeKind.Utc, first.JoinedUtc.Kind);

        var second = list.Players[1];
        Assert.Equal(poorOwn.Wealth, second.Wealth);
        Assert.Equal(0, second.Prizes);
        Assert.Equal(1, second.Claims);
        Assert.Equal(0, second.ChestsOpened);

        var totals = list.Totals;
        Assert.Equal(2, totals.Participants);
        Assert.Equal(richOwn.Wealth + poorOwn.Wealth, totals.TokensInPlay);
        Assert.Equal(0, totals.TokensOnHold);
        Assert.Equal(4, totals.Claims);
        Assert.Equal(2, totals.ChestsOpened);
        Assert.Equal(0, totals.DemoLocationClaims);
        Assert.Equal(1, totals.PrizesGranted);
        Assert.Equal(stockBefore, totals.PrizesInStock);
        Assert.Equal(0, totals.PrizesPickedUp);
        Assert.Equal(0, totals.HandedOverAtStand);
        Assert.Equal(0, totals.QuestsAccepted);
        Assert.Equal(0, totals.QuestsCompleted);
        Assert.InRange(list.ServerUtc, DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(1));
    }

    [Fact]
    public async Task A_claim_unlocked_with_the_demo_location_is_counted_as_such()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var player = await JoinAsync(isolated);
        var chest = await PublishAsync(admin, "chest_starter", "chill-zone");

        var claimed = await player.Http.PostAsJsonAsync(
            "/api/claims", new ClaimRequest(chest.Id, new PositionSample(chest.Position.Lat, chest.Position.Lng, 5, true)));

        Assert.Equal(HttpStatusCode.OK, claimed.StatusCode);
        var totals = (await PlayersAsync(admin)).Totals;
        Assert.Equal(1, totals.Claims);
        Assert.Equal(1, totals.DemoLocationClaims);
    }

    [Fact]
    public async Task A_finished_quest_shows_in_the_row_and_in_the_totals()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var finisher = await JoinAsync(isolated);
        var onlooker = await JoinAsync(isolated);
        var npc = await PublishAsync(admin, "npc_dj", "discovery-stage");
        var draft = await ReadAsync<QuestDraftView>(
            await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S1")));
        Assert.Empty(draft.Problems);
        var approved = await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id));
        var quest = (await ReadAsync<AdminQuestsResponse>(approved)).Quests.First(q => q.Status == QuestStatus.Published);
        var targets = (await AdminWorldAsync(admin)).Spawns
            .Where(spawn => spawn.QuestId == quest.Id && spawn.Status == SpawnStatus.Published)
            .ToList();

        foreach (var player in new[] { finisher, onlooker })
        {
            var accepted = await player.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(quest.Id, At(npc.Position)));
            Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        }

        foreach (var target in targets)
        {
            await ClaimAsync(finisher, target);
        }

        var list = await PlayersAsync(admin);

        var row = list.Players.Single(r => r.PlayerId == finisher.PlayerId);
        Assert.Equal(1, row.QuestsCompleted);
        Assert.Equal(targets.Count, row.Claims);
        Assert.Equal(0, row.ChestsOpened);
        // The quest's own reward is in the wealth, as in the participant's inventory.
        Assert.Equal((await OwnInventoryAsync(finisher)).Wealth, row.Wealth);
        Assert.Equal(0, list.Players.Single(r => r.PlayerId == onlooker.PlayerId).QuestsCompleted);
        Assert.Equal(2, list.Totals.QuestsAccepted);
        Assert.Equal(1, list.Totals.QuestsCompleted);
    }

    [Fact]
    public async Task A_duel_shows_as_tokens_on_hold_while_it_waits_and_as_a_win_when_it_ends()
    {
        using var isolated = new ServerFactory();
        isolated.Settings["Duels:GetReadySeconds"] = "0";
        isolated.Settings["Duels:PauseSeconds"] = "0";
        var admin = await AdminAsync(isolated);
        var challenger = await JoinAsync(isolated);
        var opponent = await JoinAsync(isolated);
        await ClaimAsync(challenger, await PublishAsync(admin, "chest_starter", "chill-zone"));
        var stake = (await OwnInventoryAsync(challenger)).Wealth;
        Assert.True(stake > 0);

        var sent = await challenger.Http.PostAsJsonAsync(
            "/api/duels/challenge", new ChallengeRequest(opponent.PlayerId, stake, [], 0, []));
        Assert.Equal(HttpStatusCode.OK, sent.StatusCode);
        var duel = await ReadAsync<DuelView>(sent);

        // A challenge nobody answered yet: the stake is set aside, and no duel was played.
        var waiting = await PlayersAsync(admin);
        Assert.Equal(stake, waiting.Players.Single(r => r.PlayerId == challenger.PlayerId).TokensOnHold);
        Assert.Equal(stake, waiting.Totals.TokensOnHold);
        Assert.Equal(0, waiting.Totals.DuelsPlayed);

        Assert.Equal(HttpStatusCode.OK, (await opponent.Http.PostAsJsonAsync("/api/duels/accept", new DuelRequest(duel.Id))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await challenger.Http.PostAsJsonAsync("/api/duels/forfeit", new DuelRequest(duel.Id))).StatusCode);

        var after = await PlayersAsync(admin);
        var winner = after.Players.Single(r => r.PlayerId == opponent.PlayerId);
        var loser = after.Players.Single(r => r.PlayerId == challenger.PlayerId);
        Assert.Equal(1, winner.DuelsWon);
        Assert.Equal(1, winner.Rank);
        Assert.Equal(stake, winner.Wealth);
        Assert.Equal((await OwnInventoryAsync(opponent)).Wealth, winner.Wealth);
        Assert.Equal(0, loser.DuelsWon);
        Assert.Equal(0, loser.Wealth);
        Assert.Equal(0, after.Totals.TokensOnHold);
        Assert.Equal(stake, after.Totals.TokensInPlay);
        Assert.Equal(1, after.Totals.DuelsPlayed);
    }

    [Fact]
    public async Task The_organizer_sees_a_participant_inventory_without_any_pickup_code()
    {
        var admin = await AdminAsync(factory);
        var player = await JoinAsync(factory);
        var partner = await PublishAsync(admin, "chest_sponsor", "sponsor-corner");
        await ClaimAsync(player, partner);
        var own = await OwnInventoryAsync(player);

        var response = await InventoryOfAsync(admin, player.PlayerId);
        var text = await response.Content.ReadAsStringAsync();
        var seen = System.Text.Json.JsonSerializer.Deserialize<PlayerInventoryResponse>(text, ServerFactory.Json)!;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(player.PlayerId, seen.PlayerId);
        Assert.Equal(player.Join.Player.Nickname, seen.Nickname);
        Assert.Equal(own.Wealth, seen.Wealth);
        Assert.Equal(own.Items.Select(item => item.Id), seen.Items.Select(item => item.Id));
        Assert.Equal(own.Prizes.Select(prize => prize.Id), seen.Prizes.Select(prize => prize.Id));
        Assert.Single(seen.Prizes);
        Assert.DoesNotContain("code", text, StringComparison.OrdinalIgnoreCase);

        var unknown = await InventoryOfAsync(admin, Guid.NewGuid());
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal(ApiErrorCode.PlayerNotFound, (await ReadAsync<ApiError>(unknown)).Code);
    }

    [Fact]
    public async Task Participants_of_another_festival_never_appear()
    {
        using var isolated = new ServerFactory();
        var admin = await AdminAsync(isolated);
        var mine = await JoinAsync(isolated);
        var strangerId = Guid.NewGuid();
        using (var scope = isolated.Services.CreateScope())
        {
            // A second festival cannot be made through the API: its rows are written straight to the database.
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var other = new Festival
            {
                Id = Guid.NewGuid(),
                Name = "Alt festival",
                EventCode = "ALT-FEST",
                TimeZoneId = "Europe/Bucharest",
                StartsUtc = DateTime.UtcNow.AddDays(-1),
                EndsUtc = DateTime.UtcNow.AddDays(1),
            };
            db.Festivals.Add(other);
            db.Players.Add(new Player
            {
                Id = strangerId,
                FestivalId = other.Id,
                Nickname = "Strain",
                NormalizedNickname = "STRAIN",
                CreatedUtc = DateTime.UtcNow,
            });
            db.InventoryItems.Add(new InventoryItem
            {
                Id = Guid.NewGuid(),
                FestivalId = other.Id,
                PlayerId = strangerId,
                ItemKey = Catalog.TokenKey,
                Value = 999,
                AcquiredUtc = DateTime.UtcNow,
            });
            await db.SaveChangesAsync();
        }

        var list = await PlayersAsync(admin);

        Assert.Equal([mine.PlayerId], list.Players.Select(row => row.PlayerId));
        Assert.Equal(1, list.Totals.Participants);
        Assert.Equal(0, list.Totals.TokensInPlay);
        Assert.Equal(HttpStatusCode.NotFound, (await InventoryOfAsync(admin, strangerId)).StatusCode);
    }
}
