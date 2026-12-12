using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.World;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Identity;

/// <summary>What a participant types to enter a festival.</summary>
public sealed record JoinRequest(string EventCode, string Nickname);

/// <summary><c>Avatar</c> is null until the participant has made one: the client then opens the avatar editor.</summary>
public sealed record PlayerProfile(Guid Id, string Nickname, DateTime CreatedUtc, AvatarLook? Avatar);

/// <summary>
/// A new session: the token goes in the Authorization header of every later request.
/// The festival itself is read from <c>GET /api/world</c>, the same source used after a reconnect.
/// </summary>
public sealed record JoinResponse(string Token, DateTime ExpiresUtc, PlayerProfile Player);

public sealed record AdminLoginRequest(string Password);

public sealed record AdminLoginResponse(string Token, DateTime ExpiresUtc);

public static class IdentityEndpoints
{
    public const string AdminLoginRateLimit = "admin-login";

    public static void MapIdentity(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/join", Join).WithName("Join");
        app.MapDemoAccounts();

        // "Is my saved session still good?" — asked by the client when it loads.
        app.MapGet("/api/me", Me).WithName("GetMe").RequireAuthorization(AuthNames.PlayerPolicy);

        app.MapGet("/api/avatar/options", GetAvatarOptions).WithName("GetAvatarOptions").RequireAuthorization(AuthNames.PlayerPolicy);
        app.MapPost("/api/avatar", SaveAvatar).WithName("SaveAvatar").RequireAuthorization(AuthNames.PlayerPolicy);

        app.MapPost("/api/admin/login", AdminLogin)
            .WithName("AdminLogin")
            .Produces<ApiError>(StatusCodes.Status401Unauthorized)
            .RequireRateLimiting(AdminLoginRateLimit);
    }

    private static async Task<Results<Ok<JoinResponse>, BadRequest<ApiError>, NotFound<ApiError>, Conflict<ApiError>>> Join(
        JoinRequest request, AppDbContext db, TokenService tokens, TimeProvider time, WorldNotifier notifier, CancellationToken cancellation)
    {
        var eventCode = request.EventCode.Trim().ToUpperInvariant();
        var festival = await db.Festivals.AsNoTracking()
            .SingleOrDefaultAsync(f => f.EventCode == eventCode, cancellation);
        if (festival is null)
        {
            return TypedResults.NotFound(ApiError.Of(
                ApiErrorCode.EventNotFound, "Nu găsim niciun festival cu acest cod. Verifică-l și încearcă din nou."));
        }

        if (!Nicknames.TryNormalize(request.Nickname, out var nickname, out var normalized))
        {
            return TypedResults.BadRequest(ApiError.Of(
                ApiErrorCode.NicknameInvalid,
                $"Nickname-ul are între {Nicknames.MinLength} și {Nicknames.MaxLength} caractere: litere, cifre, „_”, „-” și „.”."));
        }

        var player = new Player
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            Nickname = nickname,
            NormalizedNickname = normalized,
            CreatedUtc = time.GetUtcNow().UtcDateTime,
        };

        // The demo accounts' nicknames (and lookalikes) are theirs even before anybody entered as them:
        // nobody can take one here and then be handed its session, or pass for it in a duel.
        if (DemoAccounts.IsReserved(festival.EventCode, normalized))
        {
            return TypedResults.Conflict(ApiError.Of(
                ApiErrorCode.NicknameTaken, "Nickname-ul e rezervat pentru conturile demo. Alege altul."));
        }

        // The UNIQUE index decides, not this check: two requests can pass it at the same time.
        var taken = await db.Players.AnyAsync(
            p => p.FestivalId == festival.Id && p.NormalizedNickname == normalized, cancellation);
        if (!taken)
        {
            db.Players.Add(player);
            try
            {
                await db.SaveChangesAsync(cancellation);
            }
            catch (DbUpdateException exception) when (exception.IsUniqueViolation())
            {
                db.Entry(player).State = EntityState.Detached;
                taken = true;
            }
        }

        if (taken)
        {
            return TypedResults.Conflict(new ApiError(
                ApiErrorCode.NicknameTaken,
                "Nickname-ul e deja folosit în acest festival.",
                await SuggestAsync(db, festival.Id, nickname, cancellation)));
        }

        // A new player changes the leaderboard and the organizer's counters. Told after it is saved.
        await notifier.LeaderboardChangedAsync(festival.Id);

        var token = tokens.IssueForPlayer(player.Id, festival.Id);
        return TypedResults.Ok(new JoinResponse(token.Value, token.ExpiresUtc, ToProfile(player)));
    }

    private static async Task<Results<Ok<PlayerProfile>, UnauthorizedHttpResult>> Me(
        ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        var player = user.PlayerId() is { } playerId
            ? await db.Players.AsNoTracking().SingleOrDefaultAsync(p => p.Id == playerId, cancellation)
            : null;

        return player is null ? TypedResults.Unauthorized() : TypedResults.Ok(ToProfile(player));
    }

    private static Ok<AvatarOptions> GetAvatarOptions() => TypedResults.Ok(Avatars.Options);

    /// <summary>
    /// Saves the participant's avatar; saving again replaces it. Only the server's own choices are
    /// accepted, so an avatar can never carry text or a colour somebody typed.
    /// </summary>
    private static async Task<Results<Ok<PlayerProfile>, BadRequest<ApiError>, UnauthorizedHttpResult>> SaveAvatar(
        AvatarLook request, ClaimsPrincipal user, AppDbContext db, WorldNotifier notifier, CancellationToken cancellation)
    {
        var player = user.PlayerId() is { } playerId
            ? await db.Players.SingleOrDefaultAsync(p => p.Id == playerId, cancellation)
            : null;
        if (player is null)
        {
            return TypedResults.Unauthorized();
        }

        if (!Avatars.IsValid(request))
        {
            return TypedResults.BadRequest(ApiError.Of(ApiErrorCode.AvatarInvalid, "Alege doar dintre opțiunile afișate."));
        }

        player.SetAvatar(request);
        await db.SaveChangesAsync(cancellation);

        // Avatars are shown in the leaderboard: the others read it again.
        await notifier.LeaderboardChangedAsync(player.FestivalId);
        return TypedResults.Ok(ToProfile(player));
    }

    private static Results<Ok<AdminLoginResponse>, JsonHttpResult<ApiError>> AdminLogin(
        AdminLoginRequest request, TokenService tokens)
    {
        if (!tokens.IsAdminPassword(request.Password))
        {
            return TypedResults.Json(
                ApiError.Of(ApiErrorCode.WrongPassword, "Parola nu e corectă. Verifică majusculele și încearcă din nou."),
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var token = tokens.IssueForAdmin(FestivalSeed.FestivalId);
        return TypedResults.Ok(new AdminLoginResponse(token.Value, token.ExpiresUtc));
    }

    private static async Task<List<string>> SuggestAsync(
        AppDbContext db, Guid festivalId, string nickname, CancellationToken cancellation)
    {
        var candidates = Nicknames.Candidates(nickname).ToList();
        var normalized = candidates.Select(Nicknames.Normalize).ToList();
        var used = await db.Players.AsNoTracking()
            .Where(p => p.FestivalId == festivalId && normalized.Contains(p.NormalizedNickname))
            .Select(p => p.NormalizedNickname)
            .ToListAsync(cancellation);

        return candidates.Where(candidate => !used.Contains(Nicknames.Normalize(candidate))).Take(2).ToList();
    }

    internal static PlayerProfile ToProfile(Player player) => new(player.Id, player.Nickname, player.CreatedUtc, player.Look());
}
