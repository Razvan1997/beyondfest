namespace BeyondFest.Server.Features.World;

/// <summary>
/// A short note the organizer pins on the map ("fii aici la 22:00, cântă …"). It is text at a
/// point: it gives nothing, unlocks nothing and is the same for every participant.
/// </summary>
public sealed class Announcement
{
    /// <summary>Long enough for one sentence, short enough to be read on a map.</summary>
    public const int MaxTextLength = 120;

    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public required string Text { get; set; }

    public double Lat { get; set; }

    public double Lng { get; set; }

    /// <summary>The zone the point fell in when it was pinned, or null when it is between zones.</summary>
    public Guid? ZoneId { get; set; }

    /// <summary>From when participants see it, or null: at once.</summary>
    public DateTime? VisibleFromUtc { get; set; }

    /// <summary>Until when participants see it, or null: until the organizer removes it.</summary>
    public DateTime? VisibleUntilUtc { get; set; }

    public DateTime CreatedUtc { get; set; }

    /// <summary>Whether participants see it at this moment of the server's clock.</summary>
    public bool IsVisibleAt(DateTime nowUtc) =>
        (VisibleFromUtc is not { } from || from <= nowUtc) && (VisibleUntilUtc is not { } until || nowUtc < until);
}
