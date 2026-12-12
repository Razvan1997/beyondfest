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

    // The avatar's look, chosen at onboarding: keys and colours from the server's lists, all null
    // until then. Saved together, by SetAvatar.
    public string? AvatarSkinColor { get; set; }

    public string? AvatarHair { get; set; }

    public string? AvatarHairColor { get; set; }

    public string? AvatarOutfit { get; set; }

    public string? AvatarOutfitColor { get; set; }

    public string? AvatarAccessory { get; set; }

    /// <summary>Null until the participant has made an avatar.</summary>
    public AvatarLook? Look() =>
        AvatarSkinColor is null || AvatarHair is null || AvatarHairColor is null
        || AvatarOutfit is null || AvatarOutfitColor is null || AvatarAccessory is null
            ? null
            : new AvatarLook(AvatarSkinColor, AvatarHair, AvatarHairColor, AvatarOutfit, AvatarOutfitColor, AvatarAccessory);

    public void SetAvatar(AvatarLook look)
    {
        AvatarSkinColor = look.SkinColor;
        AvatarHair = look.Hair;
        AvatarHairColor = look.HairColor;
        AvatarOutfit = look.Outfit;
        AvatarOutfitColor = look.OutfitColor;
        AvatarAccessory = look.Accessory;
    }
}
