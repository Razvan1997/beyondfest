using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Data;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Duels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BeyondFest.Tests;

/// <summary>
/// The organizer's duel questions: the demo set is there and labelled, only a well-formed question
/// is saved, only the organizer sees which option is right, and a question switched off or removed
/// is not asked any more.
/// </summary>
public sealed class DuelQuestionTests
{
    private const string Route = "/api/admin/questions";

    private static readonly string[] FourOptions = ["Roșu", "Galben", "Verde", "Albastru"];

    private static async Task<HttpClient> AdminAsync(ServerFactory server) =>
        server.CreateClientWithToken(await server.AdminTokenAsync());

    private static async Task<AdminQuestionsResponse> ListAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminQuestionsResponse>(Route, ServerFactory.Json))!;

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;
    }

    private static async Task<ApiErrorCode> CodeAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        Assert.Equal(expected, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ApiError>(ServerFactory.Json))!.Code;
    }

    [Fact]
    public async Task The_demo_set_is_seeded_once_complete_and_labelled()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);

        var list = await ListAsync(admin);
        Assert.Equal(30, DuelSeed.Count);
        Assert.Equal(30, list.Questions.Count);
        Assert.Equal(30, list.ActiveCount);
        Assert.Equal(DuelSettings.MinQuestions, list.MinForDuel);
        Assert.All(list.Questions, question =>
        {
            Assert.True(question.IsDemoSet);
            Assert.True(question.IsActive);
            Assert.Equal(4, question.Options.Count);
            Assert.Equal(4, question.Options.Distinct(StringComparer.OrdinalIgnoreCase).Count());
            Assert.InRange(question.CorrectIndex, 0, 3);
            Assert.StartsWith("https://", question.SourceUrl);
            Assert.Null(QuestionEndpoints.Validate(question.Text, question.Options, question.CorrectIndex, question.SourceUrl));
        });
        Assert.Equal(30, list.Questions.Select(question => question.Text).Distinct().Count());

        // The set as it was written: the first question and its right answer.
        var first = list.Questions.Single(question => question.Text.StartsWith("În ce stațiune de pe litoralul românesc"));
        Assert.Equal("Costinești", first.Options[first.CorrectIndex]);

        // Seeding again adds nothing and brings back nothing the organizer removed or changed.
        await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync($"{Route}/remove", new RemoveQuestionRequest(first.Id)));
        var edited = list.Questions.First(question => question.Id != first.Id);
        await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync(
            $"{Route}/update", new UpdateQuestionRequest(edited.Id, "Care este culoarea accentului?", FourOptions, 2, null, true)));
        DuelSeed.Apply(server.Services);
        var after = await ListAsync(admin);
        Assert.Equal(29, after.Questions.Count);
        Assert.DoesNotContain(after.Questions, question => question.Id == first.Id);
        Assert.Equal("Care este culoarea accentului?", after.Questions.Single(question => question.Id == edited.Id).Text);
    }

    [Fact]
    public async Task The_organizer_writes_edits_switches_off_and_removes_questions()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);

        var created = await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync(
            Route, new SaveQuestionRequest("  Ce culoare are accentul aplicației?  ", [" Roșu ", "Galben", "Lime", "Albastru"], 2, " https://example.org/sursa ", true)));
        Assert.Equal("Ce culoare are accentul aplicației?", created.Text);
        Assert.Equal(["Roșu", "Galben", "Lime", "Albastru"], created.Options);
        Assert.Equal(2, created.CorrectIndex);
        Assert.Equal("https://example.org/sursa", created.SourceUrl);
        Assert.False(created.IsDemoSet);
        Assert.True(created.IsActive);

        var list = await ListAsync(admin);
        Assert.Equal(31, list.ActiveCount);
        Assert.Equal(created.Id, list.Questions[0].Id);

        var updated = await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync(
            $"{Route}/update", new UpdateQuestionRequest(created.Id, "Ce culoare are accentul?", FourOptions, 0, null, true)));
        Assert.Equal("Ce culoare are accentul?", updated.Text);
        Assert.Equal(0, updated.CorrectIndex);
        Assert.Null(updated.SourceUrl);

        var off = await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync(
            $"{Route}/active", new SetQuestionActiveRequest(created.Id, false)));
        Assert.False(off.IsActive);
        Assert.Equal(30, (await ListAsync(admin)).ActiveCount);
        Assert.Equal(31, (await ListAsync(admin)).Questions.Count);

        await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync($"{Route}/remove", new RemoveQuestionRequest(created.Id)));
        Assert.DoesNotContain((await ListAsync(admin)).Questions, question => question.Id == created.Id);

        // Removed is gone for every route; an unknown id never existed.
        foreach (var id in new[] { created.Id, Guid.NewGuid() })
        {
            Assert.Equal(ApiErrorCode.QuestionNotFound, await CodeAsync(
                await admin.PostAsJsonAsync($"{Route}/remove", new RemoveQuestionRequest(id)), HttpStatusCode.NotFound));
            Assert.Equal(ApiErrorCode.QuestionNotFound, await CodeAsync(
                await admin.PostAsJsonAsync($"{Route}/active", new SetQuestionActiveRequest(id, true)), HttpStatusCode.NotFound));
            Assert.Equal(ApiErrorCode.QuestionNotFound, await CodeAsync(
                await admin.PostAsJsonAsync($"{Route}/update", new UpdateQuestionRequest(id, "Ce culoare are accentul?", FourOptions, 0, null, true)),
                HttpStatusCode.NotFound));
        }
    }

    [Fact]
    public async Task A_malformed_question_is_not_saved()
    {
        using var server = new ServerFactory();
        var admin = await AdminAsync(server);
        var longText = new string('a', QuestionEndpoints.MaxTextLength + 1);

        SaveQuestionRequest[] malformed =
        [
            new("Hm?", FourOptions, 0, null, true),
            new(longText, FourOptions, 0, null, true),
            new("Câte variante are o întrebare?", ["Una", "Două", "Trei"], 0, null, true),
            new("Câte variante are o întrebare?", ["Una", "Două", "Trei", "Patru", "Cinci"], 0, null, true),
            new("Câte variante are o întrebare?", ["Una", "Două", "Trei", "   "], 0, null, true),
            new("Câte variante are o întrebare?", ["Una", "Două", "Trei", "trei "], 0, null, true),
            new("Câte variante are o întrebare?", ["Una", "Două", "Trei", new string('b', QuestionEndpoints.MaxOptionLength + 1)], 0, null, true),
            new("Câte variante are o întrebare?", FourOptions, 4, null, true),
            new("Câte variante are o întrebare?", FourOptions, -1, null, true),
            new("Câte variante are o întrebare?", FourOptions, 0, "nu e o adresă", true),
            new("Câte variante are o întrebare?", FourOptions, 0, "javascript:alert(1)", true),
        ];

        var existing = (await ListAsync(admin)).Questions[0];
        foreach (var request in malformed)
        {
            Assert.Equal(ApiErrorCode.QuestionInvalid, await CodeAsync(await admin.PostAsJsonAsync(Route, request), HttpStatusCode.UnprocessableEntity));
            Assert.Equal(ApiErrorCode.QuestionInvalid, await CodeAsync(
                await admin.PostAsJsonAsync(
                    $"{Route}/update",
                    new UpdateQuestionRequest(existing.Id, request.Text, request.Options, request.CorrectIndex, request.SourceUrl, true)),
                HttpStatusCode.UnprocessableEntity));
        }

        var after = await ListAsync(admin);
        Assert.Equal(30, after.Questions.Count);
        Assert.Equal(existing.Text, after.Questions[0].Text);
    }

    [Fact]
    public async Task Only_the_organizer_reaches_the_questions_and_a_question_switched_off_is_not_asked()
    {
        using var server = new ServerFactory();
        server.Settings["Duels:GetReadySeconds"] = "0";
        var admin = await AdminAsync(server);
        var anonymous = server.CreateClient();
        var first = await server.JoinAsync();
        var second = await server.JoinAsync();
        var player = server.CreateClientWithToken(first.Token);
        var other = server.CreateClientWithToken(second.Token);

        foreach (var (client, expected) in new[] { (anonymous, HttpStatusCode.Unauthorized), (player, HttpStatusCode.Forbidden) })
        {
            Assert.Equal(expected, (await client.GetAsync(Route)).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync(Route, new SaveQuestionRequest("Ce culoare are accentul?", FourOptions, 0, null, true))).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync($"{Route}/update", new UpdateQuestionRequest(Guid.NewGuid(), "Ce culoare are accentul?", FourOptions, 0, null, true))).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync($"{Route}/active", new SetQuestionActiveRequest(Guid.NewGuid(), true))).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync($"{Route}/remove", new RemoveQuestionRequest(Guid.NewGuid()))).StatusCode);
        }

        // Three questions stay on: a duel asks exactly those, in some order.
        var all = (await ListAsync(admin)).Questions;
        var kept = all.Take(3).Select(question => question.Text).ToHashSet();
        foreach (var question in all.Skip(3))
        {
            await ReadAsync<AdminQuestionView>(await admin.PostAsJsonAsync($"{Route}/active", new SetQuestionActiveRequest(question.Id, false)));
        }

        var sent = await ReadAsync<DuelView>(await player.PostAsJsonAsync(
            "/api/duels/challenge", new ChallengeRequest(second.Player.Id, 0, [], 0, [])));
        var started = await ReadAsync<DuelView>(await other.PostAsJsonAsync("/api/duels/accept", new DuelRequest(sent.Id)));
        Assert.Equal(3, started.QuestionCount);
        using var scope = server.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var duel = await db.Duels.AsNoTracking().SingleAsync(d => d.Id == sent.Id);
        var asked = DuelEngine.QuestionIds(duel);
        var texts = await db.QuizQuestions.AsNoTracking().Where(q => asked.Contains(q.Id)).Select(q => q.Text).ToListAsync();
        Assert.Equal(3, asked.Distinct().Count());
        Assert.True(kept.SetEquals(texts));
    }
}
