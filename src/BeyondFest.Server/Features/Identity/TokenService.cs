using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace BeyondFest.Server.Features.Identity;

/// <summary>
/// Server-only secrets (section "Auth"). They come from <c>dotnet user-secrets</c> in development and
/// from environment variables in release (<c>Auth__JwtSigningKey</c>, <c>Auth__AdminPassword</c>);
/// never from a file in git.
/// </summary>
public sealed class AuthSettings
{
    public string JwtSigningKey { get; set; } = string.Empty;

    public string AdminPassword { get; set; } = string.Empty;

    /// <summary>How long a session lasts. A week: a token from the build day must still work at the demo.</summary>
    public int TokenHours { get; set; } = 168;
}

public readonly record struct IssuedToken(string Value, DateTime ExpiresUtc);

/// <summary>Names used in tokens and in authorization policies.</summary>
public static class AuthNames
{
    public const string Issuer = "beyondfest";
    public const string PlayerRole = "player";
    public const string AdminRole = "admin";
    public const string PlayerPolicy = "Player";
    public const string AdminPolicy = "Admin";
    public const string SubjectClaim = "sub";
    public const string RoleClaim = "role";
    public const string FestivalClaim = "festival";
}

/// <summary>Issues and describes the session tokens. Identity always comes from a token signed here.</summary>
public sealed class TokenService(IOptions<AuthSettings> options, TimeProvider time)
{
    private const int MinKeyLength = 32;
    private const int MinPasswordLength = 8;

    private readonly AuthSettings _settings = options.Value;
    private readonly JsonWebTokenHandler _handler = new();

    /// <summary>Fails at startup, with the fix in the message, instead of failing on the first login.</summary>
    public void EnsureConfigured()
    {
        if (_settings.JwtSigningKey.Length < MinKeyLength)
        {
            throw new InvalidOperationException(
                $"Auth:JwtSigningKey is missing or shorter than {MinKeyLength} characters. In development run " +
                "'dotnet user-secrets set \"Auth:JwtSigningKey\" \"<random text>\" --project src/BeyondFest.Server'; " +
                "in release set the environment variable Auth__JwtSigningKey.");
        }

        if (_settings.AdminPassword.Length < MinPasswordLength)
        {
            throw new InvalidOperationException(
                $"Auth:AdminPassword is missing or shorter than {MinPasswordLength} characters. In development run " +
                "'dotnet user-secrets set \"Auth:AdminPassword\" \"<password>\" --project src/BeyondFest.Server'; " +
                "in release set the environment variable Auth__AdminPassword.");
        }
    }

    public TokenValidationParameters ValidationParameters => new()
    {
        ValidateIssuer = true,
        ValidIssuer = AuthNames.Issuer,
        ValidateAudience = true,
        ValidAudience = AuthNames.Issuer,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = SigningKey,
        ValidateLifetime = true,
        ClockSkew = TimeSpan.FromMinutes(1),
        NameClaimType = AuthNames.SubjectClaim,
        RoleClaimType = AuthNames.RoleClaim,
    };

    public IssuedToken IssueForPlayer(Guid playerId, Guid festivalId) =>
        Issue(playerId.ToString(), AuthNames.PlayerRole, festivalId);

    public IssuedToken IssueForAdmin(Guid festivalId) =>
        Issue(AuthNames.AdminRole, AuthNames.AdminRole, festivalId);

    /// <summary>Compares in constant time, on hashes, so the answer does not leak length or prefix.</summary>
    public bool IsAdminPassword(string candidate) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(candidate)),
            SHA256.HashData(Encoding.UTF8.GetBytes(_settings.AdminPassword)));

    private SymmetricSecurityKey SigningKey => new(Encoding.UTF8.GetBytes(_settings.JwtSigningKey));

    private IssuedToken Issue(string subject, string role, Guid festivalId)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var expires = now.AddHours(_settings.TokenHours);
        var token = _handler.CreateToken(new SecurityTokenDescriptor
        {
            Issuer = AuthNames.Issuer,
            Audience = AuthNames.Issuer,
            Subject = new ClaimsIdentity(
            [
                new Claim(AuthNames.SubjectClaim, subject),
                new Claim(AuthNames.RoleClaim, role),
                new Claim(AuthNames.FestivalClaim, festivalId.ToString()),
            ]),
            IssuedAt = now,
            NotBefore = now,
            Expires = expires,
            SigningCredentials = new SigningCredentials(SigningKey, SecurityAlgorithms.HmacSha256),
        });

        return new IssuedToken(token, expires);
    }
}

/// <summary>Reads the caller's identity from the validated token, never from the request body or route.</summary>
public static class CurrentUser
{
    public static Guid? PlayerId(this ClaimsPrincipal user) =>
        user.IsInRole(AuthNames.PlayerRole) && Guid.TryParse(user.FindFirstValue(AuthNames.SubjectClaim), out var id)
            ? id
            : null;

    public static Guid? FestivalId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(AuthNames.FestivalClaim), out var id) ? id : null;
}
