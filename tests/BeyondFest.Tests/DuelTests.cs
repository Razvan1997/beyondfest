using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The duel's laws: a stake (tokens and objects) is locked once and never in two places, the loser's
/// stake moves to the winner exactly once, every other ending gives everything back, answers are
/// taken once and in order, and the right option never reaches a player too early.
/// </summary>
public sealed class DuelTests
{
    private sealed record Seat(HttpClient Http, Guid Id, string Nickname);

    /// <summary>A server whose duels start at once and have no pause between questions, so tests do not wait.</summary>
    private static ServerFactory NewServer()
    {
        var server = new ServerFactory();
        server.Settings["Duels:GetReadySeconds"] = "0";
        server.Settings["Duels:PauseSeconds"] = "0";
        return server;
    }

    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> work)
    {
        using var scope = server.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static async Task<Seat> JoinAsync(ServerFactory server)
    {
        var join = await server.JoinAsync();
        return new Seat(server.CreateClientWithToken(join.Token), join.Player.Id, join.Player.Nickname);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;
    }

    private static async Task<ApiErrorCode> CodeAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        Assert.Equal(expected, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Code;
    }

    private static Task GiveTokensAsync(ServerFactory server, Seat player, int tokens) =>
        InDatabaseAsync(server, async db =>
        {
            Rewards.AddTokens(db, FestivalSeed.FestivalId, player.Id, tokens, claimId: null, DateTime.UtcNow);
            return await db.SaveChangesAsync();
        });

    private static async Task<Guid> GiveObjectAsync(ServerFactory server, Seat player, string prizeKey = "festival_cap")
    {
        var id = Guid.NewGuid();
        await InDatabaseAsync(server, async db =>
        {
            db.PrizeGrants.Add(new PrizeGrant
            {
                Id = id,
                FestivalId = FestivalSeed.FestivalId,
                PlayerId = player.Id,
                PrizeKey = prizeKey,
                PickupCode = id.ToString("N")[..12],
                GrantedUtc = DateTime.UtcNow,
            });
            return await db.SaveChangesAsync();
        });
        return id;
    }

    private static Task<HttpResponseMessage> ChallengeAsync(
        Seat from, Seat to, int myTokens = 0, int theirTokens = 0, Guid[]? mine = null, Guid[]? theirs = null) =>
        from.Http.PostAsJsonAsync(
            "/api/duels/challenge", new ChallengeRequest(to.Id, myTokens, mine ?? [], theirTokens, theirs ?? []));

    private static Task<HttpResponseMessage> PostAsync(Seat player, string action, Guid duelId) =>
        player.Http.PostAsJsonAsync($"/api/duels/{action}", new DuelRequest(duelId));

    private static Task<HttpResponseMessage> AnswerAsync(Seat player, Guid duelId, int questionIndex, int optionIndex) =>
        player.Http.PostAsJsonAsync("/api/duels/answer", new DuelAnswerRequest(duelId, questionIndex, optionIndex));

    /// <summary>A challenges B and B accepts.</summary>
    private static async Task<DuelView> StartAsync(
        Seat a, Seat b, int myTokens = 0, int theirTokens = 0, Guid[]? mine = null, Guid[]? theirs = null)
    {
        var sent = await ReadAsync<DuelView>(await ChallengeAsync(a, b, myTokens, theirTokens, mine, theirs));
        return await ReadAsync<DuelView>(await PostAsync(b, "accept", sent.Id));
    }

    private static async Task<DuelView?> CurrentAsync(Seat player) =>
        (await player.Http.GetFromJsonAsync<CurrentDuelResponse>("/api/duels/current", ServerFactory.Json))!.Duel;

    private static async Task<InventoryResponse> InventoryAsync(Seat player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;

    /// <summary>The right option of every question of a duel, in the order they are asked. Only the test reads this.</summary>
    private static Task<int[]> RightOptionsAsync(ServerFactory server, Guid duelId) =>
        InDatabaseAsync(server, async db =>
        {
            var duel = await db.Duels.AsNoTracking().SingleAsync(d => d.Id == duelId);
            var right = await db.QuizQuestions.AsNoTracking().ToDictionaryAsync(q => q.Id, q => q.CorrectIndex);
            return DuelEngine.QuestionIds(duel).Select(id => right[id]).ToArray();
        });

    private static async Task<bool> AnswerRightAsync(Seat player, Guid duelId, int index, int[] right) =>
        (await ReadAsync<DuelAnswerResponse>(await AnswerAsync(player, duelId, index, right[index]))).Correct;

    private static async Task<DuelAnswerResponse> AnswerWrongAsync(Seat player, Guid duelId, int index, int[] right) =>
        await ReadAsync<DuelAnswerResponse>(await AnswerAsync(player, duelId, index, (right[index] + 1) % 4));

    private static Task<int> HeldTokensAsync(ServerFactory server, Seat player) =>
        InDatabaseAsync(server, db => db.TokenHolds.Where(hold => hold.PlayerId == player.Id).SumAsync(hold => hold.Amount));

    private static Task<PrizeGrant> ObjectAsync(ServerFactory server, Guid prizeId) =>
        InDatabaseAsync(server, db => db.PrizeGrants.AsNoTracking().SingleAsync(grant => grant.Id == prizeId));

    /// <summary>Leaves only this many questions active, so a duel can run out of questions.</summary>
    private static Task KeepQuestionsAsync(ServerFactory server, int count) =>
        InDatabaseAsync(server, async db =>
        {
            var keep = await db.QuizQuestions.OrderBy(q => q.CreatedUtc).Select(q => q.Id).Take(count).ToListAsync();
            return await db.QuizQuestions.Where(q => !keep.Contains(q.Id))
                .ExecuteUpdateAsync(update => update.SetProperty(q => q.IsActive, false));
        });

    /// <summary>Makes the clock of a player's current question look as if it had started earlier.</summary>
    private static Task RewindClockAsync(ServerFactory server, Guid duelId, Seat player, double seconds) =>
        InDatabaseAsync(server, async db =>
        {
            var seat = await db.DuelSeats.SingleAsync(s => s.DuelId == duelId && s.PlayerId == player.Id);
            seat.ClockUtc = seat.ClockUtc!.Value.AddSeconds(-seconds);
            return await db.SaveChangesAsync();
        });

    [Fact]
    public async Task A_challenge_locks_the_challengers_stake_once_even_when_two_are_sent_together()
    {
        using var server = NewServer();
        var (a, b, c) = (await JoinAsync(server), await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 10);
        var cap = await GiveObjectAsync(server, a);

        // The same 10 tokens and the same cap, offered to two participants at the same moment.
        var responses = await Task.WhenAll(
            ChallengeAsync(a, b, myTokens: 10, mine: [cap]),
            ChallengeAsync(a, c, myTokens: 10, mine: [cap]));

        var sent = Assert.Single(responses, response => response.StatusCode == HttpStatusCode.OK);
        var refused = Assert.Single(responses, response => response.StatusCode != HttpStatusCode.OK);
        Assert.Equal(ApiErrorCode.AlreadyInDuel, await CodeAsync(refused, HttpStatusCode.Conflict));

        var duel = await ReadAsync<DuelView>(sent);
        Assert.Equal(DuelStatus.Pending, duel.Status);
        Assert.Equal(10, await HeldTokensAsync(server, a));
        Assert.Equal(1, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));
        Assert.Equal(1, await InDatabaseAsync(server, db => db.Duels.CountAsync()));
        Assert.Equal(duel.Id, (await ObjectAsync(server, cap)).HeldByDuelId);

        // Wealth did not change; what is free did.
        var inventory = await InventoryAsync(a);
        Assert.Equal(10, inventory.Wealth);
        Assert.True(Assert.Single(inventory.Prizes).OnHold);
        var options = await ReadAsync<DuelOptionsResponse>(await a.Http.PostAsJsonAsync("/api/duels/options", new DuelOptionsRequest(c.Id)));
        Assert.Equal(ApiErrorCode.AlreadyInDuel, options.Blocked);
        Assert.Equal(0, options.Mine.FreeTokens);
        Assert.Empty(options.Mine.Objects);
    }

    [Fact]
    public async Task One_duel_at_a_time_for_each_player()
    {
        using var server = NewServer();
        var (a, b, c) = (await JoinAsync(server), await JoinAsync(server), await JoinAsync(server));

        var duel = await ReadAsync<DuelView>(await ChallengeAsync(a, b));
        Assert.True(duel.IAmChallenger);
        Assert.Equal(b.Id, duel.Opponent.Player.Id);

        Assert.Equal(ApiErrorCode.AlreadyInDuel, await CodeAsync(await ChallengeAsync(a, c), HttpStatusCode.Conflict));
        Assert.Equal(ApiErrorCode.AlreadyInDuel, await CodeAsync(await ChallengeAsync(b, c), HttpStatusCode.Conflict));
        Assert.Equal(ApiErrorCode.OpponentBusy, await CodeAsync(await ChallengeAsync(c, a), HttpStatusCode.Conflict));
        Assert.Equal(ApiErrorCode.DuelInvalid, await CodeAsync(await ChallengeAsync(c, c), HttpStatusCode.UnprocessableEntity));
        Assert.Equal(
            ApiErrorCode.PlayerNotFound,
            await CodeAsync(
                await c.Http.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(Guid.NewGuid(), 0, [], 0, [])),
                HttpStatusCode.NotFound));

        // The challenged player sees it as theirs to answer; refusing frees both.
        var incoming = (await CurrentAsync(b))!;
        Assert.False(incoming.IAmChallenger);
        Assert.Equal(DuelStatus.Pending, incoming.Status);
        Assert.Equal(DuelStatus.Declined, (await ReadAsync<DuelView>(await PostAsync(b, "decline", duel.Id))).Status);
        Assert.Equal(DuelStatus.Declined, (await ReadAsync<DuelView>(await PostAsync(b, "decline", duel.Id))).Status);
        Assert.Equal(DuelStatus.Pending, (await ReadAsync<DuelView>(await ChallengeAsync(c, a))).Status);
    }

    [Fact]
    public async Task Accepting_locks_both_stakes_or_nothing()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 10);
        await GiveTokensAsync(server, b, 5);
        var wristband = await GiveObjectAsync(server, b, "festival_wristband");

        var duel = await ReadAsync<DuelView>(await ChallengeAsync(a, b, myTokens: 10, theirTokens: 5, theirs: [wristband]));
        Assert.Equal(5, duel.Opponent.Stake.Tokens);
        Assert.Equal("Brățară de festival", Assert.Single(duel.Opponent.Stake.Objects).Name);

        // Nothing of the challenged player is locked before they accept.
        Assert.Equal(0, await HeldTokensAsync(server, b));
        Assert.Null((await ObjectAsync(server, wristband)).HeldByDuelId);

        // Meanwhile the wristband went into an exchange at the stand: the accept is refused and locks nothing.
        var exchange = Guid.NewGuid();
        Assert.True(await InDatabaseAsync(server, db => Rewards.TryHoldPrizeAsync(db, b.Id, wristband, default, redemptionId: exchange)));
        Assert.Equal(ApiErrorCode.StakeUnavailable, await CodeAsync(await PostAsync(b, "accept", duel.Id), HttpStatusCode.Conflict));
        Assert.Equal(0, await HeldTokensAsync(server, b));
        Assert.Equal(DuelStatus.Pending, (await CurrentAsync(b))!.Status);

        // Free again, it can be accepted: both sides are locked. Several accepts at once lock once.
        await InDatabaseAsync(server, db => Rewards.ReleasePrizesAsync(db, default, redemptionId: exchange));
        var accepted = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => PostAsync(b, "accept", duel.Id)));
        var views = new List<DuelView>();
        foreach (var response in accepted)
        {
            views.Add(await ReadAsync<DuelView>(response));
        }

        Assert.All(views, view => Assert.Equal(DuelStatus.Active, view.Status));
        Assert.Equal((await CurrentAsync(a))!.Question!.Text, (await CurrentAsync(b))!.Question!.Text);
        Assert.Equal(10, await HeldTokensAsync(server, a));
        Assert.Equal(5, await HeldTokensAsync(server, b));
        Assert.Equal(2, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));
        Assert.Equal(duel.Id, (await ObjectAsync(server, wristband)).HeldByDuelId);

        // Only the challenged player accepts, and nobody refuses or withdraws a duel that is being played.
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(a, "accept", duel.Id), HttpStatusCode.Conflict));
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(b, "decline", duel.Id), HttpStatusCode.Conflict));
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(a, "cancel", duel.Id), HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task An_accept_and_an_exchange_racing_for_the_same_object_cannot_both_have_it()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, b, 5);
        var cap = await GiveObjectAsync(server, b);
        var duel = await ReadAsync<DuelView>(await ChallengeAsync(a, b, theirTokens: 5, theirs: [cap]));

        var exchange = Guid.NewGuid();
        var accept = PostAsync(b, "accept", duel.Id);
        var taken = InDatabaseAsync(server, db => Rewards.TryHoldPrizeAsync(db, b.Id, cap, default, redemptionId: exchange));
        await Task.WhenAll(accept, taken);

        var held = await ObjectAsync(server, cap);
        if ((await accept).StatusCode == HttpStatusCode.OK)
        {
            Assert.False(await taken);
            Assert.Equal(duel.Id, held.HeldByDuelId);
            Assert.Null(held.HeldByRedemptionId);
            Assert.Equal(5, await HeldTokensAsync(server, b));
        }
        else
        {
            // The exchange got it first: the duel did not start and holds nothing of the player's.
            Assert.True(await taken);
            Assert.Equal(ApiErrorCode.StakeUnavailable, await CodeAsync(await accept, HttpStatusCode.Conflict));
            Assert.Equal(exchange, held.HeldByRedemptionId);
            Assert.Null(held.HeldByDuelId);
            Assert.Equal(0, await HeldTokensAsync(server, b));
        }
    }

    [Fact]
    public async Task Only_free_objects_of_the_right_owner_can_be_staked()
    {
        using var server = NewServer();
        var (a, b, c) = (await JoinAsync(server), await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 3);
        var mine = await GiveObjectAsync(server, a);
        var theirs = await GiveObjectAsync(server, b);
        var somebodyElses = await GiveObjectAsync(server, c);

        async Task RefusedAsync(HttpResponseMessage response) =>
            Assert.Equal(ApiErrorCode.StakeUnavailable, await CodeAsync(response, HttpStatusCode.Conflict));

        // Another participant's object is not mine to stake, and the other side stakes only its own.
        await RefusedAsync(await ChallengeAsync(a, b, mine: [theirs]));
        await RefusedAsync(await ChallengeAsync(a, b, mine: [somebodyElses]));
        await RefusedAsync(await ChallengeAsync(a, b, theirs: [somebodyElses]));
        await RefusedAsync(await ChallengeAsync(a, b, theirs: [mine]));
        await RefusedAsync(await ChallengeAsync(a, b, mine: [Guid.NewGuid()]));

        // More tokens than either has free.
        await RefusedAsync(await ChallengeAsync(a, b, myTokens: 4));
        await RefusedAsync(await ChallengeAsync(a, b, theirTokens: 1));

        // An object that is locked (waiting in an exchange) or already handed over cannot be staked again.
        var exchange = Guid.NewGuid();
        await InDatabaseAsync(server, db => Rewards.TryHoldPrizeAsync(db, a.Id, mine, default, redemptionId: exchange));
        await RefusedAsync(await ChallengeAsync(a, b, mine: [mine]));
        await RefusedAsync(await ChallengeAsync(b, a, theirs: [mine]));
        await InDatabaseAsync(server, db => Rewards.ReleasePrizesAsync(db, default, redemptionId: exchange));
        await InDatabaseAsync(server, db => db.PrizeGrants.Where(grant => grant.Id == theirs)
            .ExecuteUpdateAsync(update => update.SetProperty(grant => grant.PickedUpUtc, (DateTime?)DateTime.UtcNow)));
        await RefusedAsync(await ChallengeAsync(a, b, theirs: [theirs]));

        // Malformed stakes are refused before anything is looked at.
        Assert.Equal(ApiErrorCode.DuelInvalid, await CodeAsync(await ChallengeAsync(a, b, myTokens: -1), HttpStatusCode.UnprocessableEntity));
        Assert.Equal(ApiErrorCode.DuelInvalid, await CodeAsync(await ChallengeAsync(a, b, mine: [mine, mine]), HttpStatusCode.UnprocessableEntity));

        // Every refusal left nothing behind.
        Assert.Equal(0, await InDatabaseAsync(server, db => db.Duels.CountAsync()));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.DuelSeats.CountAsync()));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.PrizeGrants.CountAsync(grant => grant.HeldByDuelId != null)));

        // What can be offered is what is free.
        var options = await ReadAsync<DuelOptionsResponse>(await a.Http.PostAsJsonAsync("/api/duels/options", new DuelOptionsRequest(b.Id)));
        Assert.Null(options.Blocked);
        Assert.Equal(3, options.Mine.FreeTokens);
        Assert.Equal(mine, Assert.Single(options.Mine.Objects).PrizeId);
        Assert.Empty(options.Theirs.Objects);
        Assert.Equal(DuelStatus.Pending, (await ReadAsync<DuelView>(await ChallengeAsync(a, b, myTokens: 3, mine: [mine]))).Status);
    }

    [Fact]
    public async Task Answers_are_taken_once_and_in_order()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        var duel = await StartAsync(a, b);
        var right = await RightOptionsAsync(server, duel.Id);

        // Both players get the same first question.
        var mine = (await CurrentAsync(a))!;
        var theirs = (await CurrentAsync(b))!;
        Assert.Equal(0, mine.Question!.Index);
        Assert.Equal(mine.Question.Text, theirs.Question!.Text);
        Assert.Equal(4, mine.Question.Options.Count);
        Assert.InRange(mine.Question.MsLeft, 1, mine.Question.MsTotal);

        // Not the next one before this one, and not something that is not an option.
        Assert.Equal(ApiErrorCode.QuestionNotOpen, await CodeAsync(await AnswerAsync(a, duel.Id, 1, 0), HttpStatusCode.Conflict));
        Assert.Equal(ApiErrorCode.AnswerInvalid, await CodeAsync(await AnswerAsync(a, duel.Id, 0, 4), HttpStatusCode.UnprocessableEntity));
        Assert.Equal(ApiErrorCode.AnswerInvalid, await CodeAsync(await AnswerAsync(a, duel.Id, 0, -1), HttpStatusCode.UnprocessableEntity));

        // The same answer sent many times at once counts once.
        var wrong = (right[0] + 1) % 4;
        var first = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => AnswerAsync(a, duel.Id, 0, wrong)));
        foreach (var response in first)
        {
            var result = await ReadAsync<DuelAnswerResponse>(response);
            Assert.False(result.Correct);
            Assert.False(result.TimedOut);
        }

        // Changing one's mind afterwards changes nothing: the first answer stands.
        var again = await ReadAsync<DuelAnswerResponse>(await AnswerAsync(a, duel.Id, 0, right[0]));
        Assert.False(again.Correct);
        Assert.Equal(1, again.Duel.Me.Answered);
        Assert.Equal(1, again.Duel.Me.Mistakes);
        Assert.Equal(1, again.Duel.Question!.Index);
        Assert.Equal(1, await InDatabaseAsync(server, db => db.DuelAnswers.CountAsync()));

        // The other player goes at their own pace and sees how far the first one got.
        Assert.True(await AnswerRightAsync(b, duel.Id, 0, right));
        var seenByB = (await CurrentAsync(b))!;
        Assert.Equal(1, seenByB.Opponent.Answered);
        Assert.Equal(1, seenByB.Opponent.Mistakes);
        Assert.Equal(0, seenByB.Me.Mistakes);
    }

    [Fact]
    public async Task The_right_option_is_never_sent_before_both_players_are_done_with_the_question()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));

        var raw = new List<string>
        {
            await (await ChallengeAsync(a, b)).Content.ReadAsStringAsync(),
            await b.Http.GetStringAsync("/api/duels/current"),
        };
        var duel = (await CurrentAsync(b))!;
        raw.Add(await (await PostAsync(b, "accept", duel.Id)).Content.ReadAsStringAsync());
        raw.Add(await a.Http.GetStringAsync("/api/duels/current"));
        raw.Add(await (await a.Http.PostAsJsonAsync("/api/duels/options", new DuelOptionsRequest(b.Id))).Content.ReadAsStringAsync());
        var right = await RightOptionsAsync(server, duel.Id);

        // A answers the first question, right or wrong makes no difference: B has not answered it yet.
        var answered = await AnswerAsync(a, duel.Id, 0, (right[0] + 1) % 4);
        raw.Add(await answered.Content.ReadAsStringAsync());
        raw.Add(await a.Http.GetStringAsync("/api/duels/current"));
        raw.Add(await b.Http.GetStringAsync("/api/duels/current"));
        raw.Add(await (await AnswerAsync(a, duel.Id, 1, right[1])).Content.ReadAsStringAsync());

        foreach (var body in raw)
        {
            Assert.DoesNotContain("correctIndex", body, StringComparison.OrdinalIgnoreCase);
            using var document = JsonDocument.Parse(body);
            var view = document.RootElement.TryGetProperty("duel", out var inner) ? inner : document.RootElement;
            Assert.Equal(JsonValueKind.Object, view.ValueKind);
            if (view.TryGetProperty("review", out var review))
            {
                Assert.Equal(0, review.GetArrayLength());
            }

            // The open question is its text, its options and the clock: nothing else.
            if (view.TryGetProperty("question", out var question) && question.ValueKind == JsonValueKind.Object)
            {
                Assert.Equal(
                    ["index", "msLeft", "msTotal", "options", "text"],
                    question.EnumerateObject().Select(property => property.Name).Order().ToArray());
            }
        }

        // Once B answered the first question too, both may know its right option. Only that one.
        await AnswerRightAsync(b, duel.Id, 0, right);
        foreach (var player in new[] { a, b })
        {
            var review = Assert.Single((await CurrentAsync(player))!.Review);
            Assert.Equal(0, review.Index);
            Assert.Equal(right[0], review.CorrectIndex);
        }

        Assert.Equal((right[0] + 1) % 4, (await CurrentAsync(a))!.Review[0].MyChoice);
        Assert.Equal(right[0], (await CurrentAsync(b))!.Review[0].MyChoice);
    }

    [Fact]
    public async Task Three_mistakes_lose_at_once_and_the_losers_stake_goes_to_the_winner()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 10);
        await GiveTokensAsync(server, b, 8);
        var cap = await GiveObjectAsync(server, a);
        var wristband = await GiveObjectAsync(server, b, "festival_wristband");

        var duel = await StartAsync(a, b, myTokens: 10, theirTokens: 5, mine: [cap], theirs: [wristband]);
        var right = await RightOptionsAsync(server, duel.Id);

        Assert.Equal(1, (await AnswerWrongAsync(b, duel.Id, 0, right)).Duel.Me.Mistakes);
        Assert.True(await AnswerRightAsync(b, duel.Id, 1, right));
        var second = await AnswerWrongAsync(b, duel.Id, 2, right);
        Assert.Equal(DuelStatus.Active, second.Duel.Status);
        Assert.Equal(2, second.Duel.Me.Mistakes);
        Assert.Null(second.Duel.Outcome);

        // The third mistake ends it, although A has not answered anything.
        var last = await AnswerWrongAsync(b, duel.Id, 3, right);
        Assert.Equal(DuelStatus.Finished, last.Duel.Status);
        Assert.Equal(DuelOutcome.Lost, last.Duel.Outcome);
        Assert.True(last.Duel.Me.IsOut);
        Assert.Equal(3, last.Duel.Me.Mistakes);
        Assert.Null(last.Duel.Question);
        Assert.Equal(4, last.Duel.Review.Count);

        var seenByA = (await CurrentAsync(a))!;
        Assert.Equal(DuelOutcome.Won, seenByA.Outcome);
        Assert.Empty(seenByA.Review);

        // Tokens moved through the ledger, once; wealth is still the sum of the entries.
        var winner = await InventoryAsync(a);
        var loser = await InventoryAsync(b);
        Assert.Equal(15, winner.Wealth);
        Assert.Equal(3, loser.Wealth);
        Assert.Equal(winner.Wealth, winner.Items.Sum(item => item.Value));
        Assert.Equal(loser.Wealth, loser.Items.Sum(item => item.Value));
        Assert.Equal(5, Assert.Single(winner.Items, item => item.Source == TokenSource.Duel).Value);
        Assert.Equal(-5, Assert.Single(loser.Items, item => item.Source == TokenSource.Duel).Value);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));

        // The loser's object changed owner; the winner kept theirs. Nothing is locked any more.
        Assert.Empty(loser.Prizes);
        Assert.Equal(2, winner.Prizes.Count);
        Assert.All(winner.Prizes, prize => Assert.False(prize.OnHold));
        Assert.Equal(a.Id, (await ObjectAsync(server, wristband)).PlayerId);
        Assert.Equal(a.Id, (await ObjectAsync(server, cap)).PlayerId);

        // It is over: nothing more is answered, and both are free for another duel.
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await AnswerAsync(a, duel.Id, 0, right[0]), HttpStatusCode.Conflict));
        Assert.False((await AnswerWrongAsync(b, duel.Id, 3, right)).Correct);
        Assert.Equal(DuelStatus.Pending, (await ReadAsync<DuelView>(await ChallengeAsync(b, a))).Status);
    }

    [Fact]
    public async Task The_stake_is_paid_once_when_the_last_answers_arrive_together()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 10);
        await GiveTokensAsync(server, b, 10);
        var cap = await GiveObjectAsync(server, a);
        var wristband = await GiveObjectAsync(server, b, "festival_wristband");

        var duel = await StartAsync(a, b, myTokens: 7, theirTokens: 4, mine: [cap], theirs: [wristband]);
        var right = await RightOptionsAsync(server, duel.Id);
        foreach (var player in new[] { a, b })
        {
            await AnswerWrongAsync(player, duel.Id, 0, right);
            await AnswerWrongAsync(player, duel.Id, 1, right);
        }

        // Both are one mistake away from losing, and both make it at the same moment, many times over.
        var wrong = (right[2] + 1) % 4;
        var responses = await Task.WhenAll(Enumerable.Range(0, 12).Select(index => AnswerAsync(index % 2 == 0 ? a : b, duel.Id, 2, wrong)));
        Assert.All(responses, response => Assert.Contains(response.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));

        var finished = await InDatabaseAsync(server, db => db.Duels.AsNoTracking().SingleAsync(d => d.Id == duel.Id));
        Assert.Equal(DuelStatus.Finished, finished.Status);
        var (winner, loser) = finished.WinnerId == a.Id ? (a, b) : (b, a);
        Assert.Equal(winner.Id, finished.WinnerId);
        var lost = finished.TokensOf(loser.Id);

        // Exactly one player made the third mistake, and the duel paid exactly once.
        var seats = await InDatabaseAsync(server, db => db.DuelSeats.AsNoTracking().Where(seat => seat.DuelId == duel.Id).ToListAsync());
        Assert.Equal(3, seats.Single(seat => seat.PlayerId == loser.Id).Mistakes);
        Assert.Equal(2, seats.Single(seat => seat.PlayerId == winner.Id).Mistakes);
        var entries = await InDatabaseAsync(server, db => db.InventoryItems.AsNoTracking().Where(item => item.DuelId == duel.Id).ToListAsync());
        Assert.Equal(2, entries.Count);
        Assert.Equal(lost, entries.Single(entry => entry.PlayerId == winner.Id).Value);
        Assert.Equal(-lost, entries.Single(entry => entry.PlayerId == loser.Id).Value);
        Assert.Equal(10 + lost, (await InventoryAsync(winner)).Wealth);
        Assert.Equal(10 - lost, (await InventoryAsync(loser)).Wealth);

        // Both objects are the winner's, unlocked; nothing is on hold.
        foreach (var prize in new[] { cap, wristband })
        {
            var held = await ObjectAsync(server, prize);
            Assert.Equal(winner.Id, held.PlayerId);
            Assert.Null(held.HeldByDuelId);
        }

        Assert.Equal(0, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.DuelSeats.CountAsync(seat => seat.IsOpen)));
    }

    [Fact]
    public async Task When_the_questions_run_out_fewer_mistakes_win_and_equal_is_a_draw_that_returns_everything()
    {
        using var server = NewServer();
        await KeepQuestionsAsync(server, 3);
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 10);
        await GiveTokensAsync(server, b, 10);
        var cap = await GiveObjectAsync(server, a);
        var wristband = await GiveObjectAsync(server, b, "festival_wristband");

        // A draw: both get everything right.
        var draw = await StartAsync(a, b, myTokens: 10, theirTokens: 10, mine: [cap], theirs: [wristband]);
        Assert.Equal(3, draw.QuestionCount);
        var right = await RightOptionsAsync(server, draw.Id);
        for (var index = 0; index < 3; index++)
        {
            Assert.True(await AnswerRightAsync(a, draw.Id, index, right));
        }

        // A is through; the duel waits for B, who still has the questions to answer.
        var waiting = (await CurrentAsync(a))!;
        Assert.Equal(DuelStatus.Active, waiting.Status);
        Assert.True(waiting.WaitingForOpponent);
        Assert.Null(waiting.Question);
        for (var index = 0; index < 3; index++)
        {
            Assert.True(await AnswerRightAsync(b, draw.Id, index, right));
        }

        foreach (var player in new[] { a, b })
        {
            var view = (await CurrentAsync(player))!;
            Assert.Equal(DuelStatus.Finished, view.Status);
            Assert.Equal(DuelOutcome.Draw, view.Outcome);
            var inventory = await InventoryAsync(player);
            Assert.Equal(10, inventory.Wealth);
            Assert.False(Assert.Single(inventory.Prizes).OnHold);
            Assert.DoesNotContain(inventory.Items, item => item.Source == TokenSource.Duel);
        }

        Assert.Equal(a.Id, (await ObjectAsync(server, cap)).PlayerId);
        Assert.Equal(b.Id, (await ObjectAsync(server, wristband)).PlayerId);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));

        // Fewer mistakes win: B makes one, A none.
        var second = await StartAsync(b, a, myTokens: 2, theirTokens: 3);
        right = await RightOptionsAsync(server, second.Id);
        await AnswerWrongAsync(b, second.Id, 0, right);
        for (var index = 0; index < 3; index++)
        {
            Assert.True(await AnswerRightAsync(a, second.Id, index, right));
            if (index > 0)
            {
                Assert.True(await AnswerRightAsync(b, second.Id, index, right));
            }
        }

        Assert.Equal(DuelOutcome.Won, (await CurrentAsync(a))!.Outcome);
        Assert.Equal(DuelOutcome.Lost, (await CurrentAsync(b))!.Outcome);
        Assert.Equal(12, (await InventoryAsync(a)).Wealth);
        Assert.Equal(8, (await InventoryAsync(b)).Wealth);
    }

    [Fact]
    public async Task Refusing_withdrawing_and_expiry_give_everything_back()
    {
        using var server = NewServer();
        var (a, b, c) = (await JoinAsync(server), await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 10);
        await GiveTokensAsync(server, b, 10);
        var cap = await GiveObjectAsync(server, a);

        async Task NothingMovedAsync()
        {
            Assert.Equal(0, await InDatabaseAsync(server, db => db.TokenHolds.CountAsync()));
            Assert.Equal(0, await InDatabaseAsync(server, db => db.InventoryItems.CountAsync(item => item.DuelId != null)));
            Assert.Equal(0, await InDatabaseAsync(server, db => db.DuelSeats.CountAsync(seat => seat.IsOpen)));
            var held = await ObjectAsync(server, cap);
            Assert.Equal(a.Id, held.PlayerId);
            Assert.Null(held.HeldByDuelId);
            Assert.Equal(10, (await InventoryAsync(a)).Wealth);
            Assert.Equal(10, (await InventoryAsync(b)).Wealth);
        }

        // Refused by the challenged player. Only they can refuse.
        var refused = await ReadAsync<DuelView>(await ChallengeAsync(a, b, myTokens: 10, theirTokens: 10, mine: [cap]));
        Assert.Equal(10, await HeldTokensAsync(server, a));
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(a, "decline", refused.Id), HttpStatusCode.Conflict));
        Assert.Equal(DuelStatus.Declined, (await ReadAsync<DuelView>(await PostAsync(b, "decline", refused.Id))).Status);
        await NothingMovedAsync();
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(b, "accept", refused.Id), HttpStatusCode.Conflict));

        // Withdrawn by the challenger. Only they can withdraw.
        var withdrawn = await ReadAsync<DuelView>(await ChallengeAsync(a, b, myTokens: 10, theirTokens: 10, mine: [cap]));
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(b, "cancel", withdrawn.Id), HttpStatusCode.Conflict));
        Assert.Equal(DuelStatus.Cancelled, (await ReadAsync<DuelView>(await PostAsync(a, "cancel", withdrawn.Id))).Status);
        Assert.Equal(DuelStatus.Cancelled, (await ReadAsync<DuelView>(await PostAsync(a, "cancel", withdrawn.Id))).Status);
        await NothingMovedAsync();

        // Left unanswered: it expires when anybody looks, and is not accepted afterwards.
        var expired = await ReadAsync<DuelView>(await ChallengeAsync(a, b, myTokens: 10, theirTokens: 10, mine: [cap]));
        Assert.InRange(expired.ExpiresInMs!.Value, 1, 120_000);
        await InDatabaseAsync(server, db => db.Duels.Where(d => d.Id == expired.Id)
            .ExecuteUpdateAsync(update => update.SetProperty(d => d.CreatedUtc, DateTime.UtcNow.AddMinutes(-5))));
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(b, "accept", expired.Id), HttpStatusCode.Conflict));
        Assert.Equal(DuelStatus.Expired, (await CurrentAsync(a))!.Status);
        await NothingMovedAsync();

        // An expired challenge no longer keeps anybody busy.
        Assert.Equal(DuelStatus.Pending, (await ReadAsync<DuelView>(await ChallengeAsync(c, a))).Status);
    }

    [Fact]
    public async Task A_question_left_unanswered_counts_as_a_mistake_and_three_of_them_lose()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 6);
        await GiveTokensAsync(server, b, 6);
        var duel = await StartAsync(a, b, myTokens: 6, theirTokens: 6);
        var right = await RightOptionsAsync(server, duel.Id);

        // B's first question ran out half a minute ago: the answer comes too late, right as it may be.
        await RewindClockAsync(server, duel.Id, b, 30);
        var late = await ReadAsync<DuelAnswerResponse>(await AnswerAsync(b, duel.Id, 0, right[0]));
        Assert.False(late.Correct);
        Assert.True(late.TimedOut);
        Assert.Equal(1, late.Duel.Me.Mistakes);
        Assert.Equal(1, late.Duel.Me.Answered);
        Assert.Equal(1, late.Duel.Question!.Index);

        // B walks away. The other player looking is enough for the server to count the time that passed.
        await RewindClockAsync(server, duel.Id, b, 60);
        var seenByA = (await CurrentAsync(a))!;
        Assert.Equal(DuelStatus.Finished, seenByA.Status);
        Assert.Equal(DuelOutcome.Won, seenByA.Outcome);
        Assert.Equal(3, seenByA.Opponent.Mistakes);
        Assert.True(seenByA.Opponent.IsOut);
        Assert.Equal(12, (await InventoryAsync(a)).Wealth);
        Assert.Equal(0, (await InventoryAsync(b)).Wealth);

        // What B did not answer is shown to them as unanswered.
        var seenByB = (await CurrentAsync(b))!;
        Assert.Equal(DuelOutcome.Lost, seenByB.Outcome);
        Assert.Equal(3, seenByB.Review.Count);
        Assert.All(seenByB.Review, review => Assert.Null(review.MyChoice));
    }

    [Fact]
    public async Task Giving_up_loses_the_duel()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await GiveTokensAsync(server, a, 4);
        var duel = await StartAsync(a, b, myTokens: 4);

        var gaveUp = await ReadAsync<DuelView>(await PostAsync(a, "forfeit", duel.Id));
        Assert.Equal(DuelOutcome.Lost, gaveUp.Outcome);
        Assert.Equal(DuelOutcome.Lost, (await ReadAsync<DuelView>(await PostAsync(a, "forfeit", duel.Id))).Outcome);
        Assert.Equal(DuelOutcome.Won, (await CurrentAsync(b))!.Outcome);
        Assert.Equal(0, (await InventoryAsync(a)).Wealth);
        Assert.Equal(4, (await InventoryAsync(b)).Wealth);
        Assert.Equal(1, await InDatabaseAsync(server, db => db.InventoryItems.CountAsync(item => item.DuelId == duel.Id && item.Value > 0)));

        // A challenge nobody accepted is withdrawn, not given up.
        var pending = await ReadAsync<DuelView>(await ChallengeAsync(a, b));
        Assert.Equal(ApiErrorCode.DuelClosed, await CodeAsync(await PostAsync(a, "forfeit", pending.Id), HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task Somebody_outside_a_duel_cannot_see_or_touch_it()
    {
        using var server = NewServer();
        var (a, b, outsider) = (await JoinAsync(server), await JoinAsync(server), await JoinAsync(server));
        var pending = await ReadAsync<DuelView>(await ChallengeAsync(a, b));

        Assert.Null(await CurrentAsync(outsider));
        foreach (var action in new[] { "accept", "decline", "cancel", "forfeit" })
        {
            Assert.Equal(ApiErrorCode.DuelNotFound, await CodeAsync(await PostAsync(outsider, action, pending.Id), HttpStatusCode.NotFound));
        }

        await ReadAsync<DuelView>(await PostAsync(b, "accept", pending.Id));
        Assert.Equal(ApiErrorCode.DuelNotFound, await CodeAsync(await AnswerAsync(outsider, pending.Id, 0, 0), HttpStatusCode.NotFound));
        Assert.Equal(ApiErrorCode.DuelNotFound, await CodeAsync(await PostAsync(outsider, "forfeit", pending.Id), HttpStatusCode.NotFound));
        Assert.Equal(ApiErrorCode.DuelNotFound, await CodeAsync(await AnswerAsync(a, Guid.NewGuid(), 0, 0), HttpStatusCode.NotFound));
        Assert.Null(await CurrentAsync(outsider));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.DuelAnswers.CountAsync()));
        Assert.Equal(DuelStatus.Active, (await CurrentAsync(a))!.Status);
    }

    [Fact]
    public async Task No_duel_starts_without_enough_active_questions()
    {
        using var server = NewServer();
        var (a, b) = (await JoinAsync(server), await JoinAsync(server));
        await KeepQuestionsAsync(server, DuelSettings.MinQuestions - 1);

        Assert.Equal(ApiErrorCode.NotEnoughQuestions, await CodeAsync(await ChallengeAsync(a, b), HttpStatusCode.Conflict));
        var options = await ReadAsync<DuelOptionsResponse>(await a.Http.PostAsJsonAsync("/api/duels/options", new DuelOptionsRequest(b.Id)));
        Assert.Equal(ApiErrorCode.NotEnoughQuestions, options.Blocked);
        Assert.False(string.IsNullOrWhiteSpace(options.BlockedMessage));
    }

    [Fact]
    public async Task Every_duel_route_needs_a_participant()
    {
        using var server = NewServer();
        var anonymous = server.CreateClient();
        var admin = server.CreateClientWithToken(await server.AdminTokenAsync());
        var body = new DuelRequest(Guid.NewGuid());

        foreach (var (client, expected) in new[] { (anonymous, HttpStatusCode.Unauthorized), (admin, HttpStatusCode.Forbidden) })
        {
            Assert.Equal(expected, (await client.GetAsync("/api/duels/current")).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync("/api/duels/options", new DuelOptionsRequest(Guid.NewGuid()))).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(Guid.NewGuid(), 0, [], 0, []))).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync("/api/duels/answer", new DuelAnswerRequest(Guid.NewGuid(), 0, 0))).StatusCode);
            foreach (var action in new[] { "accept", "decline", "cancel", "forfeit" })
            {
                Assert.Equal(expected, (await client.PostAsJsonAsync($"/api/duels/{action}", body)).StatusCode);
            }
        }
    }

    /// <summary>
    /// Two participants finish the same partner quest (S3), so each holds its voucher. One stakes
    /// the voucher and loses: it changes owner, the duel ends and nothing stays locked.
    /// </summary>
    [Fact]
    public async Task A_quest_prize_won_by_a_holder_of_the_same_quest_prize_changes_owner()
    {
        using var server = NewServer();
        var admin = server.CreateClientWithToken(await server.AdminTokenAsync());
        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        var zone = world.Zones.Single(z => z.Key == "sponsor-corner");
        var middle = new LatLng(zone.Polygon.Average(p => p.Lat), zone.Polygon.Average(p => p.Lng));
        var npc = await ReadAsync<SpawnView>(await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest("npc_barista", middle)));
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        var draft = await ReadAsync<QuestDraftView>(await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S3")));
        var approved = await ReadAsync<AdminQuestsResponse>(await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id)));
        var quest = approved.Quests.First(q => q.Status == QuestStatus.Published);
        var target = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!.Spawns
            .Single(s => s.QuestId == quest.Id && s.Status == SpawnStatus.Published);

        var a = await JoinAsync(server);
        var b = await JoinAsync(server);
        foreach (var player in new[] { a, b })
        {
            (await player.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(
                quest.Id, new PositionSample(npc.Position.Lat, npc.Position.Lng, 8, false)))).EnsureSuccessStatusCode();
            await ReadAsync<ClaimResponse>(await player.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(
                target.Id, new PositionSample(target.Position.Lat, target.Position.Lng, 8, false))));
        }

        var vouchers = await InDatabaseAsync(server, db => db.PrizeGrants.AsNoTracking().Where(g => g.QuestId == quest.Id).ToListAsync());
        Assert.Equal(2, vouchers.Count);
        var staked = vouchers.Single(g => g.PlayerId == a.Id).Id;

        var duel = await StartAsync(a, b, mine: [staked]);
        var right = await RightOptionsAsync(server, duel.Id);
        for (var i = 0; i < 3; i++)
        {
            await AnswerWrongAsync(a, duel.Id, i, right);
        }

        var finished = await InDatabaseAsync(server, db => db.Duels.AsNoTracking().SingleAsync(d => d.Id == duel.Id));
        Assert.Equal(DuelStatus.Finished, finished.Status);
        var after = await InDatabaseAsync(server, db => db.PrizeGrants.AsNoTracking().Where(g => g.QuestId == quest.Id).ToListAsync());
        Assert.All(after, voucher =>
        {
            Assert.Equal(b.Id, voucher.PlayerId);
            Assert.Null(voucher.HeldByDuelId);
        });
        // Reading the duel works for both: nothing is left to settle.
        Assert.Equal(DuelStatus.Finished, (await CurrentAsync(a))?.Status);
        Assert.Equal(DuelStatus.Finished, (await CurrentAsync(b))?.Status);
    }

    /// <summary>Both players are judged on the same question: the organizer cannot change it while a duel asks it.</summary>
    [Fact]
    public async Task A_question_in_a_running_duel_cannot_be_edited()
    {
        using var server = NewServer();
        var admin = server.CreateClientWithToken(await server.AdminTokenAsync());
        var a = await JoinAsync(server);
        var b = await JoinAsync(server);
        var duel = await StartAsync(a, b);
        var right = await RightOptionsAsync(server, duel.Id);
        Assert.True(await AnswerRightAsync(a, duel.Id, 0, right));

        var asked = await InDatabaseAsync(server, async db =>
        {
            var id = DuelEngine.QuestionIds(await db.Duels.AsNoTracking().SingleAsync(d => d.Id == duel.Id))[0];
            return await db.QuizQuestions.AsNoTracking().SingleAsync(q => q.Id == id);
        });
        var edit = new UpdateQuestionRequest(asked.Id, asked.Text, asked.Options().ToList(), (asked.CorrectIndex + 1) % 4, asked.SourceUrl, true);
        Assert.Equal(ApiErrorCode.QuestionInUse, await CodeAsync(
            await admin.PostAsJsonAsync("/api/admin/questions/update", edit), HttpStatusCode.Conflict));

        // The same option is right for the second player too.
        Assert.True(await AnswerRightAsync(b, duel.Id, 0, right));

        // Once no running duel asks it, the organizer can change it.
        (await PostAsync(a, "forfeit", duel.Id)).EnsureSuccessStatusCode();
        Assert.Equal(DuelStatus.Finished, (await CurrentAsync(a))?.Status);
        (await admin.PostAsJsonAsync("/api/admin/questions/update", edit)).EnsureSuccessStatusCode();
    }
}
