using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Ai;
using BeyondFest.Server.Features.Crowd;
using BeyondFest.Server.Features.Duels;
using BeyondFest.Server.Features.Quests;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Metrics;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// One JSON shape everywhere (HTTP and SignalR), set in one place.
builder.Services.ConfigureHttpJsonOptions(options => ConfigureJson(options.SerializerOptions));
builder.Services.AddSignalR().AddJsonProtocol(options => ConfigureJson(options.PayloadSerializerOptions));

builder.Services.AddOpenApi();

// One error shape: a rejected or failed request answers with JSON, never with a stack trace.
builder.Services.AddProblemDetails();
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = false);

// The server clock is the only clock of the game; injected so tests can move it.
builder.Services.AddSingleton(TimeProvider.System);

builder.Services.AddBeyondFestAuth();
builder.Services.AddSingleton<WorldNotifier>();
builder.Services.AddSingleton<PresenceTracker>();
builder.Services.AddSingleton<CrowdTracker>();
builder.Services.AddSingleton<WaveLog>();
builder.Services.AddSingleton<StepTracker>();
builder.Services.AddSingleton<DuelStreaks>();
builder.Services.AddHostedService<DuelStreakSweeper>();
builder.Services.AddSingleton<IQuestGenerator, ScriptedQuestGenerator>();
builder.Services.Configure<GameSettings>(builder.Configuration.GetSection("Game"));

// The connection string is read when the context is first resolved, so tests can override it.
builder.Services.AddDbContext<AppDbContext>((services, options) =>
{
    var configuration = services.GetRequiredService<IConfiguration>();
    options.UseSqlite(configuration.GetConnectionString("Default") ?? "Data Source=beyondfest.db");
});

// Behind the public tunnel (ngrok / cloudflared) the original scheme and client IP arrive as headers.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

// The AR models are .glb files, a type the static file server does not serve by default.
builder.Services.Configure<StaticFileOptions>(options =>
{
    var contentTypes = new FileExtensionContentTypeProvider();
    contentTypes.Mappings[".glb"] = "model/gltf-binary";
    options.ContentTypeProvider = contentTypes;
});

var app = builder.Build();

// Refuse to start half-configured: missing secrets or a database from another build.
app.Services.GetRequiredService<TokenService>().EnsureConfigured();
app.InitializeDatabase();

// No forced HTTPS redirect: TLS ends at the tunnel, a redirect here would loop.
app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// The built React client is served from wwwroot (single origin for /, /api, /hubs, /health).
app.UseDefaultFiles();
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

var version = Assembly.GetExecutingAssembly()
    .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "dev";

app.MapGet("/health", () => new HealthResponse("ok", version, DateTime.UtcNow))
    .WithName("GetHealth");

app.MapIdentity();
app.MapWorld();
app.MapAdminWorld();
app.MapAdminFestival();
app.MapAdminZones();
app.MapAnnouncements();
app.MapClaims();
app.MapInventory();
app.MapQuests();
app.MapQuestPositions();
app.MapCrowd();
app.MapAdminQuests();
app.MapExchange();
app.MapDuels();
app.MapAdminPlayers();
app.MapClientLog();

app.MapHub<GameHub>("/hubs/game");

// SPA fallback goes last and must never answer for API or hub paths.
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallback("/hubs/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");

app.Run();

// camelCase names, numbers only as numbers, enums only as their names, and "required" means required:
// what the generated TypeScript types say is what the server accepts.
static void ConfigureJson(JsonSerializerOptions options)
{
    options.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.NumberHandling = JsonNumberHandling.Strict;
    options.RespectNullableAnnotations = true;
    options.RespectRequiredConstructorParameters = true;
    options.Converters.Add(new JsonStringEnumConverter(namingPolicy: null, allowIntegerValues: false));
}

/// <summary>Exposed so the test project can host the app with WebApplicationFactory.</summary>
public partial class Program;
