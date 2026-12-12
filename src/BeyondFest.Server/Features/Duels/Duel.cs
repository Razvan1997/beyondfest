using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;
using BeyondFest.Server.Features.World;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Duels;

/// <summary>
/// A quiz question written by the organizer: four options, one of them correct.
/// <c>CorrectIndex</c> is the organizer's secret: it is never part of a participant's response.
/// </summary>
public sealed class QuizQuestion
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public required string Text { get; set; }

    public required string OptionA { get; set; }

    public required string OptionB { get; set; }

    public required string OptionC { get; set; }

    public required string OptionD { get; set; }

    /// <summary>Which option is right, 0 (A) to 3 (D).</summary>
    public int CorrectIndex { get; set; }

    /// <summary>Where the fact can be checked. Shown to the organizer only.</summary>
    public string? SourceUrl { get; set; }

    /// <summary>Only active questions go into new duels.</summary>
    public bool IsActive { get; set; }

    /// <summary>Part of the prepared demo set (written by the team from public sources), not typed by the organizer.</summary>
    public bool IsDemoSet { get; set; }

    public DateTime CreatedUtc { get; set; }

    public DateTime? UpdatedUtc { get; set; }

    /// <summary>
    /// Set when the organizer removed it. The row stays, so duels that asked it remain explained;
    /// it is never listed or asked again.
    /// </summary>
    public DateTime? RemovedUtc { get; set; }

    public IReadOnlyList<string> Options() => [OptionA, OptionB, OptionC, OptionD];
}

public enum DuelStatus
{
    /// <summary>Sent, waiting for the challenged participant's answer.</summary>
    Pending,

    /// <summary>Accepted: both stakes are locked and the questions are running.</summary>
    Active,

    /// <summary>Played to the end: there is a winner, or it is a draw.</summary>
    Finished,

    Declined,

    /// <summary>Withdrawn by the challenger before it was accepted.</summary>
    Cancelled,

    /// <summary>Not answered in time.</summary>
    Expired,
}

/// <summary>
/// A quiz duel between two participants. Each side stakes tokens and objects of their own; the loser's
/// stake goes to the winner once, in the transaction that ends the duel. Every other ending (draw,
/// refusal, withdrawal, expiry) unlocks both stakes and moves nothing.
/// </summary>
public sealed class Duel
{
    public Guid Id { get; set; }

    public Guid FestivalId { get; set; }

    public Guid ChallengerId { get; set; }

    public Guid OpponentId { get; set; }

    /// <summary>Tokens the challenger put at stake. Locked when the challenge is sent.</summary>
    public int ChallengerTokens { get; set; }

    /// <summary>Tokens the challenged participant is asked to put at stake. Locked when they accept.</summary>
    public int OpponentTokens { get; set; }

    public DuelStatus Status { get; set; }

    /// <summary>Who won a finished duel; null for a draw and for every duel that was not played.</summary>
    public Guid? WinnerId { get; set; }

    public DateTime CreatedUtc { get; set; }

    /// <summary>When it was accepted.</summary>
    public DateTime? StartedUtc { get; set; }

    /// <summary>When it reached a final state, whichever that is.</summary>
    public DateTime? FinishedUtc { get; set; }

    /// <summary>
    /// The questions of this duel, the same sequence for both players, chosen by the server when the
    /// duel is accepted: a JSON array of question ids. Empty until then.
    /// </summary>
    public required string QuestionIdsJson { get; set; }

    public int QuestionCount { get; set; }

    public Guid Other(Guid playerId) => playerId == ChallengerId ? OpponentId : ChallengerId;

    public int TokensOf(Guid playerId) => playerId == ChallengerId ? ChallengerTokens : OpponentTokens;
}

/// <summary>
/// One player's place in one duel, with how far they got. A player sits in at most one duel that is
/// pending or being played: a filtered UNIQUE index on the open seats says so, whatever the code does.
/// </summary>
public sealed class DuelSeat
{
    public Guid Id { get; set; }

    public Guid DuelId { get; set; }

    public Guid PlayerId { get; set; }

    /// <summary>True while the duel is pending or being played.</summary>
    public bool IsOpen { get; set; }

    /// <summary>How many questions this player has behind them (answered or timed out). Also the index of their next one.</summary>
    public int Answered { get; set; }

    public int Mistakes { get; set; }

    /// <summary>When the clock of this player's current question started. Null until the duel is accepted.</summary>
    public DateTime? ClockUtc { get; set; }

    /// <summary>When this player lost: the moment of the last allowed mistake, or of giving up.</summary>
    public DateTime? OutUtc { get; set; }

    public bool GaveUp { get; set; }
}

/// <summary>
/// An object (a prize a player holds) put at stake in a duel. <c>PlayerId</c> is who staked it;
/// <c>PrizeKey</c> is kept so the duel stays explained after the object changed owner.
/// </summary>
public sealed class DuelStakeItem
{
    public Guid Id { get; set; }

    public Guid DuelId { get; set; }

    public Guid PlayerId { get; set; }

    public Guid PrizeGrantId { get; set; }

    public required string PrizeKey { get; set; }
}

/// <summary>
/// One player's answer to one question of a duel. One row per duel, player and question (UNIQUE):
/// a repeated request finds the first answer. <c>ChosenIndex</c> null: the time ran out.
/// </summary>
public sealed class DuelAnswer
{
    public Guid Id { get; set; }

    public Guid DuelId { get; set; }

    public Guid PlayerId { get; set; }

    public int QuestionIndex { get; set; }

    public Guid QuestionId { get; set; }

    public int? ChosenIndex { get; set; }

    /// <summary>Judged by the server when the answer arrived, against the question as it was then.</summary>
    public bool IsCorrect { get; set; }

    public DateTime AnsweredUtc { get; set; }
}

/// <summary>The rules of a duel. Times can be tuned in the section <c>Duels</c> of the configuration.</summary>
public sealed class DuelSettings
{
    /// <summary>How many times a player may be wrong. The mistake that reaches this number loses the duel.</summary>
    public const int MaxMistakes = 3;

    /// <summary>Fewer active questions than this and no duel can start.</summary>
    public const int MinQuestions = 3;

    public const int MaxStakeTokens = 1000;

    public const int MaxStakeObjects = 5;

    /// <summary>A duel asks at most this many questions, however many the organizer wrote.</summary>
    public const int MaxQuestionsPerDuel = 200;

    /// <summary>Time for one question, counted by the server. No answer in time is a mistake.</summary>
    public double QuestionSeconds { get; set; } = 20;

    /// <summary>The countdown between accepting and the first question, so both players are looking.</summary>
    public double GetReadySeconds { get; set; } = 4;

    /// <summary>The pause between two questions of a player, while they see whether they were right.</summary>
    public double PauseSeconds { get; set; } = 2;

    /// <summary>How long a challenge waits for an answer before it expires.</summary>
    public double PendingSeconds { get; set; } = 120;

    /// <summary>An answer that arrives this late is still taken: the network is not the player's fault.</summary>
    public double GraceSeconds { get; set; } = 1.5;

    /// <summary>For how long an ended duel is still handed to its players, so they see how it ended.</summary>
    public double RecentSeconds { get; set; } = 600;

    public TimeSpan QuestionTime => TimeSpan.FromSeconds(QuestionSeconds);

    public TimeSpan GetReady => TimeSpan.FromSeconds(GetReadySeconds);

    public TimeSpan Pause => TimeSpan.FromSeconds(PauseSeconds);

    public TimeSpan PendingLifetime => TimeSpan.FromSeconds(PendingSeconds);

    public TimeSpan Grace => TimeSpan.FromSeconds(GraceSeconds);

    public TimeSpan RecentWindow => TimeSpan.FromSeconds(RecentSeconds);

    public static DuelSettings From(IConfiguration configuration) =>
        configuration.GetSection("Duels").Get<DuelSettings>() ?? new DuelSettings();
}

/// <summary>The duel tables and their constraints. Called once from <c>AppDbContext.OnModelCreating</c>.</summary>
public static class DuelModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<QuizQuestion>(question =>
        {
            question.HasIndex(q => new { q.FestivalId, q.IsActive });
            question.ToTable(table => table.HasCheckConstraint(
                "CK_QuizQuestions_CorrectIndex", "\"CorrectIndex\" >= 0 AND \"CorrectIndex\" <= 3"));
            question.HasOne<Festival>().WithMany().HasForeignKey(q => q.FestivalId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Duel>(duel =>
        {
            duel.HasIndex(d => new { d.FestivalId, d.Status });
            duel.HasIndex(d => d.ChallengerId);
            duel.HasIndex(d => d.OpponentId);
            duel.Property(d => d.Status).HasConversion<string>();
            duel.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Duels_TwoPlayers", "\"ChallengerId\" <> \"OpponentId\"");
                table.HasCheckConstraint(
                    "CK_Duels_Tokens",
                    $"\"ChallengerTokens\" >= 0 AND \"ChallengerTokens\" <= {DuelSettings.MaxStakeTokens} " +
                    $"AND \"OpponentTokens\" >= 0 AND \"OpponentTokens\" <= {DuelSettings.MaxStakeTokens}");
            });
            duel.HasOne<Festival>().WithMany().HasForeignKey(d => d.FestivalId).OnDelete(DeleteBehavior.Restrict);
            duel.HasOne<Player>().WithMany().HasForeignKey(d => d.ChallengerId).OnDelete(DeleteBehavior.Restrict);
            duel.HasOne<Player>().WithMany().HasForeignKey(d => d.OpponentId).OnDelete(DeleteBehavior.Restrict);
            duel.HasOne<Player>().WithMany().HasForeignKey(d => d.WinnerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DuelSeat>(seat =>
        {
            seat.HasIndex(s => new { s.DuelId, s.PlayerId }).IsUnique();

            // The law of "one duel at a time": a player cannot have two open seats.
            seat.HasIndex(s => s.PlayerId).IsUnique().HasFilter("\"IsOpen\" = 1").HasDatabaseName("IX_DuelSeats_OneOpenPerPlayer");
            seat.ToTable(table => table.HasCheckConstraint(
                "CK_DuelSeats_Mistakes", $"\"Mistakes\" >= 0 AND \"Mistakes\" <= {DuelSettings.MaxMistakes}"));
            seat.HasOne<Duel>().WithMany().HasForeignKey(s => s.DuelId).OnDelete(DeleteBehavior.Restrict);
            seat.HasOne<Player>().WithMany().HasForeignKey(s => s.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DuelStakeItem>(item =>
        {
            // The same object is listed once in a duel.
            item.HasIndex(i => new { i.DuelId, i.PrizeGrantId }).IsUnique();
            item.HasOne<Duel>().WithMany().HasForeignKey(i => i.DuelId).OnDelete(DeleteBehavior.Restrict);
            item.HasOne<Player>().WithMany().HasForeignKey(i => i.PlayerId).OnDelete(DeleteBehavior.Restrict);
            item.HasOne<PrizeGrant>().WithMany().HasForeignKey(i => i.PrizeGrantId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<DuelAnswer>(answer =>
        {
            // The law of "one answer per question": a second row for the same question cannot exist.
            answer.HasIndex(a => new { a.DuelId, a.PlayerId, a.QuestionIndex }).IsUnique();
            answer.ToTable(table => table.HasCheckConstraint(
                "CK_DuelAnswers_ChosenIndex", "\"ChosenIndex\" IS NULL OR (\"ChosenIndex\" >= 0 AND \"ChosenIndex\" <= 3)"));
            answer.HasOne<Duel>().WithMany().HasForeignKey(a => a.DuelId).OnDelete(DeleteBehavior.Restrict);
            answer.HasOne<Player>().WithMany().HasForeignKey(a => a.PlayerId).OnDelete(DeleteBehavior.Restrict);
            answer.HasOne<QuizQuestion>().WithMany().HasForeignKey(a => a.QuestionId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
