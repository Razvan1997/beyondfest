using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The duel-streak mission: K wins in a row, counted from real duels after they are settled, apart
/// from the duel's own transaction. Duels here end by the loser giving up.
/// </summary>
public sealed class DuelStreakTests
{
    private sealed record Seat(HttpClient Http, Guid Id, string Nickname, WebApplicationFactory<Program> Server);

    /// <summary>Fails every save that counts a duel for a streak, while it is on.</summary>
    private sealed class StreakFault : SaveChangesInterceptor
    {
        public volatile bool On;

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (On && eventData.Context?.ChangeTracker.Entries<QuestStreakDuel>().Any(e => e.State == EntityState.Added) == true)
            {
                throw new InvalidOperationException("Injected fault in the streak update.");
            }

            return ValueTask.FromResult(result);
        }
    }

    /// <summary>Duels start at once; the streak sweeper is off unless asked, so each test brings streaks up to date itself.</summary>
    private static ServerFactory NewServer(double sweepSeconds = 0)
    {
        var server = new ServerFactory();
        server.Settings["Duels:GetReadySeconds"] = "0";
        server.Settings["Duels:PauseSeconds"] = "0";
        server.Settings["Quests:StreakSweepSeconds"] = sweepSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return server;
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;
    }

    private static async Task<Seat> JoinAsync(WebApplicationFactory<Program> server, ServerFactory root)
    {
        var join = await root.JoinAsync();
        var http = server.CreateClient();
        http.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", join.Token);
        return new Seat(http, join.Player.Id, join.Player.Nickname, server);
    }

    private static async Task<HttpClient> AdminAsync(WebApplicationFactory<Program> server)
    {
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        var token = (await ReadAsync<AdminLoginResponse>(login)).Token;
        var http = server.CreateClient();
        http.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        return http;
    }

    /// <summary>Mira in the Chill Zone, and a published streak mission from her. Returns the quest and where Mira stands.</summary>
    private static async Task<(Guid QuestId, LatLng Mira)> PublishStreakAsync(
        HttpClient admin, int wins, int winners = 10, bool different = true, string[]? only = null, int reward = 10)
    {
        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        var mira = world.Spawns.FirstOrDefault(s => s.ResourceKey == "npc_explorer");
        if (mira is null)
        {
            var zone = world.Zones.Single(z => z.Key == "chill-zone");
            var middle = new LatLng(zone.Polygon.Average(p => p.Lat), zone.Polygon.Average(p => p.Lng));
            mira = await ReadAsync<SpawnView>(await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest("npc_explorer", middle)));
            (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        }

        var draft = await ReadAsync<QuestDraftView>(await admin.PostAsJsonAsync("/api/admin/quest-drafts/manual", new WriteDraftRequest(
            "Seria de dueluri", "npc_explorer", "Câștigă dueluri la rând și vino după jetoane.", null, wins, null, 0, 60, reward,
            Kind: ObjectiveKind.DuelStreak, MaxWinners: winners, DifferentOpponents: different, OnlyAgainst: only), ServerFactory.Json));
        Assert.Empty(draft.Problems);
        var state = await ReadAsync<AdminQuestsResponse>(await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id)));
        return (state.Quests.Single(q => q.IsOpen && q.ObjectiveKind == ObjectiveKind.DuelStreak).Id, mira.Position);
    }

    private static async Task AcceptAsync(Seat player, Guid questId, LatLng mira) =>
        await ReadAsync<QuestView>(await player.Http.PostAsJsonAsync(
            "/api/quests/accept", new AcceptQuestRequest(questId, new PositionSample(mira.Lat, mira.Lng, 8, false))));

    /// <summary>A real duel, no stakes, played out: the winner challenges, the loser accepts and gives three wrong answers.</summary>
    private static async Task WinAsync(Seat winner, Seat loser)
    {
        var sent = await ReadAsync<DuelView>(await winner.Http.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(loser.Id, 0, [], 0, [])));
        await ReadAsync<DuelView>(await loser.Http.PostAsJsonAsync("/api/duels/accept", new DuelRequest(sent.Id)));
        var right = await InDatabaseAsync(loser.Server, async db =>
        {
            var duel = await db.Duels.AsNoTracking().SingleAsync(d => d.Id == sent.Id);
            var correct = await db.QuizQuestions.AsNoTracking().ToDictionaryAsync(q => q.Id, q => q.CorrectIndex);
            return DuelEngine.QuestionIds(duel).Select(id => correct[id]).ToArray();
        });
        for (var index = 0; index < DuelSettings.MaxMistakes; index++)
        {
            await ReadAsync<DuelAnswerResponse>(await loser.Http.PostAsJsonAsync(
                "/api/duels/answer", new DuelAnswerRequest(sent.Id, index, (right[index] + 1) % 4)));
        }

        Assert.Equal(winner.Id, await InDatabaseAsync(loser.Server, db => db.Duels.Where(d => d.Id == sent.Id).Select(d => d.WinnerId).SingleAsync()));
    }

    /// <summary>A duel the loser accepts and gives up at once.</summary>
    private static async Task WinByForfeitAsync(Seat winner, Seat loser)
    {
        var sent = await ReadAsync<DuelView>(await winner.Http.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(loser.Id, 0, [], 0, [])));
        await ReadAsync<DuelView>(await loser.Http.PostAsJsonAsync("/api/duels/accept", new DuelRequest(sent.Id)));
        var gaveUp = await ReadAsync<DuelView>(await loser.Http.PostAsJsonAsync("/api/duels/forfeit", new DuelRequest(sent.Id)));
        Assert.Equal(DuelOutcome.Lost, gaveUp.Outcome);
    }

    private static async Task<QuestView> QuestAsync(Seat player, Guid questId) =>
        (await player.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests.Single(q => q.Id == questId);

    private static async Task<int> WealthAsync(Seat player) =>
        (await player.Http.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!.Wealth;

    private static Task<bool> CatchUpAsync(WebApplicationFactory<Program> server) =>
        server.Services.GetRequiredService<DuelStreaks>().CatchUpAsync(CancellationToken.None);

    private static async Task<T> InDatabaseAsync<T>(WebApplicationFactory<Program> server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    [Fact]
    public async Task Three_wins_against_three_different_opponents_complete_it_once()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 3, reward: 12);
        var player = await JoinAsync(server, server);
        await AcceptAsync(player, questId, mira);
        var (a, b, c) = (await JoinAsync(server, server), await JoinAsync(server, server), await JoinAsync(server, server));

        await WinAsync(player, a);
        await WinAsync(player, b);
        await CatchUpAsync(server);
        var halfway = await QuestAsync(player, questId);
        Assert.Equal(QuestPlayerState.Accepted, halfway.State);
        Assert.Equal(2, halfway.Collected);
        Assert.True(halfway.DifferentOpponents);
        Assert.Null(halfway.ProgressNote);

        await WinAsync(player, c);
        Assert.True(await CatchUpAsync(server));
        Assert.False(await CatchUpAsync(server));

        var done = await QuestAsync(player, questId);
        Assert.Equal(QuestPlayerState.Completed, done.State);
        Assert.Equal(3, done.Collected);
        Assert.Equal(12, await WealthAsync(player));
        Assert.Equal(1, await InDatabaseAsync(server, db => db.QuestCompletions.CountAsync(x => x.QuestId == questId)));
        Assert.Equal(3, await InDatabaseAsync(server, db => db.QuestStreakDuels.CountAsync(x => x.QuestId == questId)));
    }

    [Fact]
    public async Task A_loss_in_the_middle_starts_the_series_again_and_says_why()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 3);
        var player = await JoinAsync(server, server);
        await AcceptAsync(player, questId, mira);
        var (a, b, c) = (await JoinAsync(server, server), await JoinAsync(server, server), await JoinAsync(server, server));

        await WinAsync(player, a);
        await WinAsync(b, player);
        await WinAsync(player, c);
        await CatchUpAsync(server);

        var view = await QuestAsync(player, questId);
        Assert.Equal(QuestPlayerState.Accepted, view.State);
        Assert.Equal(1, view.Collected);
        Assert.Equal(0, await WealthAsync(player));

        // The loss alone, seen right after it: back to zero, with one line why.
        var other = await JoinAsync(server, server);
        await WinAsync(other, player);
        await CatchUpAsync(server);
        var reset = await QuestAsync(player, questId);
        Assert.Equal(0, reset.Collected);
        Assert.Equal($"Ai pierdut duelul cu {other.Nickname}: seria a luat-o de la 0.", reset.ProgressNote);
    }

    [Fact]
    public async Task Three_wins_against_the_same_opponent_count_once_unless_the_organizer_allows_it()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 3);
        var player = await JoinAsync(server, server);
        await AcceptAsync(player, questId, mira);
        var rival = await JoinAsync(server, server);

        for (var round = 0; round < 3; round++)
        {
            await WinAsync(player, rival);
        }

        await CatchUpAsync(server);
        var view = await QuestAsync(player, questId);
        Assert.Equal(QuestPlayerState.Accepted, view.State);
        Assert.Equal(1, view.Collected);
        Assert.Equal($"Victoria cu {rival.Nickname} nu se mai numără: îți trebuie adversari diferiți.", view.ProgressNote);

        // With different opponents switched off, the same three wins are enough.
        var (sameAllowed, _) = await PublishStreakAsync(admin, wins: 3, different: false);
        await AcceptAsync(player, sameAllowed, mira);
        for (var round = 0; round < 3; round++)
        {
            await WinAsync(player, rival);
        }

        await CatchUpAsync(server);
        Assert.Equal(QuestPlayerState.Completed, (await QuestAsync(player, sameAllowed)).State);
    }

    [Fact]
    public async Task Duels_before_accepting_and_duels_never_played_change_nothing()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2);
        var player = await JoinAsync(server, server);
        var (a, b) = (await JoinAsync(server, server), await JoinAsync(server, server));

        await WinAsync(player, a);
        await AcceptAsync(player, questId, mira);

        // Refused, and withdrawn: neither was played.
        var refused = await ReadAsync<DuelView>(await player.Http.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(b.Id, 0, [], 0, [])));
        await ReadAsync<DuelView>(await b.Http.PostAsJsonAsync("/api/duels/decline", new DuelRequest(refused.Id)));
        var withdrawn = await ReadAsync<DuelView>(await player.Http.PostAsJsonAsync("/api/duels/challenge", new ChallengeRequest(b.Id, 0, [], 0, [])));
        await ReadAsync<DuelView>(await player.Http.PostAsJsonAsync("/api/duels/cancel", new DuelRequest(withdrawn.Id)));
        await CatchUpAsync(server);

        var view = await QuestAsync(player, questId);
        Assert.Equal(0, view.Collected);
        Assert.Null(view.ProgressNote);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.QuestStreakDuels.CountAsync()));
    }

    [Fact]
    public async Task Only_duels_against_the_named_participants_count()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var player = await JoinAsync(server, server);
        var (a, b, stranger) = (await JoinAsync(server, server), await JoinAsync(server, server), await JoinAsync(server, server));

        var unknown = await admin.PostAsJsonAsync("/api/admin/quest-drafts/manual", new WriteDraftRequest(
            "Seria", "npc_explorer", "Câștigă.", null, 2, null, 0, 60, 10, Kind: ObjectiveKind.DuelStreak, OnlyAgainst: [a.Nickname, "NimeniAici"]),
            ServerFactory.Json);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, unknown.StatusCode);
        Assert.Contains("NimeniAici", (await unknown.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Message);

        var (questId, mira) = await PublishStreakAsync(admin, wins: 2, only: [a.Nickname.ToLowerInvariant(), b.Nickname]);
        await AcceptAsync(player, questId, mira);
        var offered = await QuestAsync(player, questId);
        Assert.Equal(new[] { a.Nickname, b.Nickname }.Order(), offered.OnlyAgainst.Order());

        // A loss to somebody not on the list neither counts nor breaks the series.
        await WinAsync(player, a);
        await WinAsync(stranger, player);
        await WinAsync(player, stranger);
        await CatchUpAsync(server);
        Assert.Equal(1, (await QuestAsync(player, questId)).Collected);

        await WinAsync(player, b);
        await CatchUpAsync(server);
        Assert.Equal(QuestPlayerState.Completed, (await QuestAsync(player, questId)).State);
    }

    [Fact]
    public async Task Of_four_who_finish_together_only_the_first_two_are_rewarded()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2, winners: 2, reward: 10);
        var players = new List<Seat>();
        for (var index = 0; index < 4; index++)
        {
            var player = await JoinAsync(server, server);
            await AcceptAsync(player, questId, mira);
            players.Add(player);
        }

        var (first, second) = (await JoinAsync(server, server), await JoinAsync(server, server));
        foreach (var player in players)
        {
            await WinAsync(player, first);
            await WinAsync(player, second);
        }

        var rounds = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => CatchUpAsync(server)));

        Assert.Equal(1, rounds.Count(finished => finished));
        Assert.Equal(2, await InDatabaseAsync(server, db => db.QuestCompletions.CountAsync(x => x.QuestId == questId)));
        var wealth = await Task.WhenAll(players.Select(WealthAsync));
        Assert.Equal(2, wealth.Count(value => value == 10));
        Assert.Equal(2, wealth.Count(value => value == 0));
        // The first to get there are the first two players: their second win came first.
        Assert.Equal([10, 10, 0, 0], wealth);
        Assert.Equal(8, await InDatabaseAsync(server, db => db.QuestStreakDuels.CountAsync(x => x.QuestId == questId)));
    }

    [Fact]
    public async Task A_failing_streak_update_never_fails_the_duel_and_is_counted_later()
    {
        using var root = NewServer();
        var fault = new StreakFault();
        var server = root.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(fault))));
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2);
        var player = await JoinAsync(server, root);
        await AcceptAsync(player, questId, mira);
        var rival = await JoinAsync(server, root);

        fault.On = true;
        await WinAsync(player, rival);
        Assert.False(await CatchUpAsync(server));
        Assert.Equal(DuelStatus.Finished, await InDatabaseAsync(server, db => db.Duels.Select(d => d.Status).SingleAsync()));
        Assert.Equal(0, await InDatabaseAsync(server, db => db.QuestStreakDuels.CountAsync()));
        Assert.Equal(0, (await QuestAsync(player, questId)).Collected);

        fault.On = false;
        await CatchUpAsync(server);
        Assert.Equal(1, (await QuestAsync(player, questId)).Collected);
    }

    [Fact]
    public async Task The_server_counts_the_streak_by_itself_after_the_duel()
    {
        using var server = NewServer(sweepSeconds: 0.2);
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2);
        var player = await JoinAsync(server, server);
        await AcceptAsync(player, questId, mira);

        await WinAsync(player, await JoinAsync(server, server));

        var collected = 0;
        for (var attempt = 0; attempt < 50 && collected == 0; attempt++)
        {
            await Task.Delay(100);
            collected = (await QuestAsync(player, questId)).Collected;
        }

        Assert.Equal(1, collected);
    }

    [Fact]
    public void The_validator_holds_the_streak_and_its_list_of_opponents_to_the_rules()
    {
        var now = DateTime.UtcNow;
        var known = Guid.NewGuid();
        var world = new DraftWorld([], new HashSet<string> { "npc_explorer" }, new Dictionary<string, int>(), now.AddHours(10), now,
            new HashSet<Guid> { known });
        var streak = new QuestDraftContent(
            "Seria", "npc_explorer", "Câștigă.", "Scrisă de organizator.",
            new DraftObjective(ObjectiveKind.DuelStreak, string.Empty, 3, string.Empty, []),
            new DraftWindow(now, now.AddHours(1)),
            new DraftReward(10));
        DraftProblemCode[] Codes(QuestDraftContent draft) =>
            [.. QuestDraftValidator.Validate(draft, world).Select(p => p.Code).Where(code => code is not (DraftProblemCode.UnknownZone or DraftProblemCode.ZoneNotAuthorized))];

        Assert.Empty(Codes(streak));
        Assert.Contains(DraftProblemCode.StreakOutOfRange, Codes(streak with { Objective = streak.Objective with { Count = 1 } }));
        Assert.Contains(DraftProblemCode.StreakOutOfRange, Codes(streak with { Objective = streak.Objective with { Count = 6 } }));
        Assert.Contains(DraftProblemCode.StreakOutOfRange, Codes(streak with { Objective = streak.Objective with { OnlyAgainst = [known] } }));
        Assert.Empty(Codes(streak with { Objective = streak.Objective with { OnlyAgainst = [known], DifferentOpponents = false } }));
        Assert.Contains(DraftProblemCode.UnknownOpponent,
            Codes(streak with { Objective = streak.Objective with { OnlyAgainst = [known, Guid.NewGuid(), Guid.NewGuid()] } }));
        Assert.Contains(DraftProblemCode.ObjectiveNotSupported, Codes(streak with { Objective = streak.Objective with { ResourceKey = "coin_bundle" } }));
    }

    [Fact]
    public async Task A_duel_streak_pays_tokens_only_never_a_prize()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        await PublishStreakAsync(admin, wins: 2);
        var prize = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!.Prizes.First(p => p.Stock > p.Granted);

        var draft = await ReadAsync<QuestDraftView>(await admin.PostAsJsonAsync("/api/admin/quest-drafts/manual", new WriteDraftRequest(
            "Seria", "npc_explorer", "Câștigă.", null, 2, null, 0, 60, 10, prize.Key, Kind: ObjectiveKind.DuelStreak), ServerFactory.Json));

        var problem = Assert.Single(draft.Problems, p => p.Code == DraftProblemCode.PrizeNotAllowed);
        Assert.Equal("Seria de dueluri dă doar jetoane: un duel se poate aranja între prieteni.", problem.Message);
        var approve = await admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draft.Id));
        Assert.False(approve.IsSuccessStatusCode);
    }

    [Fact]
    public void A_draw_starts_the_series_again()
    {
        var (player, opponent) = (Guid.NewGuid(), Guid.NewGuid());
        var quest = new Quest
        {
            ScenarioId = "ORG", Title = "Seria", NpcDialogue = "-", Reasoning = "-", ResourceKey = string.Empty, TargetCount = 3, DifferentOpponents = true,
        };
        var streak = new QuestStreak { BeatenJson = $"[\"{Guid.NewGuid()}\"]", Wins = 1 };
        var draw = new Duel { ChallengerId = player, OpponentId = opponent, WinnerId = null, Status = DuelStatus.Finished, QuestionIdsJson = "[]" };

        DuelStreaks.Apply(streak, quest, player, draw, DateTime.UtcNow);

        Assert.Equal(0, streak.Wins);
        Assert.Equal("[]", streak.BeatenJson);
        Assert.Equal(StreakBreak.Draw, streak.LastBreak);
        Assert.Equal(opponent, streak.LastOpponentId);
    }

    [Fact]
    public async Task Win_by_forfeit_or_without_answers_does_not_count()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2);
        var player = await JoinAsync(server, server);
        await AcceptAsync(player, questId, mira);
        var (a, b, c) = (await JoinAsync(server, server), await JoinAsync(server, server), await JoinAsync(server, server));

        await WinAsync(player, a);
        await WinByForfeitAsync(player, b);
        await CatchUpAsync(server);
        var view = await QuestAsync(player, questId);
        Assert.Equal(1, view.Collected);
        Assert.Equal("Duelul câștigat prin abandon nu se numără la serie.", view.ProgressNote);

        // A win whose loser never answered: out on three timeouts.
        await InDatabaseAsync(server, async db =>
        {
            var now = DateTime.UtcNow;
            var festivalId = await db.Players.Where(p => p.Id == player.Id).Select(p => p.FestivalId).SingleAsync();
            var questionId = await db.QuizQuestions.Select(q => q.Id).FirstAsync();
            var duel = new Duel
            {
                Id = Guid.NewGuid(), FestivalId = festivalId, ChallengerId = player.Id, OpponentId = c.Id, Status = DuelStatus.Finished,
                WinnerId = player.Id, CreatedUtc = now, StartedUtc = now, FinishedUtc = now, QuestionIdsJson = "[]", QuestionCount = 10,
            };
            db.Duels.Add(duel);
            db.DuelSeats.Add(new DuelSeat { Id = Guid.NewGuid(), DuelId = duel.Id, PlayerId = player.Id });
            db.DuelSeats.Add(new DuelSeat { Id = Guid.NewGuid(), DuelId = duel.Id, PlayerId = c.Id, Answered = 3, Mistakes = 3, OutUtc = now });
            for (var index = 0; index < 3; index++)
            {
                db.DuelAnswers.Add(new DuelAnswer
                {
                    Id = Guid.NewGuid(), DuelId = duel.Id, PlayerId = c.Id, QuestionIndex = index, QuestionId = questionId, ChosenIndex = null, AnsweredUtc = now,
                });
            }

            return await db.SaveChangesAsync();
        });
        await CatchUpAsync(server);
        view = await QuestAsync(player, questId);
        Assert.Equal(QuestPlayerState.Accepted, view.State);
        Assert.Equal(1, view.Collected);
        Assert.Equal(0, await WealthAsync(player));

        // Neither broke the series: one played win more completes it.
        await WinAsync(player, b);
        await CatchUpAsync(server);
        Assert.Equal(QuestPlayerState.Completed, (await QuestAsync(player, questId)).State);
    }

    [Fact]
    public async Task Replacing_the_quest_after_the_winning_duel_still_pays()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2, reward: 11);
        var player = await JoinAsync(server, server);
        await AcceptAsync(player, questId, mira);
        await WinAsync(player, await JoinAsync(server, server));
        await WinAsync(player, await JoinAsync(server, server));

        // No sweep has run yet: the organizer gives Mira a new quest right after the winning duel.
        var (replacement, _) = await PublishStreakAsync(admin, wins: 3);

        Assert.NotEqual(questId, replacement);
        Assert.Equal(1, await InDatabaseAsync(server, db => db.QuestCompletions.CountAsync(x => x.QuestId == questId && x.PlayerId == player.Id)));
        Assert.Equal(11, await WealthAsync(player));
    }

    [Fact]
    public async Task One_participants_failing_row_does_not_hold_back_the_others()
    {
        using var server = NewServer();
        var admin = await AdminAsync(server);
        var (questId, mira) = await PublishStreakAsync(admin, wins: 2);
        var (stuck, fine) = (await JoinAsync(server, server), await JoinAsync(server, server));
        await AcceptAsync(stuck, questId, mira);
        await AcceptAsync(fine, questId, mira);
        var (a, b) = (await JoinAsync(server, server), await JoinAsync(server, server));
        await WinAsync(stuck, a);
        await WinAsync(fine, a);
        await WinAsync(stuck, b);
        await WinAsync(fine, b);

        var create = "CREATE TRIGGER streak_fault BEFORE INSERT ON QuestStreakDuels WHEN upper(NEW.PlayerId) = '"
            + stuck.Id.ToString().ToUpperInvariant() + "' BEGIN SELECT RAISE(ABORT, 'injected'); END;";
        await InDatabaseAsync(server, db => db.Database.ExecuteSqlRawAsync(create));

        Assert.True(await CatchUpAsync(server));
        Assert.Equal(QuestPlayerState.Completed, (await QuestAsync(fine, questId)).State);
        Assert.Equal(0, (await QuestAsync(stuck, questId)).Collected);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.QuestStreakDuels.CountAsync(x => x.PlayerId == stuck.Id)));

        await InDatabaseAsync(server, db => db.Database.ExecuteSqlRawAsync("DROP TRIGGER streak_fault;"));
        Assert.True(await CatchUpAsync(server));
        Assert.Equal(QuestPlayerState.Completed, (await QuestAsync(stuck, questId)).State);
    }
}
