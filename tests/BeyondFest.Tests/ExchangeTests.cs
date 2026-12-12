using System.Net;
using System.Net.Http.Json;
using System.Text;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// Exchanging tokens for prizes at the organizer's stand: the server computes the total, tokens on
/// hold cannot be spent twice, the stock never goes below zero, a code works once, giving up
/// releases everything, and the code is seen only by its owner and by the stand.
/// </summary>
public sealed class ExchangeTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private static readonly Guid FestivalId = FestivalSeed.FestivalId;

    private static int _offerCounter;

    // ---------------------------------------------------------------- helpers

    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> work)
    {
        using var scope = server.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static Task GiveTokensAsync(ServerFactory server, Guid playerId, int tokens) => InDatabaseAsync(server, async db =>
    {
        Rewards.AddTokens(db, FestivalId, playerId, tokens, claimId: null, DateTime.UtcNow);
        return await db.SaveChangesAsync();
    });

    /// <summary>Gives the player one object of the catalog, as a chest would, and returns its id.</summary>
    private static Task<Guid> GiveObjectAsync(ServerFactory server, Guid playerId, string prizeKey) => InDatabaseAsync(server, async db =>
    {
        Assert.True(await Rewards.TryGrantPrizeAsync(
            db, FestivalId, playerId, Catalog.FindPrize(prizeKey)!, claimId: null, DateTime.UtcNow, default));
        return await db.PrizeGrants.Where(grant => grant.PlayerId == playerId && grant.PrizeKey == prizeKey)
            .Select(grant => grant.Id).SingleAsync();
    });

    private static async Task<(HttpClient Client, Guid Id)> PlayerAsync(ServerFactory server, int tokens = 0)
    {
        var join = await server.JoinAsync();
        if (tokens > 0)
        {
            await GiveTokensAsync(server, join.Player.Id, tokens);
        }

        return (server.CreateClientWithToken(join.Token), join.Player.Id);
    }

    private static async Task<HttpClient> AdminAsync(ServerFactory server) =>
        server.CreateClientWithToken(await server.AdminTokenAsync());

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;
    }

    private static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, ApiErrorCode code)
    {
        Assert.Equal(status, response.StatusCode);
        var error = await response.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json);
        Assert.Equal(code, error!.Code);
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
    }

    /// <summary>A new offer of the ladder, with a name no other test uses.</summary>
    private static async Task<AdminOfferView> OfferAsync(HttpClient admin, int cost, int stock, bool active = true, string? picture = "cap")
    {
        var name = $"Premiu de test {Interlocked.Increment(ref _offerCounter)}";
        var ladder = await ReadAsync<AdminExchangeResponse>(await admin.PostAsJsonAsync(
            "/api/admin/exchange/offers", new SaveOfferRequest(name, cost, stock, active, 500, picture)));
        return ladder.Offers.Single(offer => offer.Name == name);
    }

    private static async Task<AdminOfferView> OfferNowAsync(HttpClient admin, Guid offerId) =>
        (await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!
            .Offers.Single(offer => offer.Id == offerId);

    private static Task<HttpResponseMessage> CreateAsync(HttpClient player, IEnumerable<(Guid OfferId, int Quantity)> offers, params Guid[] objects) =>
        player.PostAsJsonAsync("/api/exchange", new CreateExchangeRequest(
            offers.Select(pick => new ExchangeOfferPick(pick.OfferId, pick.Quantity)).ToList(), objects));

    private static Task<HttpResponseMessage> CreateAsync(HttpClient player, Guid offerId, int quantity, params Guid[] objects) =>
        CreateAsync(player, [(offerId, quantity)], objects);

    private static async Task<ExchangeResponse> StateAsync(HttpClient player) =>
        (await player.GetFromJsonAsync<ExchangeResponse>("/api/exchange", ServerFactory.Json))!;

    private static Task<HttpResponseMessage> ConfirmAsync(HttpClient admin, Guid exchangeId) =>
        admin.PostAsJsonAsync("/api/admin/exchange/confirm", new ExchangeDecisionRequest(exchangeId));

    private static Task<HttpResponseMessage> RejectAsync(HttpClient admin, Guid exchangeId) =>
        admin.PostAsJsonAsync("/api/admin/exchange/reject", new ExchangeDecisionRequest(exchangeId));

    private static Task<HttpResponseMessage> CancelAsync(HttpClient player, Guid exchangeId) =>
        player.PostAsJsonAsync("/api/exchange/cancel", new ExchangeDecisionRequest(exchangeId));

    private static Task<HttpResponseMessage> LookupAsync(HttpClient admin, string code) =>
        admin.PostAsJsonAsync("/api/admin/exchange/lookup", new ExchangeLookupRequest(code));

    private static StringContent Raw(string json) => new(json, Encoding.UTF8, "application/json");

    // ---------------------------------------------------------------- the ladder

    [Fact]
    public async Task The_demo_ladder_is_listed_by_cost_and_every_prize_is_labelled_demo()
    {
        var (player, _) = await PlayerAsync(factory, tokens: 12);

        var state = await StateAsync(player);

        var seeded = state.Offers.Where(offer => !offer.Name.StartsWith("Premiu de test", StringComparison.Ordinal)).ToList();
        Assert.Equal(
            ["Brățară de festival", "Băutură răcoritoare", "Voucher de cafea", "Șapcă de festival", "Tricou de festival"],
            seeded.Select(offer => offer.Name));
        Assert.Equal([10, 20, 30, 50, 100], seeded.Select(offer => offer.CostTokens));
        Assert.All(state.Offers, offer => Assert.True(offer.IsDemo));
        Assert.All(seeded, offer => Assert.Contains(offer.PictureKey, ExchangeRules.PictureKeys));
        Assert.All(seeded, offer => Assert.True(offer.Left > 0));
        Assert.Equal(12, state.FreeTokens);
        Assert.Equal(0, state.HeldTokens);
        Assert.Null(state.Pending);
        Assert.Empty(state.History);
        Assert.Equal(ExchangeRules.MaxQuantity, state.Limits.MaxQuantity);
    }

    [Fact]
    public async Task Restarting_the_seed_does_not_bring_back_or_refill_offers()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var ladder = (await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!;
        Assert.Equal(5, ladder.Offers.Count);
        var removed = ladder.Offers[0];
        (await admin.PostAsJsonAsync("/api/admin/exchange/offers/remove", new OfferRequest(removed.Id))).EnsureSuccessStatusCode();

        await InDatabaseAsync(server, db =>
        {
            ExchangeSeed.Apply(db, FestivalId);
            return Task.FromResult(0);
        });

        ladder = (await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!;
        Assert.Equal(4, ladder.Offers.Count);
        Assert.DoesNotContain(ladder.Offers, offer => offer.Id == removed.Id);
    }

    [Fact]
    public async Task The_organizer_writes_edits_switches_off_and_removes_an_offer()
    {
        var admin = await AdminAsync(factory);
        var (player, _) = await PlayerAsync(factory, tokens: 50);

        // The flag "demo" is the server's: a request cannot make a prize look real.
        var name = $"Premiu de test {Interlocked.Increment(ref _offerCounter)}";
        var ladder = await ReadAsync<AdminExchangeResponse>(await admin.PostAsync("/api/admin/exchange/offers", Raw(
            $$"""{"name":"  {{name}}  ","costTokens":15,"stock":4,"isActive":true,"sortOrder":7,"pictureKey":"tshirt","isDemo":false,"reserved":3,"handedOver":2}""")));
        var offer = ladder.Offers.Single(o => o.Name == name);
        Assert.True(offer.IsDemo);
        Assert.Equal((15, 4, 0, 0, 4, true, 7, "tshirt"), (offer.CostTokens, offer.Stock, offer.Reserved, offer.HandedOver, offer.Left, offer.IsActive, offer.SortOrder, offer.PictureKey));
        Assert.Contains((await StateAsync(player)).Offers, o => o.Id == offer.Id && o.CostTokens == 15 && o.Left == 4);

        // Edited: the participant sees the new cost; the picture can be taken off.
        ladder = await ReadAsync<AdminExchangeResponse>(await admin.PostAsJsonAsync(
            "/api/admin/exchange/offers", new SaveOfferRequest(name + " nou", 18, 6, true, 8, null, offer.Id)));
        var edited = ladder.Offers.Single(o => o.Id == offer.Id);
        Assert.Equal((name + " nou", 18, 6, 8, (string?)null), (edited.Name, edited.CostTokens, edited.Stock, edited.SortOrder, edited.PictureKey));
        Assert.Contains((await StateAsync(player)).Offers, o => o.Id == offer.Id && o.CostTokens == 18 && o.PictureKey is null);

        // Switched off: participants no longer see it and cannot ask for it.
        (await admin.PostAsJsonAsync("/api/admin/exchange/offers", new SaveOfferRequest(name, 18, 6, false, 8, null, offer.Id)))
            .EnsureSuccessStatusCode();
        Assert.DoesNotContain((await StateAsync(player)).Offers, o => o.Id == offer.Id);
        await AssertErrorAsync(await CreateAsync(player, offer.Id, 1), HttpStatusCode.NotFound, ApiErrorCode.OfferNotFound);
        Assert.Contains((await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!.Offers, o => o.Id == offer.Id && !o.IsActive);

        // Removed: gone from both lists; it cannot be edited or removed again.
        ladder = await ReadAsync<AdminExchangeResponse>(await admin.PostAsJsonAsync("/api/admin/exchange/offers/remove", new OfferRequest(offer.Id)));
        Assert.DoesNotContain(ladder.Offers, o => o.Id == offer.Id);
        await AssertErrorAsync(
            await admin.PostAsJsonAsync("/api/admin/exchange/offers/remove", new OfferRequest(offer.Id)),
            HttpStatusCode.NotFound, ApiErrorCode.OfferNotFound);
        await AssertErrorAsync(
            await admin.PostAsJsonAsync("/api/admin/exchange/offers", new SaveOfferRequest(name, 18, 6, true, 8, null, offer.Id)),
            HttpStatusCode.NotFound, ApiErrorCode.OfferNotFound);
        await AssertErrorAsync(await CreateAsync(player, offer.Id, 1), HttpStatusCode.NotFound, ApiErrorCode.OfferNotFound);
    }

    [Theory]
    [InlineData("", 10, 5, 1, null)]
    [InlineData("a", 10, 5, 1, null)]
    [InlineData("Un nume de premiu mult prea lung pentru o ofertă", 10, 5, 1, null)]
    [InlineData("Premiu cu\nrând nou", 10, 5, 1, null)]
    [InlineData("Premiu bun", 0, 5, 1, null)]
    [InlineData("Premiu bun", -4, 5, 1, null)]
    [InlineData("Premiu bun", 10_001, 5, 1, null)]
    [InlineData("Premiu bun", 10, -1, 1, null)]
    [InlineData("Premiu bun", 10, 10_001, 1, null)]
    [InlineData("Premiu bun", 10, 5, -1, null)]
    [InlineData("Premiu bun", 10, 5, 1000, null)]
    [InlineData("Premiu bun", 10, 5, 1, "gold_bar")]
    [InlineData("Premiu bun", 10, 5, 1, "")]
    public async Task An_offer_that_breaks_the_rules_is_refused(string name, int cost, int stock, int order, string? picture)
    {
        var admin = await AdminAsync(factory);
        var before = (await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!.Offers.Count;

        await AssertErrorAsync(
            await admin.PostAsJsonAsync("/api/admin/exchange/offers", new SaveOfferRequest(name, cost, stock, true, order, picture)),
            HttpStatusCode.UnprocessableEntity, ApiErrorCode.OfferInvalid);

        var after = (await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!.Offers;
        Assert.DoesNotContain(after, offer => offer.Name == "Premiu bun");
        Assert.True(after.Count >= before);
    }

    [Fact]
    public async Task The_stock_cannot_be_set_below_what_is_set_aside_or_handed_over()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 2, stock: 5);
        var (waiting, _) = await PlayerAsync(factory, tokens: 10);
        var (served, _) = await PlayerAsync(factory, tokens: 10);
        (await CreateAsync(waiting, offer.Id, 2)).EnsureSuccessStatusCode();
        var done = (await ReadAsync<ExchangeResponse>(await CreateAsync(served, offer.Id, 1))).Pending!;
        (await ConfirmAsync(admin, done.Id)).EnsureSuccessStatusCode();

        await AssertErrorAsync(
            await admin.PostAsJsonAsync("/api/admin/exchange/offers", new SaveOfferRequest(offer.Name, 2, 2, true, 500, "cap", offer.Id)),
            HttpStatusCode.UnprocessableEntity, ApiErrorCode.OfferInvalid);

        var ladder = await ReadAsync<AdminExchangeResponse>(await admin.PostAsJsonAsync(
            "/api/admin/exchange/offers", new SaveOfferRequest(offer.Name, 2, 3, true, 500, "cap", offer.Id)));
        var now = ladder.Offers.Single(o => o.Id == offer.Id);
        Assert.Equal((3, 2, 1, 0), (now.Stock, now.Reserved, now.HandedOver, now.Left));
    }

    // ---------------------------------------------------------------- making an exchange

    [Fact]
    public async Task The_server_computes_the_total_whatever_else_the_request_says()
    {
        var admin = await AdminAsync(factory);
        var cheap = await OfferAsync(admin, cost: 5, stock: 10);
        var dear = await OfferAsync(admin, cost: 7, stock: 10);
        var (player, playerId) = await PlayerAsync(factory, tokens: 100);

        var state = await ReadAsync<ExchangeResponse>(await player.PostAsync("/api/exchange", Raw($$"""
            {
              "offers": [
                { "offerId": "{{dear.Id}}", "quantity": 2, "unitCost": 0, "costTokens": 1, "name": "Gratis", "isDemo": false },
                { "offerId": "{{cheap.Id}}", "quantity": 1, "cost": 0 }
              ],
              "prizeGrantIds": [],
              "totalTokens": 1, "total": 0, "freeTokens": 9999, "status": "Confirmed", "code": "AAAAAA", "playerId": "{{Guid.NewGuid()}}"
            }
            """)));

        var pending = state.Pending!;
        Assert.Equal(19, pending.TotalTokens);
        Assert.Equal(ExchangeStatus.Pending, pending.Status);
        Assert.NotEqual("AAAAAA", pending.Code);
        Assert.Equal(PrizeExchanges.CodeLength, pending.Code.Length);
        Assert.Equal(
            [(cheap.Id, cheap.Name, 1, 5), (dear.Id, dear.Name, 2, 7)],
            pending.Lines.Select(line => (line.OfferId!.Value, line.Name, line.Quantity, line.UnitCost)));
        Assert.All(pending.Lines, line => Assert.True(line.IsDemo));
        Assert.Equal((81, 19), (state.FreeTokens, state.HeldTokens));

        // The hold in the database is the server's total, under this exchange's id, for this player.
        var hold = await InDatabaseAsync(factory, db => db.TokenHolds.SingleAsync(h => h.RedemptionId == pending.Id));
        Assert.Equal((19, playerId), (hold.Amount, hold.PlayerId));
        var exchange = await InDatabaseAsync(factory, db => db.Exchanges.SingleAsync(e => e.Id == pending.Id));
        Assert.Equal((playerId, FestivalId, 19), (exchange.PlayerId, exchange.FestivalId, exchange.TotalTokens));
    }

    [Fact]
    public async Task The_same_offer_twice_in_a_request_is_one_line()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 3, stock: 10);
        var (player, _) = await PlayerAsync(factory, tokens: 20);

        var state = await ReadAsync<ExchangeResponse>(await CreateAsync(player, [(offer.Id, 1), (offer.Id, 2)]));

        var line = Assert.Single(state.Pending!.Lines);
        Assert.Equal((3, 9), (line.Quantity, state.Pending.TotalTokens));
        Assert.Equal(3, (await OfferNowAsync(admin, offer.Id)).Reserved);
    }

    [Fact]
    public async Task A_request_that_cannot_be_an_exchange_is_refused_and_holds_nothing()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 4, stock: 3);
        var (player, _) = await PlayerAsync(factory, tokens: 10);

        await AssertErrorAsync(await CreateAsync(player, []), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ExchangeEmpty);
        await AssertErrorAsync(await CreateAsync(player, offer.Id, 0), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ExchangeInvalid);
        await AssertErrorAsync(await CreateAsync(player, offer.Id, -2), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ExchangeInvalid);
        await AssertErrorAsync(
            await CreateAsync(player, offer.Id, ExchangeRules.MaxQuantity + 1), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ExchangeInvalid);
        await AssertErrorAsync(
            await CreateAsync(player, [(offer.Id, 6), (offer.Id, 6)]), HttpStatusCode.UnprocessableEntity, ApiErrorCode.ExchangeInvalid);
        await AssertErrorAsync(await CreateAsync(player, Guid.NewGuid(), 1), HttpStatusCode.NotFound, ApiErrorCode.OfferNotFound);

        // More pieces than the stock, then more tokens than the player has: refused, nothing set aside.
        await AssertErrorAsync(await CreateAsync(player, offer.Id, 4), HttpStatusCode.Conflict, ApiErrorCode.OfferOutOfStock);
        await AssertErrorAsync(await CreateAsync(player, offer.Id, 3), HttpStatusCode.Conflict, ApiErrorCode.ExchangeNotEnoughTokens);

        // A missing list is a malformed request.
        Assert.Equal(HttpStatusCode.BadRequest, (await player.PostAsync("/api/exchange", Raw("""{"offers":[]}"""))).StatusCode);

        var state = await StateAsync(player);
        Assert.Null(state.Pending);
        Assert.Equal((10, 0), (state.FreeTokens, state.HeldTokens));
        Assert.Equal((0, 3), ((await OfferNowAsync(admin, offer.Id)).Reserved, (await OfferNowAsync(admin, offer.Id)).Left));
    }

    [Fact]
    public async Task One_exchange_waits_at_the_stand_per_participant()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 2, stock: 10);
        var (player, _) = await PlayerAsync(factory, tokens: 20);
        var first = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 1))).Pending!;

        await AssertErrorAsync(await CreateAsync(player, offer.Id, 1), HttpStatusCode.Conflict, ApiErrorCode.ExchangePending);

        var state = await StateAsync(player);
        Assert.Equal((first.Id, first.Code), (state.Pending!.Id, state.Pending.Code));
        Assert.Equal((18, 2), (state.FreeTokens, state.HeldTokens));
        Assert.Equal(1, (await OfferNowAsync(admin, offer.Id)).Reserved);
    }

    [Fact]
    public async Task Tokens_on_hold_cannot_be_spent_twice()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 20, stock: 10);
        var (player, playerId) = await PlayerAsync(factory, tokens: 30);

        // Two exchanges of 20 tokens at the same moment, with 30 free: one goes through.
        var answers = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => CreateAsync(player, offer.Id, 1)));

        Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.OK);
        var refused = Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.Conflict);
        var error = await refused.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json);
        Assert.Contains(error!.Code, new[] { ApiErrorCode.ExchangePending, ApiErrorCode.ExchangeNotEnoughTokens });

        var state = await StateAsync(player);
        Assert.Equal((10, 20), (state.FreeTokens, state.HeldTokens));
        Assert.Equal(1, await InDatabaseAsync(factory, db => db.Exchanges.CountAsync(e => e.PlayerId == playerId)));
        Assert.Equal(20, await InDatabaseAsync(factory, db => db.TokenHolds.Where(h => h.PlayerId == playerId).SumAsync(h => h.Amount)));
        Assert.Equal(1, (await OfferNowAsync(admin, offer.Id)).Reserved);

        // The 20 on hold are not there for anything else either: a duel can stake only the 10 left.
        Assert.False(await InDatabaseAsync(factory, db =>
            Rewards.TryHoldTokensAsync(db, FestivalId, playerId, 11, DateTime.UtcNow, default, duelId: Guid.NewGuid())));
        Assert.True(await InDatabaseAsync(factory, db =>
            Rewards.TryHoldTokensAsync(db, FestivalId, playerId, 10, DateTime.UtcNow, default, duelId: Guid.NewGuid())));

        // Wealth is untouched while the exchange only waits.
        Assert.Equal(30, (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth);
    }

    [Fact]
    public async Task The_stock_never_goes_below_zero_under_simultaneous_exchanges()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 1, stock: 3);
        var players = new List<HttpClient>();
        for (var index = 0; index < 8; index++)
        {
            players.Add((await PlayerAsync(factory, tokens: 5)).Client);
        }

        var answers = await Task.WhenAll(players.Select(player => CreateAsync(player, offer.Id, 1)));

        Assert.Equal(3, answers.Count(answer => answer.StatusCode == HttpStatusCode.OK));
        foreach (var refused in answers.Where(answer => answer.StatusCode != HttpStatusCode.OK))
        {
            await AssertErrorAsync(refused, HttpStatusCode.Conflict, ApiErrorCode.OfferOutOfStock);
        }

        var now = await OfferNowAsync(admin, offer.Id);
        Assert.Equal((3, 3, 0, 0), (now.Stock, now.Reserved, now.HandedOver, now.Left));
        Assert.Equal(3, await InDatabaseAsync(factory, db => db.ExchangeLines.CountAsync(line => line.OfferId == offer.Id)));

        // The ones refused hold nothing.
        var states = await Task.WhenAll(players.Select(StateAsync));
        Assert.Equal(3, states.Count(state => state.Pending is not null && state.HeldTokens == 1));
        Assert.Equal(5, states.Count(state => state.Pending is null && state.HeldTokens == 0 && state.FreeTokens == 5));
    }

    [Fact]
    public async Task A_failed_save_leaves_nothing_on_hold()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var offer = await OfferAsync(admin, cost: 4, stock: 5);
        var (player, playerId) = await PlayerAsync(server, tokens: 20);
        var cap = await GiveObjectAsync(server, playerId, "festival_cap");
        await InDatabaseAsync(server, db => db.Database.ExecuteSqlRawAsync(
            """CREATE TRIGGER fail_lines BEFORE INSERT ON "ExchangeLines" BEGIN SELECT RAISE(ABORT, 'injected failure'); END;"""));

        var failed = await Record.ExceptionAsync(async () =>
            Assert.Equal(HttpStatusCode.InternalServerError, (await CreateAsync(player, offer.Id, 2, cap)).StatusCode));
        Assert.True(failed is null or not Xunit.Sdk.XunitException, failed?.ToString());

        Assert.Equal(0, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.Exchanges.CountAsync()));
        Assert.Equal(0, (await OfferNowAsync(admin, offer.Id)).Reserved);
        Assert.Null((await InDatabaseAsync(server, db => db.PrizeGrants.SingleAsync(grant => grant.Id == cap))).HeldByRedemptionId);
    }

    // ---------------------------------------------------------------- at the stand

    [Fact]
    public async Task The_stand_sees_who_it_is_what_they_chose_and_the_total()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 6, stock: 5, picture: "drink");
        var join = await factory.JoinAsync();
        var player = factory.CreateClientWithToken(join.Token);
        await GiveTokensAsync(factory, join.Player.Id, 30);
        var look = Avatars.Options.Default with { Hair = "curly", Accessory = "cap" };
        (await player.PostAsJsonAsync("/api/avatar", look)).EnsureSuccessStatusCode();
        var voucher = await GiveObjectAsync(factory, join.Player.Id, "coffee_voucher");
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 2, voucher))).Pending!;

        // Typed by hand: lower-case, with a space and a dash.
        var typed = $" {pending.Code[..3].ToLowerInvariant()}-{pending.Code[3..].ToLowerInvariant()} ";
        var view = await ReadAsync<StandExchangeView>(await LookupAsync(admin, typed));

        Assert.Equal((pending.Id, pending.Code, ExchangeStatus.Pending), (view.Id, view.Code, view.Status));
        Assert.Equal((join.Player.Id, join.Player.Nickname, look), (view.PlayerId, view.Nickname, view.Avatar));
        Assert.Equal(12, view.TotalTokens);
        Assert.Null(view.DecidedUtc);
        Assert.Equal(2, view.Lines.Count);
        Assert.Equal((offer.Id, offer.Name, 2, 6, "drink"), (view.Lines[0].OfferId, view.Lines[0].Name, view.Lines[0].Quantity, view.Lines[0].UnitCost, view.Lines[0].PictureKey));
        Assert.Equal((voucher, "Voucher de cafea", 1, 0, "voucher"), (view.Lines[1].PrizeGrantId, view.Lines[1].Name, view.Lines[1].Quantity, view.Lines[1].UnitCost, view.Lines[1].PictureKey));
        Assert.All(view.Lines, line => Assert.True(line.IsDemo));
    }

    [Fact]
    public async Task Confirming_happens_once_under_simultaneous_confirms()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 12, stock: 5);
        var (player, playerId) = await PlayerAsync(factory, tokens: 50);
        var voucher = await GiveObjectAsync(factory, playerId, "coffee_voucher");
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 2, voucher))).Pending!;
        Assert.Equal(24, pending.TotalTokens);

        var answers = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => ConfirmAsync(admin, pending.Id)));

        var confirmed = await ReadAsync<StandExchangeView>(Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.OK));
        Assert.Equal(ExchangeStatus.Confirmed, confirmed.Status);
        Assert.NotNull(confirmed.DecidedUtc);
        foreach (var refused in answers.Where(answer => answer.StatusCode != HttpStatusCode.OK))
        {
            await AssertErrorAsync(refused, HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
        }

        // The tokens left the ledger once, as one negative entry; the hold is gone.
        var entries = await InDatabaseAsync(factory, db => db.InventoryItems.Where(item => item.RedemptionId == pending.Id).ToListAsync());
        var entry = Assert.Single(entries);
        Assert.Equal((-24, playerId), (entry.Value, entry.PlayerId));
        Assert.Equal(0, await InDatabaseAsync(factory, db => db.TokenHolds.CountAsync(hold => hold.PlayerId == playerId)));

        // The object was handed over once and is no longer locked; the pieces moved from set aside to handed over.
        var grant = await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == voucher));
        Assert.NotNull(grant.PickedUpUtc);
        Assert.Null(grant.HeldByRedemptionId);
        var now = await OfferNowAsync(admin, offer.Id);
        Assert.Equal((0, 2, 3), (now.Reserved, now.HandedOver, now.Left));

        // Wealth is still the sum of the ledger, and the spent tokens left it.
        var inventory = (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;
        Assert.Equal(26, inventory.Wealth);
        Assert.Equal(inventory.Items.Sum(item => item.Value), inventory.Wealth);
        var spent = Assert.Single(inventory.Items, item => item.Source == TokenSource.Exchange);
        Assert.Equal(-24, spent.Value);
        Assert.True(Assert.Single(inventory.Prizes).PickedUp);
        var board = (await player.GetFromJsonAsync<LeaderboardResponse>("/api/leaderboard", ServerFactory.Json))!;
        Assert.Equal(26, board.Me!.Wealth);

        // The participant's screen: nothing waits, the exchange is in the history as handed over.
        var state = await StateAsync(player);
        Assert.Null(state.Pending);
        Assert.Equal((26, 0), (state.FreeTokens, state.HeldTokens));
        Assert.Equal((pending.Id, ExchangeStatus.Confirmed), (state.History[0].Id, state.History[0].Status));
        Assert.Empty(state.Prizes);

        // A later confirm, a reject and a cancel change nothing.
        await AssertErrorAsync(await ConfirmAsync(admin, pending.Id), HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
        await AssertErrorAsync(await RejectAsync(admin, pending.Id), HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
        await AssertErrorAsync(await CancelAsync(player, pending.Id), HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
        Assert.Equal(26, (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth);
        Assert.Equal((0, 2), ((await OfferNowAsync(admin, offer.Id)).Reserved, (await OfferNowAsync(admin, offer.Id)).HandedOver));
    }

    [Fact]
    public async Task An_exchange_of_objects_only_takes_no_tokens()
    {
        var admin = await AdminAsync(factory);
        var (player, playerId) = await PlayerAsync(factory, tokens: 9);
        var wristband = await GiveObjectAsync(factory, playerId, "festival_wristband");

        var state = await ReadAsync<ExchangeResponse>(await CreateAsync(player, [], wristband));

        var pending = state.Pending!;
        Assert.Equal((0, 9, 0), (pending.TotalTokens, state.FreeTokens, state.HeldTokens));
        Assert.True(Assert.Single(state.Prizes).OnHold);
        Assert.Equal(0, await InDatabaseAsync(factory, db => db.TokenHolds.CountAsync(hold => hold.PlayerId == playerId)));

        (await ConfirmAsync(admin, pending.Id)).EnsureSuccessStatusCode();

        Assert.Equal(0, await InDatabaseAsync(factory, db => db.InventoryItems.CountAsync(item => item.RedemptionId == pending.Id)));
        Assert.NotNull((await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == wristband))).PickedUpUtc);
        var inventory = (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;
        Assert.Equal(9, inventory.Wealth);
        Assert.True(Assert.Single(inventory.Prizes).PickedUp);
    }

    [Fact]
    public async Task Giving_up_releases_the_tokens_the_stock_and_the_objects()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 15, stock: 4);
        var (player, playerId) = await PlayerAsync(factory, tokens: 40);
        var cap = await GiveObjectAsync(factory, playerId, "festival_cap");
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 2, cap))).Pending!;
        Assert.Equal((2, 2), ((await OfferNowAsync(admin, offer.Id)).Reserved, (await OfferNowAsync(admin, offer.Id)).Left));

        var state = await ReadAsync<ExchangeResponse>(await CancelAsync(player, pending.Id));

        Assert.Null(state.Pending);
        Assert.Equal((40, 0), (state.FreeTokens, state.HeldTokens));
        Assert.Equal((pending.Id, ExchangeStatus.Cancelled), (state.History[0].Id, state.History[0].Status));
        Assert.False(Assert.Single(state.Prizes).OnHold);
        Assert.Equal((0, 0, 4), ((await OfferNowAsync(admin, offer.Id)).Reserved, (await OfferNowAsync(admin, offer.Id)).HandedOver, (await OfferNowAsync(admin, offer.Id)).Left));
        Assert.Equal(0, await InDatabaseAsync(factory, db => db.TokenHolds.CountAsync(hold => hold.PlayerId == playerId)));
        Assert.Null((await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == cap))).PickedUpUtc);

        // Giving up twice is the same as once; the stand cannot hand over what was given up.
        Assert.Equal(HttpStatusCode.OK, (await CancelAsync(player, pending.Id)).StatusCode);
        Assert.Equal(0, (await OfferNowAsync(admin, offer.Id)).Reserved);
        await AssertErrorAsync(await ConfirmAsync(admin, pending.Id), HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
        Assert.Equal(ExchangeStatus.Cancelled, (await ReadAsync<StandExchangeView>(await LookupAsync(admin, pending.Code))).Status);
        Assert.Equal(40, (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth);

        // Everything is free again: the same tokens, pieces and object make a new exchange, with a new code.
        var again = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 2, cap))).Pending!;
        Assert.NotEqual(pending.Id, again.Id);
        Assert.NotEqual(pending.Code, again.Code);
        Assert.Equal(2, again.Lines.Count);
    }

    [Fact]
    public async Task The_stand_can_refuse_an_exchange_and_everything_is_released()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 8, stock: 2);
        var (player, playerId) = await PlayerAsync(factory, tokens: 20);
        var drink = await GiveObjectAsync(factory, playerId, "soft_drink");
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 2, drink))).Pending!;

        var view = await ReadAsync<StandExchangeView>(await RejectAsync(admin, pending.Id));

        Assert.Equal(ExchangeStatus.Rejected, view.Status);
        var state = await StateAsync(player);
        Assert.Null(state.Pending);
        Assert.Equal((20, 0), (state.FreeTokens, state.HeldTokens));
        Assert.Equal((pending.Id, ExchangeStatus.Rejected), (state.History[0].Id, state.History[0].Status));
        Assert.False(Assert.Single(state.Prizes).OnHold);
        Assert.Equal((0, 0), ((await OfferNowAsync(admin, offer.Id)).Reserved, (await OfferNowAsync(admin, offer.Id)).HandedOver));
        Assert.Equal(20, (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth);

        await AssertErrorAsync(await RejectAsync(admin, pending.Id), HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
        await AssertErrorAsync(await ConfirmAsync(admin, pending.Id), HttpStatusCode.Conflict, ApiErrorCode.ExchangeAlreadyDecided);
    }

    [Fact]
    public async Task Unknown_foreign_and_used_codes_are_answered_plainly()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 3, stock: 5);
        var (player, _) = await PlayerAsync(factory, tokens: 10);

        // A code nobody has, and things that cannot be a code at all.
        foreach (var unknown in new[] { "ZZZZZZ", "", "   ", "ABC", "ABCDEFGH", "AB0O1I", "';--" })
        {
            await AssertErrorAsync(await LookupAsync(admin, unknown), HttpStatusCode.NotFound, ApiErrorCode.ExchangeNotFound);
        }

        // An exchange of another festival: the same answer as a code that does not exist, by code and by id.
        var foreignId = Guid.NewGuid();
        await InDatabaseAsync(factory, async db =>
        {
            var festival = new Festival
            {
                Id = Guid.NewGuid(), Name = "Alt festival", EventCode = "ALT-FEST", TimeZoneId = "Europe/Bucharest",
                StartsUtc = DateTime.UtcNow.AddDays(-1), EndsUtc = DateTime.UtcNow.AddDays(1),
            };
            var stranger = new Player
            {
                Id = Guid.NewGuid(), FestivalId = festival.Id, Nickname = "Strainul", NormalizedNickname = "STRAINUL", CreatedUtc = DateTime.UtcNow,
            };
            db.AddRange(festival, stranger);
            db.Exchanges.Add(new PrizeExchange
            {
                Id = foreignId, FestivalId = festival.Id, PlayerId = stranger.Id, Code = "FRGN22", Status = ExchangeStatus.Pending,
                TotalTokens = 0, CreatedUtc = DateTime.UtcNow,
            });
            return await db.SaveChangesAsync();
        });
        await AssertErrorAsync(await LookupAsync(admin, "FRGN22"), HttpStatusCode.NotFound, ApiErrorCode.ExchangeNotFound);
        await AssertErrorAsync(await ConfirmAsync(admin, foreignId), HttpStatusCode.NotFound, ApiErrorCode.ExchangeNotFound);
        await AssertErrorAsync(await RejectAsync(admin, foreignId), HttpStatusCode.NotFound, ApiErrorCode.ExchangeNotFound);
        Assert.Equal(ExchangeStatus.Pending, (await InDatabaseAsync(factory, db => db.Exchanges.SingleAsync(e => e.Id == foreignId))).Status);
        await AssertErrorAsync(await ConfirmAsync(admin, Guid.NewGuid()), HttpStatusCode.NotFound, ApiErrorCode.ExchangeNotFound);

        // A used code: the stand sees it was handed over, and when; it cannot be used again.
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 1))).Pending!;
        (await ConfirmAsync(admin, pending.Id)).EnsureSuccessStatusCode();

        var used = await ReadAsync<StandExchangeView>(await LookupAsync(admin, pending.Code));
        Assert.Equal(ExchangeStatus.Confirmed, used.Status);
        Assert.NotNull(used.DecidedUtc);
        var again = await ConfirmAsync(admin, pending.Id);
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        var error = (await again.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!;
        Assert.Equal(ApiErrorCode.ExchangeAlreadyDecided, error.Code);
        Assert.Contains("deja folosit", error.Message);
        Assert.Equal(7, (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth);
    }

    // ---------------------------------------------------------------- objects

    [Fact]
    public async Task An_object_staked_in_a_duel_cannot_enter_an_exchange()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 5, stock: 5);
        var (player, playerId) = await PlayerAsync(factory, tokens: 20);
        var cap = await GiveObjectAsync(factory, playerId, "festival_cap");
        Assert.True(await InDatabaseAsync(factory, db => Rewards.TryHoldPrizeAsync(db, playerId, cap, default, duelId: Guid.NewGuid())));
        Assert.True(Assert.Single((await StateAsync(player)).Prizes).OnHold);

        // The whole exchange is refused: no tokens on hold, no piece set aside.
        await AssertErrorAsync(await CreateAsync(player, offer.Id, 1, cap), HttpStatusCode.Conflict, ApiErrorCode.ExchangePrizeUnavailable);

        var state = await StateAsync(player);
        Assert.Null(state.Pending);
        Assert.Equal((20, 0), (state.FreeTokens, state.HeldTokens));
        Assert.Equal(0, (await OfferNowAsync(admin, offer.Id)).Reserved);
        var grant = await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == cap));
        Assert.NotNull(grant.HeldByDuelId);
        Assert.Null(grant.HeldByRedemptionId);
    }

    [Fact]
    public async Task An_object_enters_one_exchange_and_is_handed_over_once()
    {
        var admin = await AdminAsync(factory);
        var (owner, ownerId) = await PlayerAsync(factory);
        var (other, _) = await PlayerAsync(factory);
        var tshirt = await GiveObjectAsync(factory, ownerId, "festival_tshirt");

        // Somebody else's object and an object that does not exist are refused.
        await AssertErrorAsync(await CreateAsync(other, [], tshirt), HttpStatusCode.Conflict, ApiErrorCode.ExchangePrizeUnavailable);
        await AssertErrorAsync(await CreateAsync(owner, [], Guid.NewGuid()), HttpStatusCode.Conflict, ApiErrorCode.ExchangePrizeUnavailable);
        Assert.Null((await StateAsync(other)).Pending);

        // The same object in two exchanges at the same moment: one exchange, one line.
        var answers = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => CreateAsync(owner, [], tshirt, tshirt)));
        var made = await ReadAsync<ExchangeResponse>(Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.OK));
        Assert.All(answers.Where(answer => answer.StatusCode != HttpStatusCode.OK), answer => Assert.Equal(HttpStatusCode.Conflict, answer.StatusCode));
        Assert.Single(made.Pending!.Lines);
        Assert.Equal(1, await InDatabaseAsync(factory, db => db.ExchangeLines.CountAsync(line => line.PrizeGrantId == tshirt)));
        Assert.Equal(made.Pending.Id, (await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == tshirt))).HeldByRedemptionId);

        // While it waits at the stand it cannot be staked in a duel.
        Assert.False(await InDatabaseAsync(factory, db => Rewards.TryHoldPrizeAsync(db, ownerId, tshirt, default, duelId: Guid.NewGuid())));

        // Handed over: it cannot be picked up a second time.
        (await ConfirmAsync(admin, made.Pending.Id)).EnsureSuccessStatusCode();
        var pickedUp = (await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == tshirt))).PickedUpUtc;
        Assert.NotNull(pickedUp);
        await AssertErrorAsync(await CreateAsync(owner, [], tshirt), HttpStatusCode.Conflict, ApiErrorCode.ExchangePrizeUnavailable);
        Assert.Equal(pickedUp, (await InDatabaseAsync(factory, db => db.PrizeGrants.SingleAsync(g => g.Id == tshirt))).PickedUpUtc);
    }

    // ---------------------------------------------------------------- who sees what

    [Fact]
    public async Task The_code_is_seen_only_by_its_owner_and_by_the_stand_that_looks_it_up()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var offer = await OfferAsync(admin, cost: 3, stock: 5);
        var (owner, ownerId) = await PlayerAsync(server, tokens: 10);
        var (other, _) = await PlayerAsync(server, tokens: 10);
        var voucher = await GiveObjectAsync(server, ownerId, "coffee_voucher");
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(owner, offer.Id, 1, voucher))).Pending!;
        var pickupCode = (await InDatabaseAsync(server, db => db.PrizeGrants.SingleAsync(g => g.Id == voucher))).PickupCode;

        async Task AssertHiddenAsync()
        {
            var views = new[]
            {
                await (await other.PostAsJsonAsync("/api/players/inventory", new PlayerInventoryRequest(ownerId))).Content.ReadAsStringAsync(),
                await other.GetStringAsync("/api/leaderboard"),
                await other.GetStringAsync("/api/exchange"),
                await other.GetStringAsync("/api/inventory"),
                await owner.GetStringAsync("/api/inventory"),
                await owner.GetStringAsync("/api/leaderboard"),
                // The organizer's overview has numbers and names, not codes: a code is seen by looking it up.
                await admin.GetStringAsync("/api/admin/exchange"),
            };
            Assert.All(views, json =>
            {
                Assert.DoesNotContain(pending.Code, json, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain("\"code\"", json, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain(pickupCode, json, StringComparison.OrdinalIgnoreCase);
                Assert.DoesNotContain("pickupCode", json, StringComparison.OrdinalIgnoreCase);
            });
        }

        await AssertHiddenAsync();
        Assert.Contains(pending.Code, await owner.GetStringAsync("/api/exchange"));

        // Another participant cannot give up, or even find, somebody else's exchange.
        await AssertErrorAsync(await CancelAsync(other, pending.Id), HttpStatusCode.NotFound, ApiErrorCode.ExchangeNotFound);
        Assert.Equal(pending.Id, (await StateAsync(owner)).Pending!.Id);
        Assert.Null((await StateAsync(other)).Pending);

        (await ConfirmAsync(admin, pending.Id)).EnsureSuccessStatusCode();
        await AssertHiddenAsync();
        Assert.DoesNotContain(pickupCode, await owner.GetStringAsync("/api/exchange"), StringComparison.OrdinalIgnoreCase);
    }

    public static TheoryData<string, string, string?> PlayerRoutes => new()
    {
        { "GET", "/api/exchange", null },
        { "POST", "/api/exchange", """{"offers":[],"prizeGrantIds":[]}""" },
        { "POST", "/api/exchange/cancel", """{"exchangeId":"00000000-0000-0000-0000-000000000001"}""" },
    };

    public static TheoryData<string, string, string?> StandRoutes => new()
    {
        { "GET", "/api/admin/exchange", null },
        { "POST", "/api/admin/exchange/offers", """{"name":"Premiu strecurat","costTokens":1,"stock":1,"isActive":true,"sortOrder":1}""" },
        { "POST", "/api/admin/exchange/offers/remove", """{"offerId":"00000000-0000-0000-0000-000000000001"}""" },
        { "POST", "/api/admin/exchange/lookup", """{"code":"ABCDEF"}""" },
        { "POST", "/api/admin/exchange/confirm", """{"exchangeId":"00000000-0000-0000-0000-000000000001"}""" },
        { "POST", "/api/admin/exchange/reject", """{"exchangeId":"00000000-0000-0000-0000-000000000001"}""" },
    };

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, string method, string route, string? body) =>
        client.SendAsync(new HttpRequestMessage(new HttpMethod(method), route) { Content = body is null ? null : Raw(body) });

    [Theory]
    [MemberData(nameof(PlayerRoutes))]
    public async Task The_participant_routes_need_a_participant(string method, string route, string? body)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(factory.CreateClient(), method, route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(factory.CreateClientWithToken("not-a-token"), method, route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(await AdminAsync(factory), method, route, body)).StatusCode);
    }

    [Theory]
    [MemberData(nameof(StandRoutes))]
    public async Task The_stand_routes_need_the_organizer(string method, string route, string? body)
    {
        var (player, _) = await PlayerAsync(factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(factory.CreateClient(), method, route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(factory.CreateClientWithToken("not-a-token"), method, route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(player, method, route, body)).StatusCode);
        Assert.DoesNotContain(
            (await (await AdminAsync(factory)).GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!.Offers,
            offer => offer.Name == "Premiu strecurat");
    }

    [Fact]
    public async Task A_participant_cannot_confirm_their_own_exchange()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 3, stock: 5);
        var (player, _) = await PlayerAsync(factory, tokens: 10);
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(player, offer.Id, 1))).Pending!;

        Assert.Equal(HttpStatusCode.Forbidden, (await ConfirmAsync(player, pending.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await LookupAsync(player, pending.Code)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await RejectAsync(player, pending.Id)).StatusCode);

        var state = await StateAsync(player);
        Assert.Equal((pending.Id, 7, 3), (state.Pending!.Id, state.FreeTokens, state.HeldTokens));
    }

    // ---------------------------------------------------------------- the organizer's numbers and the notices

    [Fact]
    public async Task The_organizer_sees_how_many_wait_how_many_were_handed_over_and_the_tokens()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var offer = await OfferAsync(admin, cost: 10, stock: 9);
        var served = await server.JoinAsync();
        await GiveTokensAsync(server, served.Player.Id, 100);
        var (waitingOne, _) = await PlayerAsync(server, tokens: 100);
        var (waitingTwo, _) = await PlayerAsync(server, tokens: 100);
        var (gaveUp, _) = await PlayerAsync(server, tokens: 100);
        var done = (await ReadAsync<ExchangeResponse>(await CreateAsync(server.CreateClientWithToken(served.Token), offer.Id, 3))).Pending!;
        (await ConfirmAsync(admin, done.Id)).EnsureSuccessStatusCode();
        (await CreateAsync(waitingOne, offer.Id, 1)).EnsureSuccessStatusCode();
        (await CreateAsync(waitingTwo, offer.Id, 2)).EnsureSuccessStatusCode();
        var dropped = (await ReadAsync<ExchangeResponse>(await CreateAsync(gaveUp, offer.Id, 1))).Pending!;
        (await CancelAsync(gaveUp, dropped.Id)).EnsureSuccessStatusCode();

        var overview = (await admin.GetFromJsonAsync<AdminExchangeResponse>("/api/admin/exchange", ServerFactory.Json))!;

        Assert.Equal(new ExchangeCounters(Waiting: 2, HandedOver: 1, TokensExchanged: 30, TokensWaiting: 30), overview.Counters);
        var handover = Assert.Single(overview.Recent);
        Assert.Equal((done.Id, served.Player.Nickname, 30, 3), (handover.ExchangeId, handover.Nickname, handover.TotalTokens, handover.Pieces));
        var now = overview.Offers.Single(o => o.Id == offer.Id);
        Assert.Equal((9, 3, 3, 3), (now.Stock, now.Reserved, now.HandedOver, now.Left));
        Assert.Equal(ExchangeRules.PictureKeys, overview.PictureKeys);
        Assert.Equal(ExchangeRules.MaxOffers, overview.Rules.MaxOffers);
    }

    [Fact]
    public async Task The_owner_is_told_when_the_stand_decides_and_everybody_when_wealth_changes()
    {
        var admin = await AdminAsync(factory);
        var offer = await OfferAsync(admin, cost: 4, stock: 5);
        var owner = await factory.JoinAsync();
        await GiveTokensAsync(factory, owner.Player.Id, 10);
        var watcher = await factory.JoinAsync();
        var ownerTold = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var watcherTold = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var watcherSawBoard = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var ownerHub = Connect(owner.Token);
        await using var watcherHub = Connect(watcher.Token);
        watcherHub.On("ExchangeChanged", () => watcherTold.TrySetResult());
        watcherHub.On("LeaderboardChanged", () => watcherSawBoard.TrySetResult());
        await ownerHub.StartAsync();
        await watcherHub.StartAsync();
        var pending = (await ReadAsync<ExchangeResponse>(await CreateAsync(factory.CreateClientWithToken(owner.Token), offer.Id, 1))).Pending!;
        ownerHub.On("ExchangeChanged", () => ownerTold.TrySetResult());

        (await ConfirmAsync(admin, pending.Id)).EnsureSuccessStatusCode();

        await ownerTold.Task.WaitAsync(TimeSpan.FromSeconds(10));
        await watcherSawBoard.Task.WaitAsync(TimeSpan.FromSeconds(10));
        await Task.Delay(300);
        Assert.False(watcherTold.Task.IsCompleted);

        HubConnection Connect(string token) => new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .Build();
    }

    [Fact]
    public async Task The_organizer_is_told_about_every_exchange_and_other_participants_about_none()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var offer = await OfferAsync(admin, cost: 4, stock: 9);
        var owner = await server.JoinAsync();
        await GiveTokensAsync(server, owner.Player.Id, 40);
        var ownerClient = server.CreateClientWithToken(owner.Token);
        var watcher = await server.JoinAsync();
        var notices = 0;
        var watcherNotices = 0;
        await using var standHub = Connect(await server.AdminTokenAsync());
        await using var watcherHub = Connect(watcher.Token);
        standHub.On("ExchangeChanged", () => Interlocked.Increment(ref notices));
        watcherHub.On("ExchangeChanged", () => Interlocked.Increment(ref watcherNotices));
        await standHub.StartAsync();
        await watcherHub.StartAsync();

        // Created, then given up by the participant.
        var first = (await ReadAsync<ExchangeResponse>(await CreateAsync(ownerClient, offer.Id, 1))).Pending!;
        await ToldAsync(1);
        (await CancelAsync(ownerClient, first.Id)).EnsureSuccessStatusCode();
        await ToldAsync(2);

        // Created, then handed over at the stand.
        var second = (await ReadAsync<ExchangeResponse>(await CreateAsync(ownerClient, offer.Id, 1))).Pending!;
        await ToldAsync(3);
        (await ConfirmAsync(admin, second.Id)).EnsureSuccessStatusCode();
        await ToldAsync(4);

        // Created, then refused at the stand.
        var third = (await ReadAsync<ExchangeResponse>(await CreateAsync(ownerClient, offer.Id, 1))).Pending!;
        await ToldAsync(5);
        (await RejectAsync(admin, third.Id)).EnsureSuccessStatusCode();
        await ToldAsync(6);

        // A second try decides nothing, so it announces nothing.
        Assert.Equal(HttpStatusCode.Conflict, (await ConfirmAsync(admin, third.Id)).StatusCode);
        await Task.Delay(400);
        Assert.Equal(6, Volatile.Read(ref notices));
        Assert.Equal(0, Volatile.Read(ref watcherNotices));

        async Task ToldAsync(int expected)
        {
            var until = DateTime.UtcNow.AddSeconds(10);
            while (Volatile.Read(ref notices) < expected && DateTime.UtcNow < until)
            {
                await Task.Delay(25);
            }

            Assert.Equal(expected, Volatile.Read(ref notices));
        }

        HubConnection Connect(string token) => new HubConnectionBuilder()
            .WithUrl(new Uri(server.Server.BaseAddress, "/hubs/game"), options =>
            {
                options.HttpMessageHandlerFactory = _ => server.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .Build();
    }
}
