using System.Text.Json;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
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
            spawn.HasOne<Zone>().WithMany().HasForeignKey(s => s.ZoneId);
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
            grant.HasIndex(g => g.PlayerId);
            grant.HasOne<Festival>().WithMany().HasForeignKey(g => g.FestivalId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<Player>().WithMany().HasForeignKey(g => g.PlayerId).OnDelete(DeleteBehavior.Restrict);
            grant.HasOne<SpawnClaim>().WithMany().HasForeignKey(g => g.ClaimId).OnDelete(DeleteBehavior.Restrict);
        });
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
