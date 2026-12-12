using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace BeyondFest.Tests;

/// <summary>Hosts the real server in memory, on a throwaway SQLite file.</summary>
public sealed class ServerFactory : WebApplicationFactory<Program>
{
    private readonly string _databasePath = Path.Combine(Path.GetTempPath(), $"beyondfest-test-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Default", $"Data Source={_databasePath}");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        if (File.Exists(_databasePath))
        {
            File.Delete(_databasePath);
        }
    }
}

public sealed class HealthAndRoutingTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private sealed record Health(string Status, string Version, DateTime Utc);

    [Fact]
    public async Task Health_reports_ok_with_server_time_in_utc()
    {
        var client = factory.CreateClient();

        var health = await client.GetFromJsonAsync<Health>("/health");

        Assert.NotNull(health);
        Assert.Equal("ok", health.Status);
        Assert.False(string.IsNullOrWhiteSpace(health.Version));
        Assert.InRange(health.Utc, DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(1));
    }

    [Theory]
    [InlineData("/api/does-not-exist")]
    [InlineData("/hubs/does-not-exist")]
    public async Task Unknown_api_and_hub_paths_are_not_answered_by_the_spa_fallback(string path)
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
