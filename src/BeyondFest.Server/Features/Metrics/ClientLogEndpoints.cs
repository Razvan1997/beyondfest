using System.Collections.Concurrent;

namespace BeyondFest.Server.Features.Metrics;

/// <summary>An event reported by a browser during development (an error, an AR session state).</summary>
public sealed record ClientLogRequest(string Kind, string Message, string? Detail, string? Url);

/// <summary>A reported event as kept by the server, stamped with server time.</summary>
public sealed record ClientLogEntry(DateTime Utc, string Kind, string Message, string? Detail, string? Url, string UserAgent);

/// <summary>
/// Development-only diagnostics: the demo phone is not attached to the development machine, so the
/// client posts its own errors here. Kept in memory (last 200), never persisted, never mapped in release.
/// </summary>
public static class ClientLogEndpoints
{
    private const int Capacity = 200;
    private static readonly ConcurrentQueue<ClientLogEntry> Entries = new();

    public static void MapClientLog(this WebApplication app)
    {
        if (!app.Environment.IsDevelopment())
        {
            return;
        }

        app.MapPost("/api/dev/client-log", (ClientLogRequest request, HttpContext context, ILoggerFactory loggers) =>
        {
            var entry = new ClientLogEntry(
                DateTime.UtcNow,
                Truncate(request.Kind, 40) ?? "unknown",
                Truncate(request.Message, 500) ?? string.Empty,
                Truncate(request.Detail, 2000),
                Truncate(request.Url, 300),
                Truncate(context.Request.Headers.UserAgent.ToString(), 300) ?? string.Empty);

            Entries.Enqueue(entry);
            while (Entries.Count > Capacity && Entries.TryDequeue(out _))
            {
            }

            loggers.CreateLogger("ClientLog").LogInformation(
                "[client] {Kind}: {Message} | {Detail} | {Url}", entry.Kind, entry.Message, entry.Detail, entry.Url);

            return TypedResults.NoContent();
        }).WithName("PostClientLog");

        app.MapGet("/api/dev/client-log", () => Entries.ToArray()).WithName("GetClientLog");
    }

    private static string? Truncate(string? value, int max) =>
        value is null || value.Length <= max ? value : value[..max];
}
