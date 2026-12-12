namespace BeyondFest.Server.Features.Identity;

/// <summary>
/// How a participant's avatar looks. Every value is a key or a colour from the server's lists
/// (<c>GET /api/avatar/options</c>): nothing is free text, so there is nothing to moderate.
/// </summary>
public sealed record AvatarLook(string SkinColor, string Hair, string HairColor, string Outfit, string OutfitColor, string Accessory);

/// <summary>One choice of a list, with the name shown to the participant.</summary>
public sealed record AvatarChoice(string Key, string Name);

/// <summary>Everything an avatar can be made of, and the look the editor starts from. Colours are <c>#rrggbb</c>.</summary>
public sealed record AvatarOptions(
    IReadOnlyList<string> SkinColors,
    IReadOnlyList<AvatarChoice> Hair,
    IReadOnlyList<string> HairColors,
    IReadOnlyList<AvatarChoice> Outfits,
    IReadOnlyList<string> OutfitColors,
    IReadOnlyList<AvatarChoice> Accessories,
    AvatarLook Default);

/// <summary>
/// The avatar parts of the demo festival. The keys are also the names of the 3D parts in the client
/// (<c>client/src/play/models/avatar</c>): a new key needs its model there.
/// </summary>
public static class Avatars
{
    public static readonly AvatarOptions Options = new(
        SkinColors: ["#f2c9a5", "#d9a273", "#a86f47", "#6b4226"],
        Hair:
        [
            new("short", "Scurt"), new("long", "Lung"), new("curly", "Creț"),
            new("bun", "Coc"), new("mohawk", "Creastă"), new("bald", "Fără păr"),
        ],
        HairColors: ["#1d1b1a", "#5a3b24", "#e3c06a", "#b5462f", "#cdf551", "#f27ab0"],
        Outfits: [new("tshirt", "Tricou"), new("hoodie", "Hanorac"), new("tanktop", "Maiou"), new("jacket", "Geacă")],
        OutfitColors: ["#2a2d33", "#cdf551", "#f2c14e", "#8b6cf0", "#f4f4f0", "#ff7a5c"],
        Accessories:
        [
            new("none", "Fără"), new("sunglasses", "Ochelari de soare"), new("cap", "Șapcă"),
            new("headphones", "Căști"), new("flower_crown", "Coroniță de flori"), new("glow_necklace", "Colier luminos"),
        ],
        Default: new AvatarLook("#d9a273", "short", "#1d1b1a", "tshirt", "#cdf551", "none"));

    /// <summary>True only when every part is one of the server's choices, written exactly as in the lists.</summary>
    public static bool IsValid(AvatarLook look) =>
        Options.SkinColors.Contains(look.SkinColor)
        && Options.Hair.Any(choice => choice.Key == look.Hair)
        && Options.HairColors.Contains(look.HairColor)
        && Options.Outfits.Any(choice => choice.Key == look.Outfit)
        && Options.OutfitColors.Contains(look.OutfitColor)
        && Options.Accessories.Any(choice => choice.Key == look.Accessory);
}
