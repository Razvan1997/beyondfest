using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Quests;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.World;

/// <summary>Where the centre of the festival site should be from now on.</summary>
public sealed record MoveFestivalRequest(LatLng Position);

public static class AdminFestivalEndpoints
{
    /// <summary>Near the poles a metre of longitude is too small for the site's shapes to mean anything.</summary>
    private const double MaxLatitude = 85;

    public static void MapAdminFestival(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapPost("/festival/move", Move).WithName("MoveFestival");
    }

    /// <summary>
    /// Brings the whole site to a new centre: the perimeter, the zones, every placed resource, the
    /// notes pinned on the map and the positions of quest drafts keep their place relative to the
    /// centre, in metres. One save,
    /// so participants never see zones in one place and resources in another.
    /// </summary>
    private static async Task<Results<Ok<AdminWorldResponse>, BadRequest<ApiError>, UnauthorizedHttpResult>> Move(
        MoveFestivalRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, WorldNotifier notifier,
        CancellationToken cancellation)
    {
        var session = await WorldEndpoints.LoadFestivalAsync(user, db, cancellation);
        if (session is null)
        {
            return TypedResults.Unauthorized();
        }

        if (request.Position is not { } to
            || !double.IsFinite(to.Lat) || !double.IsFinite(to.Lng)
            || Math.Abs(to.Lat) > MaxLatitude || Math.Abs(to.Lng) > 180)
        {
            return TypedResults.BadRequest(ApiError.Of(
                ApiErrorCode.FestivalPositionInvalid, "Poziția nu e una validă pentru festival."));
        }

        // One write lock from the first read to the save (SQLite takes it at once): a double tap, a
        // placement or an approval at the same moment waits instead of mixing old and new positions.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var festival = await db.Festivals.Include(f => f.Zones).SingleAsync(f => f.Id == session.Id, cancellation);
        var from = new LatLng(festival.CenterLat, festival.CenterLng);
        LatLng Moved(LatLng point) => Geo.Rebase(point, from, to);

        festival.CenterLat = to.Lat;
        festival.CenterLng = to.Lng;
        festival.Perimeter = festival.Perimeter.Select(Moved).ToList();
        foreach (var zone in festival.Zones)
        {
            zone.Polygon = zone.Polygon.Select(Moved).ToList();
        }

        var spawns = await db.Spawns.Where(spawn => spawn.FestivalId == festival.Id).ToListAsync(cancellation);
        foreach (var spawn in spawns)
        {
            var moved = Moved(new LatLng(spawn.Lat, spawn.Lng));
            spawn.Lat = moved.Lat;
            spawn.Lng = moved.Lng;
        }

        var announcements = await db.Announcements.Where(note => note.FestivalId == festival.Id).ToListAsync(cancellation);
        foreach (var note in announcements)
        {
            var moved = Moved(new LatLng(note.Lat, note.Lng));
            note.Lat = moved.Lat;
            note.Lng = moved.Lng;
        }

        // A draft names exact positions too: one waiting for a decision must still fall in its zone.
        var drafts = await db.QuestDrafts.Where(draft => draft.FestivalId == festival.Id).ToListAsync(cancellation);
        foreach (var draft in drafts)
        {
            var content = QuestDrafts.Read(draft.ContentJson);
            draft.ContentJson = QuestDrafts.Write(content with
            {
                Objective = content.Objective with { Positions = content.Objective.Positions.Select(Moved).ToList() },
            });
        }

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);
        await notifier.WorldChangedAsync(festival.Id);

        return TypedResults.Ok(await AdminWorldEndpoints.SnapshotAsync(festival, db, time, cancellation));
    }
}
