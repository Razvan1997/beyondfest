namespace BeyondFest.Server.Features.Identity;

/// <summary>A participant of one festival. No account and no personal data: only a nickname.</summary>
public sealed class Player
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public required string Nickname { get; set; }

    /// <summary>Upper-case nickname; unique per festival (enforced by a database index).</summary>
    public required string NormalizedNickname { get; set; }

    public DateTime CreatedUtc { get; set; }
}
