using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// An announcement pinned on the map. Participants receive only the ones visible at that moment;
/// the organizer receives all of them, with the hours they are shown between.
/// </summary>
public sealed record AnnouncementView(
    Guid Id, string Text, LatLng Position, Guid? ZoneId, DateTime? VisibleFromUtc, DateTime? VisibleUntilUtc, DateTime CreatedUtc);

/// <summary>The limits the server enforces on an announcement.</summary>
public sealed record AnnouncementRules(int MaxTextLength);

/// <summary>
/// What to write and where. The hours are moments in UTC; left out, the announcement shows at once
/// and stays until the organizer removes it.
/// </summary>
public sealed record CreateAnnouncementRequest(
    string Text, LatLng Position, DateTime? VisibleFromUtc = null, DateTime? VisibleUntilUtc = null);

public sealed record RemoveAnnouncementRequest(Guid AnnouncementId);

public static class AnnouncementEndpoints
{
    public static void MapAnnouncements(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapPost("/announcements", Create).WithName("CreateAnnouncement");
        admin.MapPost("/announcements/remove", Remove).WithName("RemoveAnnouncement");
    }

    /// <summary>Pins an announcement. It is live as soon as it is saved: there is no draft step for a note.</summary>
    private static async Task<Results<Ok<AdminWorldResponse>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> Create(
        CreateAnnouncementRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        // One line of text: line breaks and tabs become spaces, the ends are trimmed.
        var text = string.Join(' ', (request.Text ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (text.Length == 0)
        {
            return Invalid("Scrie textul anunțului.");
        }

        if (text.Length > Announcement.MaxTextLength)
        {
            return Invalid($"Anunțul poate avea cel mult {Announcement.MaxTextLength} de caractere (are {text.Length}).");
        }

        if (request.VisibleFromUtc is { Kind: DateTimeKind.Unspecified } || request.VisibleUntilUtc is { Kind: DateTimeKind.Unspecified })
        {
            return Invalid("Orele trebuie trimise ca momente UTC (ISO 8601, cu „Z”).");
        }

        var now = time.GetUtcNow().UtcDateTime;
        var from = request.VisibleFromUtc?.ToUniversalTime();
        var until = request.VisibleUntilUtc?.ToUniversalTime();
        if (from is not null && until is not null && until <= from)
        {
            return Invalid("Ora până la care se vede anunțul trebuie să fie după ora de la care se vede.");
        }

        if (until is not null && until <= now)
        {
            return Invalid("Ora până la care se vede anunțul a trecut deja.");
        }

        if (!Geo.IsInside(request.Position, festival.Perimeter))
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(
                ApiErrorCode.AnnouncementOutsideFestival, "Anunțul trebuie pus în interiorul festivalului."));
        }

        var zone = festival.Zones
            .Where(candidate => candidate.IsActive)
            .OrderBy(candidate => candidate.SortOrder)
            .FirstOrDefault(candidate => Geo.IsInside(request.Position, candidate.Polygon));

        db.Announcements.Add(new Announcement
        {
            Id = Guid.NewGuid(),
            FestivalId = festival.Id,
            Text = text,
            Lat = request.Position.Lat,
            Lng = request.Position.Lng,
            ZoneId = zone?.Id,
            VisibleFromUtc = from,
            VisibleUntilUtc = until,
            CreatedUtc = now,
        });
        await db.SaveChangesAsync(cancellation);

        // Told even when it shows later: the participants' maps learn when to look again.
        await notifier.WorldChangedAsync(festival.Id);
        return TypedResults.Ok(await AdminWorldEndpoints.SnapshotAsync(festival, db, time, cancellation));
    }

    private static async Task<Results<Ok<AdminWorldResponse>, NotFound<ApiError>, UnauthorizedHttpResult>> Remove(
        RemoveAnnouncementRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        var festival = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (festival is null)
        {
            return TypedResults.Unauthorized();
        }

        var removed = await db.Announcements
            .Where(announcement => announcement.Id == request.AnnouncementId && announcement.FestivalId == festival.Id)
            .ExecuteDeleteAsync(cancellation);
        if (removed == 0)
        {
            return TypedResults.NotFound(ApiError.Of(ApiErrorCode.AnnouncementNotFound, "Anunțul nu mai e pe hartă."));
        }

        await notifier.WorldChangedAsync(festival.Id);
        return TypedResults.Ok(await AdminWorldEndpoints.SnapshotAsync(festival, db, time, cancellation));
    }

    /// <summary>Every announcement of the festival, oldest first.</summary>
    public static async Task<List<Announcement>> LoadAsync(AppDbContext db, Guid festivalId, CancellationToken cancellation) =>
        await db.Announcements.AsNoTracking()
            .Where(announcement => announcement.FestivalId == festivalId)
            .OrderBy(announcement => announcement.CreatedUtc)
            .ToListAsync(cancellation);

    public static AnnouncementView ToView(Announcement announcement) => new(
        announcement.Id,
        announcement.Text,
        new LatLng(announcement.Lat, announcement.Lng),
        announcement.ZoneId,
        announcement.VisibleFromUtc,
        announcement.VisibleUntilUtc,
        announcement.CreatedUtc);

    private static UnprocessableEntity<ApiError> Invalid(string message) =>
        TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.AnnouncementInvalid, message));
}
