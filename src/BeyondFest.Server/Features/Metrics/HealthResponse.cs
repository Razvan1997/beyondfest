namespace BeyondFest.Server.Features.Metrics;

/// <summary>Answer of GET /health, used by the tunnel check and the smoke test.</summary>
public sealed record HealthResponse(string Status, string Version, DateTime Utc);
