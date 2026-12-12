using System.Data.Common;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Ai;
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
/// The rules around a quest's reward that the organizer's missions rely on: the cap on winners and
/// its budget, the prize remembered as granted, one waiting draft per character, and approval
/// judged against the festival as it is under the lock.
/// </summary>
public sealed class QuestRewardRulesTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    /// <summary>Holds the first matching save until the test lets it go.</summary>
    private sealed class SaveGate : SaveChangesInterceptor
    {
        public volatile Func<DbContext, bool>? When;
        public readonly TaskCompletionSource Reached = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource Release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _armed = 1;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (When is { } when && eventData.Context is { } context && when(context) && Interlocked.Exchange(ref _armed, 0) == 1)
            {
                Reached.TrySetResult();
                await Release.Task.WaitAsync(TimeSpan.FromSeconds(30), cancellationToken);
            }

            return result;
        }
    }

    /// <summary>Holds the first transaction that starts after it is armed.</summary>
    private sealed class TransactionGate : DbTransactionInterceptor
    {
        public volatile bool Armed;
        public readonly TaskCompletionSource Reached = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource Release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _once = 1;

        public override async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(
            DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result,
            CancellationToken cancellationToken = default)
        {
            if (Armed && Interlocked.Exchange(ref _once, 0) == 1)
            {
                Reached.TrySetResult();
                await Release.Task.WaitAsync(TimeSpan.FromSeconds(30), cancellationToken);
            }

            return result;
        }
    }

    private static LatLng Middle(IReadOnlyList<LatLng> polygon) =>
        new(polygon.Average(point => point.Lat), polygon.Average(point => point.Lng));

    private static PositionSample At(LatLng point) => new(point.Lat, point.Lng, 8, false);

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private static HttpClient WithToken(WebApplicationFactory<Program> server, string token)
    {
        var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<HttpClient> AdminAsync(WebApplicationFactory<Program> server)
    {
        var login = await server.CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(ServerFactory.AdminPassword));
        login.EnsureSuccessStatusCode();
        return WithToken(server, (await ReadAsync<AdminLoginResponse>(login)).Token);
    }

    private static async Task<(HttpClient Http, JoinResponse Join)> JoinAsync(WebApplicationFactory<Program> server)
    {
        var response = await server.CreateClient().PostAsJsonAsync(
            "/api/join", new JoinRequest(ServerFactory.EventCode, ServerFactory.NewNickname()));
        response.EnsureSuccessStatusCode();
        var join = await ReadAsync<JoinResponse>(response);
        return (WithToken(server, join.Token), join);
    }

    private static async Task<T> InDatabaseAsync<T>(WebApplicationFactory<Program> server, Func<AppDbContext, Task<T>> read)
    {
        using var scope = server.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private static async Task<AdminWorldResponse> AdminWorldAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;

    private static async Task<SpawnView> PublishAsync(HttpClient admin, string resourceKey, string zoneKey)
    {
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == zoneKey);
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest(resourceKey, Middle(zone.Polygon)));
        placed.EnsureSuccessStatusCode();
        var spawn = await ReadAsync<SpawnView>(placed);
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        return spawn;
    }

    private static WriteDraftRequest Mission() => new(
        "Comoara de lângă hamace", "npc_explorer", "Am pierdut două teancuri de jetoane. Mi le aduci?", "coin_bundle", 2, "chill-zone", 0, 60, 15);

    private static Task<HttpResponseMessage> WriteAsync(HttpClient admin, WriteDraftRequest request) =>
        admin.PostAsJsonAsync("/api/admin/quest-drafts/manual", request, ServerFactory.Json);

    private static Task<HttpResponseMessage> ApproveAsync(HttpClient admin, Guid draftId) =>
        admin.PostAsJsonAsync("/api/admin/quest-drafts/approve", new DraftDecisionRequest(draftId));

    private static Task<int> PendingWrittenForAsync(WebApplicationFactory<Program> server, string npcKey) =>
        InDatabaseAsync(server, async db =>
            (await db.QuestDrafts.AsNoTracking().Where(d => d.ScenarioId == OrganizerDrafts.SourceId && d.Status == DraftStatus.Pending).ToListAsync())
            .Count(d => QuestDrafts.Read(d.ContentJson).NpcKey == npcKey));

    [Fact]
    public async Task The_validator_holds_the_winners_between_one_and_the_limit_and_their_cost_within_the_budget()
    {
        var zones = await InDatabaseAsync(factory, async db =>
            (await db.Festivals.AsNoTracking().Include(f => f.Zones).SingleAsync(f => f.EventCode == ServerFactory.EventCode)).Zones.ToList());
        var now = DateTime.UtcNow;
        var world = new DraftWorld(zones, new HashSet<string> { "npc_explorer" }, new Dictionary<string, int>(), now.AddHours(10), now);
        var valid = new QuestDraftContent(
            "Fii la Main Stage", "npc_explorer", "Stai la Main Stage.", "Scrisă de organizator.",
            new DraftObjective(ObjectiveKind.Attend, string.Empty, 5, "main-stage", []),
            new DraftWindow(now, now.AddHours(2)),
            new DraftReward(25, null, QuestDraftValidator.MaxWinners));

        // 20 × 25 = 500: exactly the budget.
        Assert.Empty(QuestDraftValidator.Validate(valid, world));
        Assert.Equal(DraftProblemCode.WinnersOutOfRange,
            Assert.Single(QuestDraftValidator.Validate(valid with { Reward = valid.Reward with { MaxWinners = 0 } }, world)).Code);
        Assert.Equal(DraftProblemCode.WinnersOutOfRange,
            Assert.Single(QuestDraftValidator.Validate(valid with { Reward = valid.Reward with { MaxWinners = QuestDraftValidator.MaxWinners + 1 } }, world)).Code);
        var tooDear = Assert.Single(QuestDraftValidator.Validate(valid with { Reward = valid.Reward with { Tokens = 26 } }, world));
        Assert.Equal(DraftProblemCode.CostOverBudget, tooDear.Code);
        Assert.Contains("20 × 26", tooDear.Message);
    }

    [Fact]
    public async Task A_quest_prize_lost_in_a_duel_still_reads_as_received()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var barista = await PublishAsync(admin, "npc_barista", "sponsor-corner");
        var draft = await ReadAsync<QuestDraftView>(await admin.PostAsJsonAsync("/api/admin/quest-drafts", new GenerateDraftRequest("S3")));
        var quest = Assert.Single((await ReadAsync<AdminQuestsResponse>(await ApproveAsync(admin, draft.Id))).Quests);
        var target = (await AdminWorldAsync(admin)).Spawns.Single(s => s.QuestId == quest.Id);
        var winner = await JoinAsync(server);
        var other = await JoinAsync(server);
        (await winner.Http.PostAsJsonAsync("/api/quests/accept", new AcceptQuestRequest(quest.Id, At(barista.Position)))).EnsureSuccessStatusCode();
        (await winner.Http.PostAsJsonAsync("/api/claims", new ClaimRequest(target.Id, At(target.Position)))).EnsureSuccessStatusCode();
        var before = Assert.Single((await winner.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests);
        Assert.True(before.RewardPrizeGranted);

        // What a lost duel does to a staked voucher (Rewards.TransferHeldPrizesAsync): it changes owner.
        await InDatabaseAsync(server, db => db.PrizeGrants
            .Where(g => g.QuestId == quest.Id && g.PlayerId == winner.Join.Player.Id)
            .ExecuteUpdateAsync(update => update.SetProperty(g => g.PlayerId, other.Join.Player.Id)));

        var after = Assert.Single((await winner.Http.GetFromJsonAsync<QuestsResponse>("/api/quests", ServerFactory.Json))!.Quests);
        Assert.Equal(QuestPlayerState.Completed, after.State);
        Assert.True(after.RewardPrizeGranted, "the quest card says the prize was out of stock after it was lost in a duel");
    }

    [Fact]
    public async Task Ten_writes_at_once_for_one_character_all_answer_and_leave_one_waiting_draft()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        await PublishAsync(admin, "npc_explorer", "chill-zone");

        var first = await Task.WhenAll(Enumerable.Range(0, 2).Select(i => WriteAsync(admin, Mission() with { RewardTokens = 10 + i })));
        Assert.All(first, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(1, await PendingWrittenForAsync(server, "npc_explorer"));

        var answers = await Task.WhenAll(Enumerable.Range(0, 10).Select(i => WriteAsync(admin, Mission() with { RewardTokens = 20 + i })));
        Assert.All(answers, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(1, await PendingWrittenForAsync(server, "npc_explorer"));
    }

    [Fact]
    public async Task Writing_while_the_waiting_draft_is_being_approved_answers_and_keeps_the_approved_one()
    {
        using var root = new ServerFactory();
        var gate = new SaveGate();
        var server = root.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(gate))));
        var admin = await AdminAsync(server);
        await PublishAsync(admin, "npc_explorer", "chill-zone");
        var waiting = await ReadAsync<QuestDraftView>(await WriteAsync(admin, Mission()));
        Assert.Empty(waiting.Problems);

        // The approval stops inside its transaction, just before it saves; the write comes in then.
        gate.When = context => context.ChangeTracker.Entries<Quest>().Any(entry => entry.State == EntityState.Added);
        var approving = ApproveAsync(admin, waiting.Id);
        await gate.Reached.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var writing = WriteAsync(admin, Mission() with { RewardTokens = 30 });
        await Task.Delay(200);
        gate.Release.SetResult();
        var (approved, written) = (await approving, await writing);

        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        Assert.Equal(HttpStatusCode.OK, written.StatusCode);
        var state = await InDatabaseAsync(server, async db => (
            Status: await db.QuestDrafts.Where(d => d.Id == waiting.Id).Select(d => d.Status).SingleAsync(),
            Quests: await db.Quests.CountAsync(q => q.DraftId == waiting.Id)));
        Assert.Equal(DraftStatus.Approved, state.Status);
        Assert.Equal(1, state.Quests);
        Assert.Equal(1, await PendingWrittenForAsync(server, "npc_explorer"));
    }

    [Fact]
    public async Task A_zone_key_with_spaces_is_the_same_zone_for_the_places_and_the_draft()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        await PublishAsync(admin, "npc_explorer", "chill-zone");

        var draft = await ReadAsync<QuestDraftView>(await WriteAsync(admin, Mission() with { ZoneKey = " central-alley ", NpcKey = " npc_explorer ", Count = 3 }));

        Assert.Empty(draft.Problems);
        Assert.Equal("central-alley", draft.Content.Objective.ZoneKey);
        Assert.Equal("npc_explorer", draft.Content.NpcKey);
        Assert.Equal(3, draft.Content.Objective.Positions.Distinct().Count());
        var alley = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == "central-alley");
        Assert.All(draft.Content.Objective.Positions, position => Assert.True(Geo.IsInside(position, alley.Polygon)));
    }

    [Fact]
    public async Task Approval_judges_the_zones_as_they_are_under_its_lock()
    {
        using var root = new ServerFactory();
        var gate = new TransactionGate();
        var server = root.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(gate))));
        var admin = await AdminAsync(server);
        await PublishAsync(admin, "npc_explorer", "chill-zone");
        // Main Stage: no prepared scenario stands there, so the organizer may switch it off.
        var draft = await ReadAsync<QuestDraftView>(await WriteAsync(admin, Mission() with { ZoneKey = "main-stage" }));
        Assert.Empty(draft.Problems);
        var zone = (await AdminWorldAsync(admin)).Zones.Single(z => z.Key == "main-stage");

        // The approval has read the festival but not yet taken the lock when the zone is switched off.
        gate.Armed = true;
        var approving = ApproveAsync(admin, draft.Id);
        await gate.Reached.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var off = await admin.PostAsJsonAsync("/api/admin/zones/update", new UpdateZoneRequest(zone.Id, IsActive: false), ServerFactory.Json);
        gate.Release.SetResult();
        var approved = await approving;

        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, approved.StatusCode);
        Assert.Equal(0, await InDatabaseAsync(server, db => db.Quests.CountAsync()));
    }
}
