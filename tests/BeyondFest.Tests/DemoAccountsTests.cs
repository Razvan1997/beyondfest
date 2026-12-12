using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The two prepared accounts of the demo festival: entering as one opens a normal session, the first
/// entry gives its kit exactly once (however many entries arrive at the same moment), the kit comes
/// from the prize stock, and the two can duel each other with it straight away.
/// </summary>
public sealed class DemoAccountsTests
{
    private static ServerFactory NewServer()
    {
        var server = new ServerFactory();
        server.Settings["Duels:GetReadySeconds"] = "0";
        server.Settings["Duels:PauseSeconds"] = "0";
        return server;
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;
    }

    private static async Task<JoinResponse> EnterAsync(ServerFactory server, string account) =>
        await ReadAsync<JoinResponse>(await server.CreateClient().PostAsJsonAsync(
            "/api/join/demo", new DemoJoinRequest(ServerFactory.EventCode, account)));

    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> work)
    {
        using var scope = server.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    [Fact]
    public async Task The_first_entry_creates_the_account_with_its_kit_and_later_entries_only_open_it()
    {
        using var server = NewServer();

        var first = await EnterAsync(server, "ana");
        var inventory = await server.CreateClientWithToken(first.Token).GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json);

        Assert.Equal("Ana_Demo", first.Player.Nickname);
        Assert.NotNull(first.Player.Avatar);
        Assert.Equal(150, inventory!.Wealth);
        // Shown as prepared, never as collected.
        Assert.Equal(TokenSource.Prepared, Assert.Single(inventory.Items).Source);
        Assert.Equal(["coffee_voucher", "festival_tshirt"], inventory.Prizes.Select(prize => prize.PrizeKey).Order());
        Assert.All(inventory.Prizes, prize => Assert.True(prize.IsDemo));

        var again = await EnterAsync(server, "ANA");
        var after = await server.CreateClientWithToken(again.Token).GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json);

        Assert.Equal(first.Player.Id, again.Player.Id);
        Assert.Equal(150, after!.Wealth);
        Assert.Equal(2, after.Prizes.Count);
        // The kit's prizes came out of the stock like any other.
        var granted = await InDatabaseAsync(server, db => db.PrizeStocks.AsNoTracking()
            .SingleAsync(stock => stock.FestivalId == FestivalSeed.FestivalId && stock.PrizeKey == "festival_tshirt"));
        Assert.Equal(1, granted.Granted);
    }

    [Fact]
    public async Task Entries_at_the_same_moment_make_one_account_and_one_kit()
    {
        using var server = NewServer();

        var entries = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => EnterAsync(server, "radu")));

        Assert.Single(entries.Select(entry => entry.Player.Id).Distinct());
        var id = entries[0].Player.Id;
        var (players, rows, prizes) = await InDatabaseAsync(server, async db => (
            await db.Players.CountAsync(player => player.Nickname == "Radu_Demo"),
            await db.InventoryItems.CountAsync(item => item.PlayerId == id),
            await db.PrizeGrants.CountAsync(grant => grant.PlayerId == id)));
        Assert.Equal(1, players);
        Assert.Equal(1, rows);
        Assert.Equal(2, prizes);
    }

    [Fact]
    public async Task Only_in_the_demo_festival_and_only_the_prepared_accounts()
    {
        using var server = NewServer();
        var client = server.CreateClient();

        var listed = await ReadAsync<List<DemoAccountView>>(await client.PostAsJsonAsync("/api/demo-accounts", new DemoAccountsRequest(" bf-demo ")));
        var elsewhere = await ReadAsync<List<DemoAccountView>>(await client.PostAsJsonAsync("/api/demo-accounts", new DemoAccountsRequest("ALT-FEST")));
        var wrongFestival = await client.PostAsJsonAsync("/api/join/demo", new DemoJoinRequest("ALT-FEST", "ana"));
        var wrongAccount = await client.PostAsJsonAsync("/api/join/demo", new DemoJoinRequest(ServerFactory.EventCode, "maria"));

        Assert.Equal(["Ana_Demo", "Radu_Demo"], listed!.Select(account => account.Nickname));
        Assert.Equal(150, listed[0].Tokens);
        Assert.Equal(2, listed[0].Prizes.Count);
        Assert.Empty(elsewhere!);
        Assert.Equal(HttpStatusCode.NotFound, wrongFestival.StatusCode);
        Assert.Equal(ApiErrorCode.EventNotFound, (await wrongFestival.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Code);
        Assert.Equal(HttpStatusCode.NotFound, wrongAccount.StatusCode);
        Assert.Equal(ApiErrorCode.UnknownResource, (await wrongAccount.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Code);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.Players.CountAsync(player => player.Nickname == "Ana_Demo")));
    }

    [Fact]
    public async Task Nobody_can_take_a_demo_nickname_with_the_normal_join()
    {
        using var server = NewServer();

        var taken = await server.CreateClient().PostAsJsonAsync("/api/join", new JoinRequest(ServerFactory.EventCode, "ana_demo"));

        Assert.Equal(HttpStatusCode.Conflict, taken.StatusCode);
        Assert.Equal(ApiErrorCode.NicknameTaken, (await taken.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Code);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.Players.CountAsync()));
    }

    private static async Task<SpawnView> PublishAsync(ServerFactory server, HttpClient admin, string resourceKey, string zoneKey)
    {
        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        var polygon = world.Zones.Single(zone => zone.Key == zoneKey).Polygon;
        var middle = new LatLng(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));
        var spawn = await ReadAsync<SpawnView>(await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, middle)));
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    [Fact]
    public async Task A_kit_prize_does_not_keep_the_same_prize_from_a_chest()
    {
        using var server = NewServer();
        var admin = server.CreateClientWithToken(await server.AdminTokenAsync());
        var ana = await EnterAsync(server, "ana");
        var partner = await PublishAsync(server, admin, "chest_sponsor", "sponsor-corner");
        var http = server.CreateClientWithToken(ana.Token);

        var claimed = await http.PostAsJsonAsync("/api/claims", new ClaimRequest(partner.Id, new PositionSample(partner.Position.Lat, partner.Position.Lng, 5, false)));

        Assert.Equal(HttpStatusCode.OK, claimed.StatusCode);
        var inventory = (await http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;
        // The kit's voucher and the partner chest's voucher.
        Assert.Equal(2, inventory.Prizes.Count(prize => prize.PrizeKey == "coffee_voucher"));
    }

    [Fact]
    public async Task The_organizer_resets_the_demo_accounts_to_fresh_kits_and_the_used_ones_step_aside()
    {
        using var server = NewServer();
        var admin = server.CreateClientWithToken(await server.AdminTokenAsync());
        var used = await EnterAsync(server, "ana");
        var chest = await PublishAsync(server, admin, "chest_starter", "chill-zone");
        await server.CreateClientWithToken(used.Token)
            .PostAsJsonAsync("/api/claims", new ClaimRequest(chest.Id, new PositionSample(chest.Position.Lat, chest.Position.Lng, 5, false)));

        var player = await EnterAsync(server, "radu");
        var refused = await server.CreateClientWithToken(player.Token).PostAsync("/api/admin/demo-accounts/reset", null);
        var reset = await ReadAsync<DemoAccountsResetResponse>(await admin.PostAsync("/api/admin/demo-accounts/reset", null));

        Assert.Contains(refused.StatusCode, new[] { HttpStatusCode.Unauthorized, HttpStatusCode.Forbidden });
        Assert.Equal(2, reset.SetAside);
        var fresh = await EnterAsync(server, "ana");
        Assert.NotEqual(used.Player.Id, fresh.Player.Id);
        Assert.Equal(150, (await server.CreateClientWithToken(fresh.Token).GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth);
        // The used account keeps what it holds, under another name; nothing was deleted.
        var old = (await server.CreateClientWithToken(used.Token).GetFromJsonAsync<PlayerProfile>("/api/me", ServerFactory.Json))!;
        Assert.Equal("Ana_Demo-r1", old.Nickname);
        Assert.True((await server.CreateClientWithToken(used.Token).GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth > 150);

        var again = await ReadAsync<DemoAccountsResetResponse>(await admin.PostAsync("/api/admin/demo-accounts/reset", null));
        Assert.Equal(2, again.SetAside);
        Assert.Equal(1, await InDatabaseAsync(server, db => db.Players.CountAsync(p => p.Nickname == "Ana_Demo-r2")));
    }

    [Theory]
    [InlineData("Ana.Demo")]
    [InlineData("ana-demo2")]
    [InlineData("AnaDemo")]
    [InlineData("Radu_Demo-r1")]
    public async Task A_lookalike_of_a_demo_nickname_is_refused(string nickname)
    {
        using var server = NewServer();

        var taken = await server.CreateClient().PostAsJsonAsync("/api/join", new JoinRequest(ServerFactory.EventCode, nickname));

        Assert.Equal(HttpStatusCode.Conflict, taken.StatusCode);
        Assert.Equal(ApiErrorCode.NicknameTaken, (await taken.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Code);
    }

    [Fact]
    public async Task A_name_that_only_starts_like_one_is_free()
    {
        using var server = NewServer();

        var joined = await server.CreateClient().PostAsJsonAsync("/api/join", new JoinRequest(ServerFactory.EventCode, "Ana"));

        Assert.Equal(HttpStatusCode.OK, joined.StatusCode);
    }

    [Fact]
    public async Task Ana_challenges_Radu_with_what_they_hold_and_Radu_accepts()
    {
        using var server = NewServer();
        var ana = await EnterAsync(server, "ana");
        var radu = await EnterAsync(server, "radu");
        var anaHttp = server.CreateClientWithToken(ana.Token);
        var raduHttp = server.CreateClientWithToken(radu.Token);

        var options = await ReadAsync<DuelOptionsResponse>(await anaHttp.PostAsJsonAsync("/api/duels/options", new DuelOptionsRequest(radu.Player.Id)));

        Assert.Null(options.Blocked);
        Assert.Equal(150, options.Mine.FreeTokens);
        Assert.Equal(2, options.Mine.Objects.Count);
        Assert.Equal(150, options.Theirs.FreeTokens);
        Assert.Equal(2, options.Theirs.Objects.Count);

        var challenge = await ReadAsync<DuelView>(await anaHttp.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(
            radu.Player.Id, 50, [options.Mine.Objects[0].PrizeId], 50, [options.Theirs.Objects[0].PrizeId])));
        var accepted = await ReadAsync<DuelView>(await raduHttp.PostAsJsonAsync("/api/duels/accept", new DuelRequest(challenge.Id)));

        Assert.Equal(challenge.Id, accepted.Id);
        Assert.Equal(DuelStatus.Active, accepted.Status);
        Assert.Equal(50, accepted.Me.Stake.Tokens);
        Assert.Single(accepted.Opponent.Stake.Objects);
    }
}
