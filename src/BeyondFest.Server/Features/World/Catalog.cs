namespace BeyondFest.Server.Features.World;

/// <summary>What the organizer can put on the map.</summary>
public enum ResourceKind
{
    Chest,
    Collectible,
    Npc,
}

/// <summary>
/// Something placeable: a chest (gives its content once per player), tokens lying in the open, or an
/// NPC. <c>AssetKey</c> tells the client which 3D model to show. A chest's content is chosen by the
/// organizer when it is placed; the defaults here are what the catalog proposes.
/// </summary>
public sealed record ResourceDefinition(
    string Key,
    ResourceKind Kind,
    string Name,
    string AssetKey,
    int DefaultRadiusMeters,
    int DefaultTokens = 0,
    string? DefaultPrizeKey = null);

/// <summary>
/// A real-world prize an organizer gives through the game (a voucher, an object from a sponsor).
/// It is not counted in tokens: it never adds to wealth or to the leaderboard. It is picked up once,
/// at <c>PickupZoneKey</c>. In the demo every prize is fictional and labelled.
/// <c>AssetKey</c>: the picture and 3D model it is shown with.
/// </summary>
public sealed record PrizeDefinition(
    string Key, string Name, string Sponsor, string PickupZoneKey, bool IsDemo, int Stock, string AssetKey);

/// <summary>
/// The fixed catalog of the demo festival. It lives in code, under stable keys: world placements,
/// prepared scenarios and inventories refer to these keys.
/// </summary>
public static class Catalog
{
    /// <summary>The festival's token ("jeton"): what chests give and what wealth is counted in.</summary>
    public const string TokenKey = "token";

    public const string TokenName = "Jetoane";

    /// <summary>The picture of a pile of tokens (the same asset as the tokens lying on the map).</summary>
    public const string TokenAssetKey = "coin_bundle";

    /// <summary>How many tokens the organizer may put in one chest.</summary>
    public const int MinChestTokens = 1;

    public const int MaxChestTokens = 100;

    /// <summary>How many participants the organizer may let open one chest, when it sets a limit.</summary>
    public const int MinChestClaims = 1;

    public const int MaxChestClaims = 10_000;

    public static readonly IReadOnlyList<ResourceDefinition> Resources =
    [
        new("chest_starter", ResourceKind.Chest, "Cufăr de început", "chest_starter", 30, DefaultTokens: 5),
        new("chest_rare", ResourceKind.Chest, "Cufăr rar", "chest_rare", 30, DefaultTokens: 20),
        // The chest at the (fictional) partner's stand: tokens plus a demo prize, while stock lasts.
        new("chest_sponsor", ResourceKind.Chest, "Cufărul partenerului", "chest_rare", 30, DefaultTokens: 10, DefaultPrizeKey: "coffee_voucher"),
        new("coin_bundle", ResourceKind.Collectible, "Teanc de jetoane", "coin_bundle", 20, DefaultTokens: 2),
        new("npc_dj", ResourceKind.Npc, "DJ Vortex", "npc_dj", 30),
        new("npc_explorer", ResourceKind.Npc, "Exploratoarea Mira", "npc_explorer", 30),
        new("npc_barista", ResourceKind.Npc, "Barista Leo", "npc_barista", 30),
    ];

    /// <summary>Fictional prizes of fictional sponsors, for the demo.</summary>
    public static readonly IReadOnlyList<PrizeDefinition> Prizes =
    [
        new("coffee_voucher", "Voucher de cafea", "Boabe & Bas", "prize-point", IsDemo: true, Stock: 20, AssetKey: "voucher"),
        new("festival_tshirt", "Tricou de festival", "BeyondFest Demo", "prize-point", IsDemo: true, Stock: 10, AssetKey: "tshirt"),
        new("soft_drink", "Băutură răcoritoare", "Fresh Corner", "prize-point", IsDemo: true, Stock: 30, AssetKey: "drink"),
        new("festival_cap", "Șapcă de festival", "BeyondFest Demo", "prize-point", IsDemo: true, Stock: 15, AssetKey: "cap"),
        new("festival_wristband", "Brățară de festival", "BeyondFest Demo", "prize-point", IsDemo: true, Stock: 40, AssetKey: "wristband"),
    ];

    public static PrizeDefinition? FindPrize(string? key) =>
        key is null ? null : Prizes.FirstOrDefault(prize => prize.Key == key);

    public static ResourceDefinition? FindResource(string key) =>
        Resources.FirstOrDefault(resource => resource.Key == key);
}
