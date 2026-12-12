using System.Text.Json;
using BeyondFest.Server.Features.Identity;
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
            spawn.Property(s => s.Status).HasConversion<string>();
            spawn.HasOne<Festival>().WithMany().HasForeignKey(s => s.FestivalId);
            spawn.HasOne<Zone>().WithMany().HasForeignKey(s => s.ZoneId);
        });

        modelBuilder.Entity<Player>(player =>
        {
            player.HasIndex(p => new { p.FestivalId, p.NormalizedNickname }).IsUnique();
            player.HasOne<Festival>().WithMany().HasForeignKey(p => p.FestivalId);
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
