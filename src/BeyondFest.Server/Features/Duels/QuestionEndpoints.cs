using System.Security.Claims;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features.Identity;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Features.Duels;

/// <summary>
/// A duel question as the organizer sees it, with the right option. <c>IsDemoSet</c>: it comes from
/// the prepared demo set (written by the team from public sources), to be checked by the organizer.
/// </summary>
public sealed record AdminQuestionView(
    Guid Id,
    string Text,
    IReadOnlyList<string> Options,
    int CorrectIndex,
    string? SourceUrl,
    bool IsActive,
    bool IsDemoSet,
    DateTime CreatedUtc);

/// <summary>The organizer's questions. A duel needs at least <c>MinForDuel</c> active ones.</summary>
public sealed record AdminQuestionsResponse(IReadOnlyList<AdminQuestionView> Questions, int ActiveCount, int MinForDuel);

/// <summary>A new question: the text, exactly four options and which of them (0 to 3) is right.</summary>
public sealed record SaveQuestionRequest(string Text, IReadOnlyList<string> Options, int CorrectIndex, string? SourceUrl, bool IsActive);

public sealed record UpdateQuestionRequest(
    Guid QuestionId, string Text, IReadOnlyList<string> Options, int CorrectIndex, string? SourceUrl, bool IsActive);

public sealed record SetQuestionActiveRequest(Guid QuestionId, bool IsActive);

public sealed record RemoveQuestionRequest(Guid QuestionId);

/// <summary>The organizer writes the duel questions. Nothing here is generated: every text is typed or comes from the demo set.</summary>
public static class QuestionEndpoints
{
    public const int MaxTextLength = 300;
    public const int MinTextLength = 5;
    public const int MaxOptionLength = 120;
    public const int MaxUrlLength = 500;

    public static void MapAdminQuestions(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(AuthNames.AdminPolicy);

        admin.MapGet("/questions", GetQuestions).WithName("GetAdminQuestions");
        admin.MapPost("/questions", CreateQuestion).WithName("CreateQuestion");
        admin.MapPost("/questions/update", UpdateQuestion).WithName("UpdateQuestion");
        admin.MapPost("/questions/active", SetQuestionActive).WithName("SetQuestionActive");
        admin.MapPost("/questions/remove", RemoveQuestion).WithName("RemoveQuestion");
    }

    private static async Task<Results<Ok<AdminQuestionsResponse>, UnauthorizedHttpResult>> GetQuestions(
        ClaimsPrincipal user, AppDbContext db, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        var questions = await db.QuizQuestions.AsNoTracking()
            .Where(question => question.FestivalId == festivalId && question.RemovedUtc == null)
            .OrderByDescending(question => question.CreatedUtc)
            .ToListAsync(cancellation);
        return TypedResults.Ok(new AdminQuestionsResponse(
            [.. questions.Select(ToView)], questions.Count(question => question.IsActive), DuelSettings.MinQuestions));
    }

    private static async Task<Results<Ok<AdminQuestionView>, UnprocessableEntity<ApiError>, UnauthorizedHttpResult>> CreateQuestion(
        SaveQuestionRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (Validate(request.Text, request.Options, request.CorrectIndex, request.SourceUrl) is { } invalid)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.QuestionInvalid, invalid));
        }

        var question = new QuizQuestion
        {
            Id = Guid.NewGuid(),
            FestivalId = festivalId,
            Text = request.Text.Trim(),
            OptionA = request.Options[0].Trim(),
            OptionB = request.Options[1].Trim(),
            OptionC = request.Options[2].Trim(),
            OptionD = request.Options[3].Trim(),
            CorrectIndex = request.CorrectIndex,
            SourceUrl = Clean(request.SourceUrl),
            IsActive = request.IsActive,
            IsDemoSet = false,
            CreatedUtc = time.GetUtcNow().UtcDateTime,
        };
        db.QuizQuestions.Add(question);
        await db.SaveChangesAsync(cancellation);
        return TypedResults.Ok(ToView(question));
    }

    private static async Task<Results<Ok<AdminQuestionView>, NotFound<ApiError>, UnprocessableEntity<ApiError>, Conflict<ApiError>, UnauthorizedHttpResult>> UpdateQuestion(
        UpdateQuestionRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (Validate(request.Text, request.Options, request.CorrectIndex, request.SourceUrl) is { } invalid)
        {
            return TypedResults.UnprocessableEntity(ApiError.Of(ApiErrorCode.QuestionInvalid, invalid));
        }

        if (await FindAsync(db, festivalId, request.QuestionId, cancellation) is not { } question)
        {
            return TypedResults.NotFound(Missing);
        }

        // Both players of a duel are judged on the same question: while one that is running asks it,
        // it stays as it is (switching it off or removing it only keeps it out of the next duels).
        var id = question.Id.ToString();
        if (await db.Duels.AnyAsync(
                duel => duel.FestivalId == festivalId && duel.Status == DuelStatus.Active && duel.QuestionIdsJson.Contains(id),
                cancellation))
        {
            return TypedResults.Conflict(ApiError.Of(
                ApiErrorCode.QuestionInUse,
                "Întrebarea e chiar acum într-un duel. O poți schimba după ce se termină duelul."));
        }

        question.Text = request.Text.Trim();
        question.OptionA = request.Options[0].Trim();
        question.OptionB = request.Options[1].Trim();
        question.OptionC = request.Options[2].Trim();
        question.OptionD = request.Options[3].Trim();
        question.CorrectIndex = request.CorrectIndex;
        question.SourceUrl = Clean(request.SourceUrl);
        question.IsActive = request.IsActive;
        question.UpdatedUtc = time.GetUtcNow().UtcDateTime;
        await db.SaveChangesAsync(cancellation);
        return TypedResults.Ok(ToView(question));
    }

    private static async Task<Results<Ok<AdminQuestionView>, NotFound<ApiError>, UnauthorizedHttpResult>> SetQuestionActive(
        SetQuestionActiveRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (await FindAsync(db, festivalId, request.QuestionId, cancellation) is not { } question)
        {
            return TypedResults.NotFound(Missing);
        }

        if (question.IsActive != request.IsActive)
        {
            question.IsActive = request.IsActive;
            question.UpdatedUtc = time.GetUtcNow().UtcDateTime;
            await db.SaveChangesAsync(cancellation);
        }

        return TypedResults.Ok(ToView(question));
    }

    /// <summary>
    /// Takes a question out for good. The row stays (duels that asked it remain explained), but it
    /// is never listed or asked again. A repeated request finds nothing to remove.
    /// </summary>
    private static async Task<Results<Ok<AdminQuestionView>, NotFound<ApiError>, UnauthorizedHttpResult>> RemoveQuestion(
        RemoveQuestionRequest request, ClaimsPrincipal user, AppDbContext db, TimeProvider time, CancellationToken cancellation)
    {
        if (user.FestivalId() is not { } festivalId)
        {
            return TypedResults.Unauthorized();
        }

        if (await FindAsync(db, festivalId, request.QuestionId, cancellation) is not { } question)
        {
            return TypedResults.NotFound(Missing);
        }

        question.IsActive = false;
        question.RemovedUtc = time.GetUtcNow().UtcDateTime;
        await db.SaveChangesAsync(cancellation);
        return TypedResults.Ok(ToView(question));
    }

    private static ApiError Missing => ApiError.Of(ApiErrorCode.QuestionNotFound, "Întrebarea nu există.");

    private static Task<QuizQuestion?> FindAsync(AppDbContext db, Guid festivalId, Guid questionId, CancellationToken cancellation) =>
        db.QuizQuestions.SingleOrDefaultAsync(
            question => question.Id == questionId && question.FestivalId == festivalId && question.RemovedUtc == null, cancellation);

    private static string? Clean(string? sourceUrl) => string.IsNullOrWhiteSpace(sourceUrl) ? null : sourceUrl.Trim();

    /// <summary>What is wrong with a question, in words the organizer can act on; null when it can be saved.</summary>
    public static string? Validate(string? text, IReadOnlyList<string>? options, int correctIndex, string? sourceUrl)
    {
        var trimmed = text?.Trim() ?? string.Empty;
        if (trimmed.Length is < MinTextLength or > MaxTextLength)
        {
            return $"Întrebarea are între {MinTextLength} și {MaxTextLength} de caractere.";
        }

        if (options is null || options.Count != 4)
        {
            return "O întrebare are exact patru variante de răspuns.";
        }

        var cleaned = options.Select(option => option?.Trim() ?? string.Empty).ToList();
        if (cleaned.Any(option => option.Length is 0 or > MaxOptionLength))
        {
            return $"Fiecare variantă are între 1 și {MaxOptionLength} de caractere.";
        }

        if (cleaned.Distinct(StringComparer.OrdinalIgnoreCase).Count() != 4)
        {
            return "Variantele de răspuns trebuie să fie diferite între ele.";
        }

        if (correctIndex is < 0 or > 3)
        {
            return "Alege care dintre cele patru variante este corectă.";
        }

        if (Clean(sourceUrl) is { } url
            && (url.Length > MaxUrlLength || !Uri.TryCreate(url, UriKind.Absolute, out var parsed)
                || (parsed.Scheme != Uri.UriSchemeHttps && parsed.Scheme != Uri.UriSchemeHttp)))
        {
            return "Sursa trebuie să fie o adresă web (https://…).";
        }

        return null;
    }

    public static AdminQuestionView ToView(QuizQuestion question) => new(
        question.Id,
        question.Text,
        question.Options(),
        question.CorrectIndex,
        question.SourceUrl,
        question.IsActive,
        question.IsDemoSet,
        question.CreatedUtc);
}
