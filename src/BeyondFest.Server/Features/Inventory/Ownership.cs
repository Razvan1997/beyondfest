namespace BeyondFest.Server.Features.Inventory;

/// <summary>
/// One player took one placed resource. The UNIQUE index on (spawn, player) is what makes it happen
/// once: a second request, even a simultaneous one, cannot create a second row.
/// </summary>
public sealed class SpawnClaim
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid SpawnId { get; set; }

    public Guid PlayerId { get; set; }

    public DateTime ClaimedUtc { get; set; }

    /// <summary>
    /// True when the position that unlocked it was chosen on the map ("demo location") and not read
    /// from the GPS. Kept so the organizer's numbers can say how many claims were simulated.
    /// The position itself is never stored.
    /// </summary>
    public bool ViaDemoLocation { get; set; }
}

/// <summary>
/// One entry of the player's token ledger: tokens received at once (a chest, a quest, a duel won)
/// or given away at once (a duel lost, an exchange for prizes; then the value is negative).
/// A player's wealth is the sum of the values of these rows; there is no stored score anywhere.
/// </summary>
public sealed class InventoryItem
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid PlayerId { get; set; }

    /// <summary>What it is: the festival's token.</summary>
    public required string ItemKey { get; set; }

    /// <summary>How many tokens this entry adds (or, when negative, takes away), fixed when it was written.</summary>
    public int Value { get; set; }

    /// <summary>The claim that granted it; null when it came from somewhere else (a quest, a duel).</summary>
    public Guid? ClaimId { get; set; }

    /// <summary>The finished quest that granted it as its reward, or null.</summary>
    public Guid? QuestId { get; set; }

    /// <summary>The settled duel this entry pays or charges, or null. One entry per duel and player (UNIQUE).</summary>
    public Guid? DuelId { get; set; }

    /// <summary>The confirmed exchange for prizes this entry charges, or null. One entry per exchange and player (UNIQUE).</summary>
    public Guid? RedemptionId { get; set; }

    public DateTime AcquiredUtc { get; set; }
}

/// <summary>
/// Tokens a player still owns but cannot use for anything else: the stake of a duel that is not
/// settled, or an exchange for prizes waiting at the stand. What a player can stake or exchange is
/// wealth minus the sum of these rows. The row is deleted in the same transaction that settles or
/// cancels what it was held for.
/// </summary>
public sealed class TokenHold
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid PlayerId { get; set; }

    public int Amount { get; set; }

    /// <summary>The duel it is the stake of (one hold per duel and player, UNIQUE), or null.</summary>
    public Guid? DuelId { get; set; }

    /// <summary>The exchange for prizes it is reserved for (one hold per exchange, UNIQUE), or null.</summary>
    public Guid? RedemptionId { get; set; }

    public DateTime CreatedUtc { get; set; }
}

/// <summary>How many pieces of a real-world prize the organizer has, and how many were given out.</summary>
public sealed class PrizeStock
{
    public Guid FestivalId { get; set; }

    /// <summary>Key of the prize in the catalog.</summary>
    public required string PrizeKey { get; set; }

    public int Total { get; set; }

    /// <summary>Only ever raised by a conditional update that checks it is still below <see cref="Total"/>.</summary>
    public int Granted { get; set; }
}

/// <summary>
/// One real-world prize a player holds (a voucher, an object), to be picked up once. Prizes live
/// apart from the token ledger: they are not counted in tokens, so they never add to wealth.
/// It can change owner only as the stake of a settled duel.
/// </summary>
public sealed class PrizeGrant
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid PlayerId { get; set; }

    public required string PrizeKey { get; set; }

    /// <summary>The claim that won it (UNIQUE: a claim gives at most one prize); null for a quest reward.</summary>
    public Guid? ClaimId { get; set; }

    /// <summary>The finished quest that gave it as its reward, or null.</summary>
    public Guid? QuestId { get; set; }

    /// <summary>
    /// The one-time code the staff checks at pick-up. Unique in the festival. It is not part of any
    /// response yet: it is shown only inside the pick-up zone (slice <c>prize-pickup</c>).
    /// </summary>
    public required string PickupCode { get; set; }

    public DateTime GrantedUtc { get; set; }

    /// <summary>Set when the organizer's staff hands the prize over.</summary>
    public DateTime? PickedUpUtc { get; set; }

    /// <summary>The unsettled duel it is staked in, or null. While set it cannot be staked, exchanged or handed over.</summary>
    public Guid? HeldByDuelId { get; set; }

    /// <summary>The exchange waiting at the stand it was put in, or null. While set it cannot be staked or exchanged again.</summary>
    public Guid? HeldByRedemptionId { get; set; }
}
