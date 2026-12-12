using System.Threading.RateLimiting;
using BeyondFest.Server.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Identity;

public static class AuthSetup
{
    /// <summary>
    /// Sessions are JWTs signed by this server: a participant gets one by joining, the organizer by
    /// the password from the server configuration. Settings are read lazily so tests can override them.
    /// </summary>
    public static IServiceCollection AddBeyondFestAuth(this IServiceCollection services)
    {
        services.AddOptions<AuthSettings>().BindConfiguration("Auth");
        services.AddSingleton<TokenService>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<TokenService>((options, tokens) =>
            {
                // Claims keep the short names written in the token ("sub", "role", "festival").
                options.MapInboundClaims = false;
                options.TokenValidationParameters = tokens.ValidationParameters;
                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        // A browser cannot set the Authorization header on a WebSocket, so SignalR
                        // sends the token in the query string. Accepted only on hub paths.
                        var token = context.Request.Query["access_token"].ToString();
                        if (token.Length > 0 && context.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                        {
                            context.Token = token;
                        }

                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        // A well-signed token of a player that no longer exists (the demo data was
                        // recreated) is not a session: the client drops it and joins again.
                        var user = context.Principal;
                        if (user is null || !user.IsInRole(AuthNames.PlayerRole))
                        {
                            return;
                        }

                        var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                        var exists = user.PlayerId() is { } playerId
                            && await db.Players.AnyAsync(p => p.Id == playerId, context.HttpContext.RequestAborted);
                        if (!exists)
                        {
                            context.Fail("The player of this token no longer exists.");
                        }
                    },
                };
            });

        services.AddAuthorizationBuilder()
            .AddPolicy(AuthNames.PlayerPolicy, policy => policy.RequireRole(AuthNames.PlayerRole))
            .AddPolicy(AuthNames.AdminPolicy, policy => policy.RequireRole(AuthNames.AdminRole));

        // The organizer password is the only thing that can be guessed from outside: slow guessing down.
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(IdentityEndpoints.AdminLoginRateLimit, context =>
                RateLimitPartition.GetFixedWindowLimiter(
                    context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
        });

        return services;
    }
}
