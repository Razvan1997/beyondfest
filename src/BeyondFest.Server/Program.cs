using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Metrics;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// One JSON shape everywhere: camelCase properties, enums as strings (HTTP and SignalR).
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

builder.Services.AddOpenApi();

builder.Services.AddSignalR().AddJsonProtocol(options =>
{
    options.PayloadSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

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

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();
}

// No forced HTTPS redirect: TLS ends at the tunnel, a redirect here would loop.
app.UseForwardedHeaders();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// The built React client is served from wwwroot (single origin for /, /api, /hubs, /health).
app.UseDefaultFiles();
app.UseStaticFiles();

var version = Assembly.GetExecutingAssembly()
    .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "dev";

app.MapGet("/health", () => new HealthResponse("ok", version, DateTime.UtcNow))
    .WithName("GetHealth");

app.MapClientLog();

app.MapHub<GameHub>("/hubs/game");

// SPA fallback goes last and must never answer for API or hub paths.
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallback("/hubs/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");

app.Run();

/// <summary>Exposed so the test project can host the app with WebApplicationFactory.</summary>
public partial class Program;
