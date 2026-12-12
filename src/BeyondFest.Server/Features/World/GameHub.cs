using Microsoft.AspNetCore.SignalR;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// Realtime channel at /hubs/game. The server pushes world and game changes to clients;
/// clients never send amounts, wealth or "I finished" through it (the server is authoritative).
/// </summary>
public sealed class GameHub : Hub;
