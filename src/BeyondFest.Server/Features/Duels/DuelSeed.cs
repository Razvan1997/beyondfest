using BeyondFest.Server.Data;
using BeyondFest.Server.Features.World;

namespace BeyondFest.Server.Features.Duels;

/// <summary>
/// The demo set of duel questions: thirty questions about the past editions of a Romanian seaside
/// festival, prepared before the event from public articles (each one keeps its source). Their facts
/// are not verified: they are a starting point for the organizer to check, edit or replace, and the
/// console labels them so. Nothing in the product generates questions.
/// </summary>
public static class DuelSeed
{
    private sealed record SeedQuestion(string Text, string A, string B, string C, string D, char Correct, string SourceUrl);

    private const string Story = "https://beach-please.ro/news/the-story-of-beach-please-biggest-hip-hop-festival";
    private const string Program2026 = "https://www.antena3.ro/life/timp-liber/muzica/beach-please-2026-incepe-la-costinesti-program-artisti-si-reguli-de-acces-794698.html";
    private const string Closing2026 = "https://www.telegrafonline.ro/beach-please-2026-sa-incheiat-organizatorii-anunta-150000-de-participanti";
    private const string Day3 = "https://www.g4media.ro/beach-please-in-ziua-3-155-000-de-participanti-intr-o-singura-zi-future-si-quavo-pentru-prima-data-live-in-romania-iar-nibiru-isi-dezvaluie-viitorul.html";
    private const string Lineup2026 = "https://www.radioimpuls.ro/miercuri-8-iulie-incepe-beach-please-2026-cine-sunt-artistii-care-vor-face-show-pe-scenele-de-la-costinesti-programul-pe-zile-si-ore-20536340";
    private const string Finale2025 = "https://beach-please.ro/news/epic-finale-2025";
    private const string Release2025 = "https://agerpres.ro/comunicate/2025/06/03/comunicat-de-presa---festivalul-beach-please--1456027";

    private static readonly IReadOnlyList<SeedQuestion> Questions =
    [
        new("În ce stațiune de pe litoralul românesc are loc festivalul Beach, Please!?",
            "Mamaia", "Vama Veche", "Costinești", "Eforie Nord", 'C', Program2026),
        new("În ce lună s-a desfășurat ediția din 2026 a festivalului?",
            "August", "Iulie", "Iunie", "Mai", 'B', Program2026),
        new("Ce tip de muzică domină festivalul Beach, Please!?",
            "Jazz", "Folk", "Muzică clasică", "Hip-hop și trap", 'D', Closing2026),
        new("La malul cărei mări se află locul festivalului?",
            "Marea Baltică", "Marea Mediterană", "Marea Neagră", "Marea Adriatică", 'C', Story),
        new("În ce an a avut loc prima ediție Beach, Please!?",
            "2022", "2019", "2020", "2021", 'A', Story),
        new("Care rapper american a fost headlinerul anunțat pentru joi, 9 iulie 2026?",
            "Lil Baby", "Travis Scott", "A$AP Rocky", "Playboi Carti", 'D', Program2026),
        new("Care artiști au fost headlineri sâmbătă, 11 iulie 2026, și au cântat pentru prima dată live în România?",
            "Yeat și Ski Mask The Slump God", "Don Toliver și Tyla", "Future și Quavo", "A$AP Rocky și 21 Savage", 'C', Day3),
        new("Care dintre acești artiști a cântat în ultima zi a ediției 2026, duminică, 12 iulie?",
            "Tyla", "Future", "Yeat", "Playboi Carti", 'A', Closing2026),
        new("Cum se numește stațiunea sezonieră pe terenul căreia a avut loc festivalul în 2026?",
            "Atlantis", "NIBIRU", "Orion", "Eclipse", 'B', Program2026),
        new("Câte zile a durat ediția 2026 (8–12 iulie)?",
            "5 zile", "3 zile", "7 zile", "4 zile", 'A', Closing2026),
        new("A câta ediție a festivalului a fost cea din 2026?",
            "A treia", "A cincea", "A zecea", "A doua", 'B', Lineup2026),
        new("Cum este cunoscut public Andrei Șelaru, co-fondatorul festivalului?",
            "Puya", "Smiley", "Deliric", "Selly", 'D', Story),
        new("Ce caracteriza line-up-ul primei ediții, din 2022?",
            "Doar artiști români", "Doar artiști americani", "Headlineri din Asia", "Doar DJ-i de muzică electronică", 'A', Story),
        new("În ce an au apărut la Beach, Please! primii headlineri internaționali?",
            "2022", "2024", "2023", "2025", 'C', Story),
        new("În ce an a cântat Travis Scott la Beach, Please!, prima dată în România?",
            "2023", "2024", "2025", "2026", 'B',
            "https://www.g4media.ro/internationalul-travis-scott-pentru-prima-oara-in-romania-alti-artisti-internationali-care-au-fost-prezenti-in-ultima-zi-de-beach-please.html"),
        new("Cum a ajuns A$AP Rocky la concertul din 2025?",
            "Cu iahtul", "Cu trenul", "Pe jos, prin mulțime", "Cu elicopterul", 'D', Finale2025),
        new("Care dintre acești artiști a cântat la ediția din 2025?",
            "21 Savage", "Future", "Quavo", "Tyla", 'A', Finale2025),
        new("Care este numele uneia dintre scenele ediției 2026?",
            "Sunset Stage", "Black Sea Stage", "Essence Stage", "Dragon Stage", 'C', Lineup2026),
        new("Pe la ce oră a urcat pe scenă Playboi Carti în 2026, după ce concertul a fost reprogramat din cauza vremii și a zborului?",
            "21:00", "04:00", "18:00", "12:00", 'B',
            "https://www.euronews.ro/articole/playboi-carti-a-urcat-in-sfarsit-pe-scena-beach-please-zeci-de-mii-de-fani-au-ast"),
        new("Din ce țară este artista Tyla, care a cântat în ultima seară a ediției 2026?",
            "Nigeria", "Ghana", "Kenya", "Africa de Sud", 'D', Closing2026),
        new("În ce zi a ediției 2026 au cântat Yeat și Ski Mask The Slump God?",
            "Miercuri, 8 iulie", "Joi, 9 iulie", "Vineri, 10 iulie", "Duminică, 12 iulie", 'C',
            "https://zilesinopti.ro/2026/07/10/beach-please-2026-ziua-1/"),
        new("Cât valorează, potrivit organizatorilor, destinația NIBIRU anunțată în 2026?",
            "50 de milioane de euro", "5 milioane de euro", "500 de milioane de euro", "1 milion de euro", 'A', Day3),
        new("Ce participare totală au estimat organizatorii pentru ediția 2025?",
            "100.000", "Peste 500.000", "50.000", "2 milioane", 'B', Finale2025),
        new("Ce mesaj a transmis rapperul Sheck Wes într-un discurs de pe scenă în 2026?",
            "Importanța votului", "Reciclarea deșeurilor", "Pace și respect, împotriva violenței, rasismului și războiului",
            "Promovarea unui brand de băuturi", 'C', "https://zilesinopti.ro/?p=867737"),
        new("Care a fost recordul de public într-o singură zi, anunțat de organizatori pentru sâmbătă, 11 iulie 2026?",
            "Aproximativ 90.000", "Aproximativ 120.000", "Aproximativ 134.000", "Aproximativ 155.000", 'D', Day3),
        new("Câți participanți a avut prima ediție, din 2022, potrivit organizatorilor?",
            "Aproximativ 35.000", "Aproximativ 150.000", "Aproximativ 500.000", "Aproximativ 5.000", 'A', Story),
        new("Câți participanți a avut ediția din 2023, potrivit organizatorilor?",
            "Aproximativ 35.000", "Aproximativ 300.000", "Aproximativ 150.000", "Aproximativ 600.000", 'C', Story),
        new("Ce impact economic a estimat organizatorul în zona Costinești pentru ediția 2025?",
            "Peste 7 milioane de euro", "Peste 70 de milioane de euro", "Peste 700 de milioane de euro", "1 milion de euro", 'B', Release2025),
        new("Pe câte hectare se întinde zona festivalului, conform comunicatului din 2025?",
            "2 hectare", "7 hectare", "100 de hectare", "21 de hectare", 'D', Release2025),
        new("Cu aproximativ câte ore întârziere a urcat pe scenă Travis Scott în ultima seară din 2024?",
            "Aproximativ 3 ore", "Aproximativ 1 oră", "Aproximativ 6 ore", "Aproximativ 30 de minute", 'A',
            "https://tvrinfo.ro/festivalul-beach-please-s-a-incheiat-travis-scott-a-urcat-pe-scena-in-ultima-seara-cu-o-intarziere-de-trei-ore/"),
    ];

    public static int Count => Questions.Count;

    /// <summary>
    /// Adds the questions of the demo set that the database does not have yet. It never rewrites one:
    /// what the organizer edited, switched off or removed stays as they left it.
    /// </summary>
    public static void Apply(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (!db.Festivals.Any(festival => festival.Id == FestivalSeed.FestivalId))
        {
            return;
        }

        var existing = db.QuizQuestions.Select(question => question.Id).ToHashSet();
        var created = new DateTime(2026, 12, 12, 8, 0, 0, DateTimeKind.Utc);
        for (var index = 0; index < Questions.Count; index++)
        {
            var id = SeedIds.For($"duel-question:{index + 1}");
            if (existing.Contains(id))
            {
                continue;
            }

            var question = Questions[index];
            db.QuizQuestions.Add(new QuizQuestion
            {
                Id = id,
                FestivalId = FestivalSeed.FestivalId,
                Text = question.Text,
                OptionA = question.A,
                OptionB = question.B,
                OptionC = question.C,
                OptionD = question.D,
                CorrectIndex = question.Correct - 'A',
                SourceUrl = question.SourceUrl,
                IsActive = true,
                IsDemoSet = true,
                CreatedUtc = created.AddSeconds(index),
            });
        }

        db.SaveChanges();
    }
}
