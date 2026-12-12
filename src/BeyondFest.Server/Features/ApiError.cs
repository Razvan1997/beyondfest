namespace BeyondFest.Server.Features;

/// <summary>Stable reasons a request was rejected. The client branches on these, never on the message.</summary>
public enum ApiErrorCode
{
    EventNotFound,
    NicknameInvalid,
    NicknameTaken,
    WrongPassword,
    UnknownResource,
    PlacementOutsideZones,
    PlacementForbidden,
    SpawnNotFound,
    SpawnUnavailable,
    NotClaimable,
    TooFar,
    WeakSignal,
    OutsidePerimeter,
    DemoLocationOff,
    ContentNotAllowed,
    UnknownPrize,
    PlayerNotFound,
    AvatarInvalid,
    ScenarioNotPrepared,
    DraftNotFound,
    DraftAlreadyDecided,
    DraftInvalid,
    QuestNotFound,
    QuestClosed,
    SpawnInUse,
    FestivalPositionInvalid,
    SpawnNotYetAvailable,
    SpawnExhausted,
    AnnouncementInvalid,
    AnnouncementOutsideFestival,
    AnnouncementNotFound,
    OfferNotFound,
    OfferInvalid,
    OfferOutOfStock,
    ExchangeEmpty,
    ExchangeInvalid,
    ExchangePending,
    ExchangeNotEnoughTokens,
    ExchangePrizeUnavailable,
    ExchangeNotFound,
    ExchangeAlreadyDecided,
    DuelNotFound,
    DuelClosed,
    AlreadyInDuel,
    OpponentBusy,
    StakeUnavailable,
    DuelInvalid,
    NotEnoughQuestions,
    QuestionNotOpen,
    AnswerInvalid,
    QuestionNotFound,
    QuestionInvalid,
    QuestionInUse,
    ZoneInvalid,
    ZoneNotFound,
    ZoneInUse,
    WaveInvalid,
    WaveNotFound,
}

/// <summary>
/// The body of a rejected request: a code to branch on, a message that can be shown as is and,
/// where it helps, values the user can pick instead (free nicknames).
/// </summary>
public sealed record ApiError(ApiErrorCode Code, string Message, IReadOnlyList<string> Suggestions)
{
    public static ApiError Of(ApiErrorCode code, string message) => new(code, message, []);
}
