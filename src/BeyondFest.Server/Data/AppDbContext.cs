using System.Text.Json;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace BeyondFest.Server.Data;

/// <summary>
/// The single SQLite database of the server. Entities are added slice by slice;
/// invariants (one nickname per festival, one claim per player, one reward per quest) are
/// enforced with UNIQUE indexes here, not only with checks in code.
/// </summary>
public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Festival> Festivals => Set<Festival>();

    public DbSet<Zone> Zones => Set<Zone>();

    public DbSet<Player> Players => Set<Player>();

    public DbSet<Spawn> Spawns => Set<Spawn>();

    public DbSet<SpawnClaim> Claims => Set<SpawnClaim>();

    public DbSet<InventoryItem> InventoryItems => Set<InventoryItem>();

    public DbSet<PrizeStock> PrizeStocks => Set<PrizeStock>();

    public DbSet<PrizeGrant> PrizeGrants => Set<PrizeGrant>();

    public DbSet<TokenHold> TokenHolds => Set<TokenHold>();

    public DbSet<QuestDraft> QuestDrafts => Set<QuestDraft>();

    public DbSet<Quest> Quests => Set<Quest>();

    public DbSet<QuestAcceptance> QuestAcceptances => Set<QuestAcceptance>();

    public DbSet<QuestCompletion> QuestCompletions => Set<QuestCompletion>();

    public DbSet<QuestStepCount> QuestStepCounts => Set<QuestStepCount>();

    public DbSet<QuestStreak> QuestStreaks => Set<QuestStreak>();

    public DbSet<QuestStreakDuel> QuestStreakDuels => Set<QuestStreakDuel>();

    public DbSet<Announcement> Announcements => Set<Announcement>();

    public DbSet<ExchangeOffer> ExchangeOffers => Set<ExchangeOffer>();

    public DbSet<PrizeExchange> Exchanges => Set<PrizeExchange>();

    public DbSet<ExchangeLine> ExchangeLines => Set<ExchangeLine>();

    public DbSet<QuizQuestion> QuizQuestions => Set<QuizQuestion>();

    public DbSet<Duel> Duels => Set<Duel>();

    public DbSet<DuelSeat> DuelSeats => Set<DuelSeat>();

    public DbSet<DuelStakeItem> DuelStakeItems => Set<DuelStakeItem>();

    public DbSet<DuelAnswer> DuelAnswers => Set<DuelAnswer>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // SQLite returns DateTime with Kind=Unspecified; without this the JSON would lose its "Z".
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Festival>(festival =>
        {
            festival.HasIndex(f => f.EventCode).IsUnique();
            festival.Property(f => f.Perimeter).HasConversion<PolygonConverter, PolygonComparer>();
            festival.HasMany(f => f.Zones).WithOne().HasForeignKey(z => z.FestivalId);
        });

        modelBuilder.Entity<Zone>(zone =>
        {
            zone.HasIndex(z => new { z.FestivalId, z.Key }).IsUnique();
            zone.Property(z => z.Kind).HasConversion<string>();
            zone.Property(z => z.Polygon).HasConversion<PolygonConverter, PolygonComparer>();
        });

        modelBuilder.Entity<Spawn>(spawn =>
        {
            spawn.HasIndex(s => new { s.FestivalId, s.Status });

            // Whatever code path creates a spawn, it can never give more tokens than a chest may hold.
            spawn.ToTable(table => table.HasCheckConstraint(
                "CK_Spawns_Tokens", $"\"Tokens\" >= 0 AND \"Tokens\" <= {Catalog.MaxChestTokens}"));
            spawn.Property(s => s.Status).HasConversion<string>();
            spawn.HasOne<Festival>().WithMany().HasForeignKey(s => s.FestivalId);
            // Never cascaded: a zone with something placed in it is refused, not emptied.
            spawn.HasOne<Zone>().WithMany().HasForeignKey(s => s.ZoneId).OnDelete(DeleteBehavior.Restrict);
            spawn.HasIndex(s => s.QuestId);
            spawn.HasOne<Quest>().WithMany().HasForeignKey(s => s.QuestId).OnDelete(DeleteBehavior.Restrict);

            // A limit on how many participants may open a chest is either absent or a sensible number.
            spawn.ToTable(table => table.HasCheckConstraint(
                "CK_Spawns_MaxClaims",
                $"\"MaxClaims\" IS NULL OR (\"MaxClaims\" >= {Catalog.MinChestClaims} AND \"MaxClaims\" <= {Catalog.MaxChestClaims})"));
        });

        modelBuilder.Entity<Player>(player =>
        {
            player.HasIndex(p => new { p.FestivalId, p.NormalizedNickname }).IsUnique();
            player.HasOne<Festival>().WithMany().HasForeignKey(p => p.FestivalId);
        });

        modelBuilder.Entity<SpawnClaim>(claim =>
        {
            // The law of "once per player": a second row for the same pair cannot exist.
            claim.HasIndex(c => new { c.SpawnId, c.PlayerId }).IsUnique();
            claim.HasIndex(c => c.PlayerId);
            claim.HasIndex(c => c.FestivalId);
            claim.HasOne<Festival>().WithMany().HasForeignKey(c => c.FestivalId).OnDelete(DeleteBehavior.Restrict);
            claim.HasOne<Spawn>().WithMany().HasForeignKey(c => c.SpawnId).OnDelete(DeleteBehavior.Restrict);
            claim.HasOne<Player>().WithMany().HasForeignKey(c => c.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<InventoryItem>(item =>
        {
            item.HasIndex(i => i.PlayerId);
            item.HasIndex(i => i.ClaimId);
            item.HasOne<Festival>().WithMany().HasForeignKey(i => i.FestivalId).OnDelete(DeleteBehavior.Restrict);
            item.HasOne<Player>().WithMany().HasForeignKey(i => i.PlayerId).OnDelete(DeleteBehavior.Restrict);
            item.HasOne<SpawnClaim>().WithMany().HasForeignKey(i => i.ClaimId).OnDelete(DeleteBehavior.Restrict);
            // A quest's token reward exists once per player (rows from chests have no quest and are not limited).
            item.HasIndex(i => new { i.QuestId, i.PlayerId }).IsUnique();
            // A duel pays or charges each player once; an exchange for prizes charges once.
            item.HasIndex(i => new { i.DuelId, i.PlayerId }).IsUnique();
            item.HasIndex(i => new { i.RedemptionId, i.PlayerId }).IsUnique();
            item.HasOne<Quest>().WithMany().HasForeignKey(i => i.QuestId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<TokenHold>(hold =>
        {
            // The same stake or reservation cannot be held twice.
            hold.HasIndex(h => new { h.DuelId, h.PlayerId }).IsUnique();
            hold.HasIndex(h => h.RedemptionId).IsUnique();
            hold.HasIndex(h => h.PlayerId);
            hold.ToTable(table => table.HasCheckConstraint("CK_TokenHolds_Amount", "\"Amount\" > 0"));
            hold.HasOne<Festival>().WithMany().HasForeignKey(h => h.FestivalId).OnDelete(DeleteBehavior.Restrict);
            hold.HasOne<Player>().WithMany().HasForeignKey(h => h.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PrizeStock>(stock =>
        {
            stock.HasKey(s => new { s.FestivalId, s.PrizeKey });
            // More prizes than the organizer has cannot be recorded, whatever the code does.
            stock.ToTable(table => table.HasCheckConstraint(
                "CK_PrizeStocks_Granted", "\"Granted\" >= 0 AND \"Granted\" <= \"Total\""));
            stock.HasOne<Festival>().WithMany().HasForeignKey(s => s.FestivalId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PrizeGrant>(grant =>
        {
            // A claim gives at most one prize; a pick-up code is unique in its festival.
            grant.HasIndex(g => g.ClaimId).IsUnique();
            grant.HasIndex(g => new { g.FestivalId, g.PickupCode }).IsUnique();
            // Not unique: a chest or a quest gives a participant one piece of each prize (checked when
            // granting), but the winner of a duel may end up holding two of the same object.
            grant.HasIndex(g => new { g.PlayerId, g.PrizeKey });
            grant.HasIndex(g => g.HeldByDuelId);
            grant.HasIndex(g => g.HeldByRedemptionId);
            // An object is in one place at a time: a duel or an exchange, never both.
            grant.ToTable(table => table.HasCheckConstraint(
                "CK_PrizeGrants_OneHold", "\"HeldByDuelId\" IS NULL OR \"HeldByRedemptionId\" IS NULL"));
            // Not unique: "a quest pays once" is guarded by the UNIQUE completion row and the UNIQUE
            // token row written in the same transaction. A duel can hand a quest prize to somebody who
            // already holds that quest's prize, and that settlement must never fail.
            grant.HasIndex(g => new { g.QuestId, g.PlayerId });
            grant.HasOne<Quest>().WithMany().HasForeignKey(g => g.QuestId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<Festival>().WithMany().HasForeignKey(g => g.FestivalId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<Player>().WithMany().HasForeignKey(g => g.PlayerId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<SpawnClaim>().WithMany().HasForeignKey(g => g.ClaimId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuestDraft>(draft =>
        {
            draft.HasIndex(d => new { d.FestivalId, d.Status });
            draft.Property(d => d.Status).HasConversion<string>();
            draft.HasOne<Festival>().WithMany().HasForeignKey(d => d.FestivalId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Quest>(quest =>
        {
            quest.HasIndex(q => new { q.FestivalId, q.Status });
            // A draft is published once, whatever the organizer clicks.
            quest.HasIndex(q => q.DraftId).IsUnique();
            quest.HasOne<QuestDraft>().WithMany().HasForeignKey(q => q.DraftId).OnDelete(DeleteBehavior.Restrict);
            quest.Property(q => q.Status).HasConversion<string>();
            quest.Property(q => q.ObjectiveKind).HasConversion<string>();
            // The validator's budget, repeated where no code path can go around it.
            quest.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_Quests_Reward", $"\"RewardTokens\" >= {QuestDraftValidator.MinRewardTokens} AND \"RewardTokens\" <= {QuestDraftValidator.MaxRewardTokens}");
                table.HasCheckConstraint(
                    "CK_Quests_Winners", $"\"MaxWinners\" >= 1 AND \"MaxWinners\" <= {QuestDraftValidator.MaxWinners}");
            });
            quest.HasOne<Festival>().WithMany().HasForeignKey(q => q.FestivalId).OnDelete(DeleteBehavior.Restrict);
            quest.HasOne<Spawn>().WithMany().HasForeignKey(q => q.NpcSpawnId).OnDelete(DeleteBehavior.Restrict);
            quest.HasOne<Zone>().WithMany().HasForeignKey(q => q.ZoneId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuestAcceptance>(acceptance =>
        {
            acceptance.HasIndex(a => new { a.QuestId, a.PlayerId }).IsUnique();
            acceptance.HasIndex(a => a.PlayerId);
            acceptance.HasOne<Quest>().WithMany().HasForeignKey(a => a.QuestId).OnDelete(DeleteBehavior.Restrict);
            acceptance.HasOne<Player>().WithMany().HasForeignKey(a => a.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuestStepCount>(count =>
        {
            count.HasIndex(c => new { c.QuestId, c.PlayerId }).IsUnique();
            count.HasOne<Quest>().WithMany().HasForeignKey(c => c.QuestId).OnDelete(DeleteBehavior.Restrict);
            count.HasOne<Player>().WithMany().HasForeignKey(c => c.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuestStreak>(streak =>
        {
            streak.HasIndex(s => new { s.QuestId, s.PlayerId }).IsUnique();
            streak.Property(s => s.LastBreak).HasConversion<string>();
            streak.HasOne<Quest>().WithMany().HasForeignKey(s => s.QuestId).OnDelete(DeleteBehavior.Restrict);
            streak.HasOne<Player>().WithMany().HasForeignKey(s => s.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuestStreakDuel>(counted =>
        {
            // A duel counts once for a participant's streak, however often the streak is brought up to date.
            counted.HasIndex(c => new { c.QuestId, c.PlayerId, c.DuelId }).IsUnique();
            counted.HasIndex(c => c.DuelId);
            counted.HasOne<Quest>().WithMany().HasForeignKey(c => c.QuestId).OnDelete(DeleteBehavior.Restrict);
            counted.HasOne<Player>().WithMany().HasForeignKey(c => c.PlayerId).OnDelete(DeleteBehavior.Restrict);
            counted.HasOne<Duel>().WithMany().HasForeignKey(c => c.DuelId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<QuestCompletion>(completion =>
        {
            // The law of "a quest pays once": a second row for the same quest and player cannot exist.
            completion.HasIndex(c => new { c.QuestId, c.PlayerId }).IsUnique();
            completion.HasIndex(c => c.PlayerId);
            completion.HasOne<Festival>().WithMany().HasForeignKey(c => c.FestivalId).OnDelete(DeleteBehavior.Restrict);
            completion.HasOne<Quest>().WithMany().HasForeignKey(c => c.QuestId).OnDelete(DeleteBehavior.Restrict);
            completion.HasOne<Player>().WithMany().HasForeignKey(c => c.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Announcement>(announcement =>
        {
            announcement.HasIndex(a => a.FestivalId);
            // Whatever code path writes one: never empty, never longer than a map can show, never ending before it starts.
            announcement.ToTable(table =>
            {
                table.HasCheckConstraint(
                    "CK_Announcements_Text", $"length(\"Text\") >= 1 AND length(\"Text\") <= {Announcement.MaxTextLength}");
                table.HasCheckConstraint(
                    "CK_Announcements_Window",
                    "\"VisibleFromUtc\" IS NULL OR \"VisibleUntilUtc\" IS NULL OR \"VisibleFromUtc\" < \"VisibleUntilUtc\"");
            });
            announcement.HasOne<Festival>().WithMany().HasForeignKey(a => a.FestivalId).OnDelete(DeleteBehavior.Restrict);
            announcement.HasOne<Zone>().WithMany().HasForeignKey(a => a.ZoneId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<ExchangeOffer>(offer =>
        {
            offer.Property(o => o.Name).HasMaxLength(ExchangeRules.MaxNameLength);
            offer.HasIndex(o => new { o.FestivalId, o.SortOrder });
            offer.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ExchangeOffers_Cost", "\"CostTokens\" > 0");
                // The law of the stock: what is set aside plus what was handed over never passes what exists.
                table.HasCheckConstraint(
                    "CK_ExchangeOffers_Stock",
                    "\"Reserved\" >= 0 AND \"HandedOver\" >= 0 AND \"Reserved\" + \"HandedOver\" <= \"Stock\"");
            });
            offer.HasOne<Festival>().WithMany().HasForeignKey(o => o.FestivalId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PrizeExchange>(exchange =>
        {
            exchange.Property(e => e.Status).HasConversion<string>();
            exchange.Property(e => e.Code).HasMaxLength(PrizeExchanges.CodeLength);
            // The code the stand scans or types names one exchange of the festival.
            exchange.HasIndex(e => new { e.FestivalId, e.Code }).IsUnique();
            // The law of "one exchange waits at the stand per participant".
            exchange.HasIndex(e => e.PlayerId, "IX_Exchanges_OnePendingPerPlayer").HasFilter("\"Status\" = 'Pending'").IsUnique();
            exchange.HasIndex(e => new { e.PlayerId, e.DecidedUtc });
            exchange.HasIndex(e => new { e.FestivalId, e.Status });
            exchange.ToTable(table => table.HasCheckConstraint("CK_Exchanges_Total", "\"TotalTokens\" >= 0"));
            exchange.HasMany(e => e.Lines).WithOne().HasForeignKey(line => line.ExchangeId).OnDelete(DeleteBehavior.Cascade);
            exchange.HasOne<Festival>().WithMany().HasForeignKey(e => e.FestivalId).OnDelete(DeleteBehavior.Restrict);
            exchange.HasOne<Player>().WithMany().HasForeignKey(e => e.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ExchangeLine>(line =>
        {
            line.Property(l => l.Name).HasMaxLength(ExchangeRules.MaxNameLength);
            // An offer or an object appears once in an exchange.
            line.HasIndex(l => new { l.ExchangeId, l.OfferId }).IsUnique();
            line.HasIndex(l => new { l.ExchangeId, l.PrizeGrantId }).IsUnique();
            line.ToTable(table =>
            {
                table.HasCheckConstraint("CK_ExchangeLines_Quantity", "\"Quantity\" > 0 AND \"UnitCost\" >= 0");
                // A line is pieces of an offer or one object the participant held, never both and never neither.
                table.HasCheckConstraint(
                    "CK_ExchangeLines_OneKind", "(\"OfferId\" IS NULL) <> (\"PrizeGrantId\" IS NULL)");
                table.HasCheckConstraint(
                    "CK_ExchangeLines_Object", "\"PrizeGrantId\" IS NULL OR (\"Quantity\" = 1 AND \"UnitCost\" = 0)");
            });
            line.HasOne<ExchangeOffer>().WithMany().HasForeignKey(l => l.OfferId).OnDelete(DeleteBehavior.Restrict);
            line.HasOne<PrizeGrant>().WithMany().HasForeignKey(l => l.PrizeGrantId).OnDelete(DeleteBehavior.Restrict);
        });

        // Duels and the organizer's questions: the mappings live with the feature (Features/Duels/Duel.cs).
        DuelModel.Configure(modelBuilder);
    }
}

/// <summary>Marks every DateTime read from the database as UTC (it is always written as UTC).</summary>
public sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
    value => value,
    value => DateTime.SpecifyKind(value, DateTimeKind.Utc));

/// <summary>Stores a polygon as JSON text: an ordered list of named lat/lng points.</summary>
public sealed class PolygonConverter() : ValueConverter<List<LatLng>, string>(
    value => JsonSerializer.Serialize(value, PolygonJson.Options),
    value => JsonSerializer.Deserialize<List<LatLng>>(value, PolygonJson.Options) ?? new List<LatLng>());

public sealed class PolygonComparer() : ValueComparer<List<LatLng>>(
    (left, right) => left!.SequenceEqual(right!),
    value => value.Aggregate(0, (hash, point) => HashCode.Combine(hash, point.GetHashCode())),
    value => value.ToList());

internal static class PolygonJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
}
