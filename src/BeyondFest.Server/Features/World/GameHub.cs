using BeyondFest.Server.Features.Identity;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// The messages the server sends over <c>/hubs/game</c>. They are thin "X changed" notices with no
/// payload: the client answers by reading the authoritative snapshot again over REST.
/// The client mirror of these names is <c>client/src/api/hub.ts</c>.
/// </summary>
public interface IGameClient
{
    /// <summary>What participants can see on the map has changed.</summary>
    Task WorldChanged();

    /// <summary>Somebody's wealth changed: the leaderboard and the organizer's counters are out of date.</summary>
    Task LeaderboardChanged();

    /// <summary>A quest was published or closed, or somebody accepted or finished one.</summary>
    Task QuestsChanged();

    /// <summary>A duel this participant takes part in changed: a challenge, an answer, the result.</summary>
    Task DuelsChanged();

    /// <summary>
    /// An exchange for prizes changed: created, handed over at the stand, cancelled or refused.
    /// A participant gets it only for their own exchange; the organizer gets it for every exchange of the festival.
    /// </summary>
    Task ExchangeChanged();
}

/// <summary>The realtime channel. Clients only listen; every action goes through the REST API.</summary>
[Authorize]
public sealed class GameHub : Hub<IGameClient>
{
    public static string FestivalGroup(Guid festivalId) => $"festival:{festivalId:N}";

    /// <summary>The connections of one participant, for notices that concern only them.</summary>
    public static string PlayerGroup(Guid playerId) => $"player:{playerId:N}";

    /// <summary>The organizer's connections at one festival, for notices participants must not get.</summary>
    public static string OrganizerGroup(Guid festivalId) => $"organizer:{festivalId:N}";

    public override async Task OnConnectedAsync()
    {
        // The group comes from the validated token, never from something the client sends.
        if (Context.User?.FestivalId() is { } festivalId)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, FestivalGroup(festivalId));
            if (Context.User.IsInRole(AuthNames.AdminRole))
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, OrganizerGroup(festivalId));
            }
        }

        if (Context.User?.PlayerId() is { } playerId)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, PlayerGroup(playerId));
        }

        await base.OnConnectedAsync();
    }
}

/// <summary>Tells every connected client of a festival that something changed, after it is saved.</summary>
public sealed class WorldNotifier(IHubContext<GameHub, IGameClient> hub)
{
    public Task WorldChangedAsync(Guid festivalId) =>
        hub.Clients.Group(GameHub.FestivalGroup(festivalId)).WorldChanged();

    public Task LeaderboardChangedAsync(Guid festivalId) =>
        hub.Clients.Group(GameHub.FestivalGroup(festivalId)).LeaderboardChanged();

    public Task QuestsChangedAsync(Guid festivalId) =>
        hub.Clients.Group(GameHub.FestivalGroup(festivalId)).QuestsChanged();

    /// <summary>Tells only the participants of a duel.</summary>
    public Task DuelsChangedAsync(params Guid[] playerIds) =>
        hub.Clients.Groups(playerIds.Select(GameHub.PlayerGroup).ToList()).DuelsChanged();

    /// <summary>Tells only the participant whose exchange it is.</summary>
    public Task ExchangeChangedAsync(Guid playerId) =>
        hub.Clients.Group(GameHub.PlayerGroup(playerId)).ExchangeChanged();

    /// <summary>Tells the organizer's screens that an exchange at the festival changed. Other participants are not told.</summary>
    public Task ExchangeDeskChangedAsync(Guid festivalId) =>
        hub.Clients.Group(GameHub.OrganizerGroup(festivalId)).ExchangeChanged();
}
