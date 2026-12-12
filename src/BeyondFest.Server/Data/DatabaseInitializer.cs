using System.Security.Cryptography;
using System.Text;
using BeyondFest.Server.Features.World;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Data;

/// <summary>
/// Creates the SQLite file and the demo festival. There are no migrations: the schema version is a
/// hash of the tables this build would create, kept in <c>PRAGMA user_version</c>. When it differs,
/// a development database is recreated from the seed; a release server refuses to start instead of
/// guessing. To reset the demo data in release: stop the server, delete the file, start it again.
/// </summary>
public static class DatabaseInitializer
{
    /// <summary>Bump when the seeded rows change in a way an existing database must not keep.</summary>
    public const int SeedVersion = 2;

    public static void InitializeDatabase(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("Database");
        var expected = ExpectedVersion(db);

        if (!db.Database.EnsureCreated())
        {
            var found = Convert.ToInt32(Scalar(db, "PRAGMA user_version;"));
            if (found != expected)
            {
                if (!app.Environment.IsDevelopment())
                {
                    throw new InvalidOperationException(
                        $"The database was created by another build (schema version {found}, this server needs {expected}). " +
                        "Stop the server, delete the database file to recreate the demo data, then start it again.");
                }

                logger.LogWarning(
                    "The database schema changed ({Found} -> {Expected}): recreating the development database from the seed.",
                    found, expected);
                db.Database.EnsureDeleted();
                db.Database.EnsureCreated();
            }
        }

        // WAL lets the admin and the phones read while a claim is being written.
        Scalar(db, "PRAGMA journal_mode = WAL;");

        var site = app.Configuration.GetSection("Festival").Get<FestivalSiteSettings>() ?? new FestivalSiteSettings();
        FestivalSeed.Apply(db, new LatLng(site.CenterLat, site.CenterLng));

        // Written last: a database whose seed failed is recreated at the next start.
        Scalar(db, $"PRAGMA user_version = {expected};");
    }

    /// <summary>A stable positive number for "the tables and seed of this build".</summary>
    private static int ExpectedVersion(AppDbContext db)
    {
        var description = $"{db.Database.GenerateCreateScript()}|seed:{SeedVersion}";
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(description));
        var version = BitConverter.ToInt32(hash, 0) & int.MaxValue;
        return version == 0 ? 1 : version;
    }

    private static object? Scalar(AppDbContext db, string sql)
    {
        db.Database.OpenConnection();
        try
        {
            using var command = db.Database.GetDbConnection().CreateCommand();
            command.CommandText = sql;
            return command.ExecuteScalar();
        }
        finally
        {
            db.Database.CloseConnection();
        }
    }
}

public static class DbErrors
{
    // SQLite's extended result codes. The plain code (19) also covers foreign keys, CHECKs and
    // triggers, which are real errors and must not be read as "the row already exists".
    private const int SqliteConstraintUnique = 2067;
    private const int SqliteConstraintPrimaryKey = 1555;

    /// <summary>
    /// True when a save failed on a UNIQUE or PRIMARY KEY constraint: the row already exists,
    /// so the caller answers with the existing result instead of an error.
    /// </summary>
    public static bool IsUniqueViolation(this DbUpdateException exception) =>
        exception.InnerException is SqliteException { SqliteExtendedErrorCode: SqliteConstraintUnique or SqliteConstraintPrimaryKey };
}
