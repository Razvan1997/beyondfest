using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The token ledger under duels and exchanges: tokens on hold cannot be used twice, a duel or an
/// exchange charges a player once, and wealth stays the sum of the entries.
/// </summary>
public sealed class TokenLedgerTests
{
    private static async Task<T> InDatabaseAsync<T>(ServerFactory server, Func<AppDbContext, Task<T>> work)
    {
        using var scope = server.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    [Fact]
    public async Task Tokens_on_hold_cannot_be_held_or_taken_twice()
    {
        using var server = new ServerFactory();
        var admin = server.CreateClientWithToken(await server.AdminTokenAsync());
        var join = await server.JoinAsync();
        var player = server.CreateClientWithToken(join.Token);
        var playerId = join.Player.Id;

        // Five tokens from a starter chest.
        var world = (await admin.GetFromJsonAsync<AdminWorldResponse>("/api/admin/world", ServerFactory.Json))!;
        var zone = world.Zones.Single(z => z.Key == "chill-zone");
        var middle = new LatLng(zone.Polygon.Average(p => p.Lat), zone.Polygon.Average(p => p.Lng));
        var placed = await admin.PostAsJsonAsync("/api/admin/spawns", new PlaceSpawnRequest("chest_starter", middle));
        var chest = (await placed.Content.ReadFromJsonAsync<SpawnView>(ServerFactory.Json))!;
        (await admin.PostAsync("/api/admin/world/publish", null)).EnsureSuccessStatusCode();
        (await player.PostAsJsonAsync("/api/claims", new ClaimRequest(chest.Id, new PositionSample(middle.Lat, middle.Lng, 8, false))))
            .EnsureSuccessStatusCode();

        var festivalId = world.Festival.Id;
        var duel = Guid.NewGuid();
        var now = DateTime.UtcNow;

        // Three of the five go on hold; three more are not there to hold.
        Assert.True(await InDatabaseAsync(server, async db =>
        {
            var held = await Rewards.TryHoldTokensAsync(db, festivalId, playerId, 3, now, default, duelId: duel);
            await db.SaveChangesAsync();
            return held;
        }));
        Assert.Equal(2, await InDatabaseAsync(server, db => Rewards.AvailableTokensAsync(db, playerId, default)));
        Assert.False(await InDatabaseAsync(server, db =>
            Rewards.TryHoldTokensAsync(db, festivalId, playerId, 3, now, default, redemptionId: Guid.NewGuid())));

        // The same stake cannot be held a second time, whatever the code does.
        await Assert.ThrowsAsync<DbUpdateException>(() => InDatabaseAsync(server, async db =>
        {
            db.TokenHolds.Add(new TokenHold
            {
                Id = Guid.NewGuid(), FestivalId = festivalId, PlayerId = playerId, Amount = 1, DuelId = duel, CreatedUtc = now,
            });
            return await db.SaveChangesAsync();
        }));

        // The duel is lost: the hold goes and the ledger gets one negative entry. Wealth is still the sum.
        await InDatabaseAsync(server, async db =>
        {
            await db.TokenHolds.Where(hold => hold.DuelId == duel).ExecuteDeleteAsync();
            Rewards.TakeTokens(db, festivalId, playerId, 3, now, duelId: duel);
            return await db.SaveChangesAsync();
        });
        var inventory = (await player.GetFromJsonAsync<InventoryResponse>("/api/inventory", ServerFactory.Json))!;
        Assert.Equal(2, inventory.Wealth);
        Assert.Equal(inventory.Items.Sum(item => item.Value), inventory.Wealth);
        Assert.Contains(inventory.Items, item => item.Value == -3 && item.Source == TokenSource.Duel);
        Assert.Contains(inventory.Items, item => item.Value == 5 && item.Source == TokenSource.Chest);
        Assert.Equal(2, await InDatabaseAsync(server, db => Rewards.AvailableTokensAsync(db, playerId, default)));

        // A duel charges a player once.
        await Assert.ThrowsAsync<DbUpdateException>(() => InDatabaseAsync(server, async db =>
        {
            Rewards.TakeTokens(db, festivalId, playerId, 1, now, duelId: duel);
            return await db.SaveChangesAsync();
        }));
    }
}
