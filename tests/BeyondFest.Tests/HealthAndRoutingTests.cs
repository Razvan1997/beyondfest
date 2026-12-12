using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using BeyondFest.Server.Features.Identity;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;

namespace BeyondFest.Tests;

/// <summary>
/// Hosts the real server in memory, on a throwaway SQLite file, with its own secrets and its own
/// web root, so the tests behave the same on any machine.
/// </summary>
public sealed class ServerFactory : WebApplicationFactory<Program>
{
    public const string AdminPassword = "test-organizer-password";
    public const string EventCode = "BF-DEMO";
    public const string SpaMarker = "beyondfest-test-spa-shell";

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    private static int _nicknameCounter;

    private Task<string>? _adminToken;

    private readonly string _root = Path.Combine(Path.GetTempPath(), $"beyondfest-test-{Guid.NewGuid():N}");

    /// <summary>Extra configuration for one isolated server (set before its first request).</summary>
    public Dictionary<string, string> Settings { get; } = [];

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        var webRoot = Path.Combine(_root, "wwwroot");
        Directory.CreateDirectory(webRoot);
        File.WriteAllText(Path.Combine(webRoot, "index.html"), $"<!doctype html><title>{SpaMarker}</title>");
        Directory.CreateDirectory(Path.Combine(webRoot, "models"));
        File.WriteAllBytes(Path.Combine(webRoot, "models", "test.glb"), "glTF"u8.ToArray());

        // The app shell is a marker file, so the tests do not depend on a client build being present.
        builder.ConfigureServices(services => services.PostConfigure<StaticFileOptions>(
            options => options.FileProvider = new PhysicalFileProvider(webRoot)));
        builder.UseSetting("ConnectionStrings:Default", $"Data Source={Path.Combine(_root, "test.db")}");
        builder.UseSetting("Auth:JwtSigningKey", "test-signing-key-0123456789-test-signing-key");
        builder.UseSetting("Auth:AdminPassword", AdminPassword);
        foreach (var (key, value) in Settings)
        {
            builder.UseSetting(key, value);
        }
    }

    /// <summary>A nickname no other test has used.</summary>
    public static string NewNickname() => $"Tester{Interlocked.Increment(ref _nicknameCounter)}";

    public HttpClient CreateClientWithToken(string token)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    public async Task<JoinResponse> JoinAsync(string? nickname = null)
    {
        var response = await CreateClient().PostAsJsonAsync(
            "/api/join", new JoinRequest(EventCode, nickname ?? NewNickname()));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JoinResponse>(Json))!;
    }

    /// <summary>
    /// The organizer's token for this server. Signed in once and reused: the sign-in route allows
    /// only a few attempts a minute, and a test class asks for it in every test.
    /// </summary>
    public Task<string> AdminTokenAsync() => _adminToken ??= SignInAsAdminAsync();

    private async Task<string> SignInAsAdminAsync()
    {
        var response = await CreateClient().PostAsJsonAsync("/api/admin/login", new AdminLoginRequest(AdminPassword));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AdminLoginResponse>(Json))!.Token;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(_root, recursive: true);
        }
        catch (IOException)
        {
            // A leftover temp folder must not fail a test run.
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
    [InlineData("/play")]
    [InlineData("/admin")]
    [InlineData("/play/ar-test")]
    public async Task Client_routes_are_answered_with_the_app_shell(string path)
    {
        var response = await factory.CreateClient().GetAsync(path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains(ServerFactory.SpaMarker, await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/api/does-not-exist")]
    [InlineData("/hubs/does-not-exist")]
    public async Task Unknown_api_and_hub_paths_are_not_answered_by_the_spa_fallback(string path)
    {
        var response = await factory.CreateClient().GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.DoesNotContain(ServerFactory.SpaMarker, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Model_files_are_served_as_models_not_as_the_app_shell()
    {
        var response = await factory.CreateClient().GetAsync("/models/test.glb");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("model/gltf-binary", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task The_game_hub_is_closed_without_a_session()
    {
        var response = await factory.CreateClient().PostAsync("/hubs/game/negotiate?negotiateVersion=1", content: null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
