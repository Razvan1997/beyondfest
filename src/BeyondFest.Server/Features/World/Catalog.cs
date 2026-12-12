namespace BeyondFest.Server.Features.World;

/// <summary>What the organizer can put on the map.</summary>
public enum ResourceKind
{
    Chest,
    Collectible,
    Npc,
}

public enum Rarity
{
    Common,
    Rare,
    Epic,
    Legendary,
}

/// <summary>A collectible thing a player can own. Its value (in G) is what wealth is summed from.</summary>
public sealed record ItemDefinition(string Key, string Name, Rarity Rarity, int Value, string AssetKey);

/// <summary>
/// Something placeable: a chest (gives its item once per player), a collectible lying in the open,
/// or an NPC. <c>AssetKey</c> tells the client which 3D model to show.
/// </summary>
public sealed record ResourceDefinition(
    string Key, ResourceKind Kind, string Name, string AssetKey, string? ItemKey, int DefaultRadiusMeters);

/// <summary>
/// The fixed catalog of the demo festival. It lives in code, under stable keys: world placements,
/// prepared scenarios and inventories refer to these keys.
/// </summary>
public static class Catalog
{
    public static readonly IReadOnlyList<ItemDefinition> Items =
    [
        new("coin_bundle", "Teanc de monede", Rarity.Common, 100, "coin_bundle"),
        new("emerald", "Smarald", Rarity.Rare, 500, "emerald"),
        new("diamond", "Diamant", Rarity.Epic, 1500, "diamond"),
        new("crown", "Coroană", Rarity.Legendary, 5000, "crown"),
    ];

    public static readonly IReadOnlyList<ResourceDefinition> Resources =
    [
        new("chest_starter", ResourceKind.Chest, "Cufăr de început", "chest_starter", "coin_bundle", 30),
        new("chest_rare", ResourceKind.Chest, "Cufăr rar", "chest_rare", "emerald", 30),
        new("coin_bundle", ResourceKind.Collectible, "Teanc de monede", "coin_bundle", "coin_bundle", 20),
        new("emerald", ResourceKind.Collectible, "Smarald", "emerald", "emerald", 20),
        new("npc_dj", ResourceKind.Npc, "DJ Vortex", "npc_dj", null, 30),
        new("npc_explorer", ResourceKind.Npc, "Exploratoarea Mira", "npc_explorer", null, 30),
        new("npc_barista", ResourceKind.Npc, "Barista Leo", "npc_barista", null, 30),
    ];

    public static ResourceDefinition? FindResource(string key) =>
        Resources.FirstOrDefault(resource => resource.Key == key);

    public static ItemDefinition? FindItem(string? key) =>
        key is null ? null : Items.FirstOrDefault(item => item.Key == key);
}
