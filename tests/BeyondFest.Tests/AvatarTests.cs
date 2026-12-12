using System.Net;
using System.Net.Http.Json;
using BeyondFest.Server.Features;
using BeyondFest.Server.Features.Identity;
using BeyondFest.Server.Features.Inventory;

namespace BeyondFest.Tests;

/// <summary>
/// The avatar is made only of the server's own choices, belongs to the one who saved it and is seen
/// by the others where players are listed.
/// </summary>
public sealed class AvatarTests(ServerFactory factory) : IClassFixture<ServerFactory>
{
    private static readonly AvatarLook Festive = new("#a86f47", "mohawk", "#cdf551", "hoodie", "#8b6cf0", "sunglasses");

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(ServerFactory.Json))!;

    private async Task<(HttpClient Http, JoinResponse Join)> JoinAsync()
    {
        var join = await factory.JoinAsync();
        return (factory.CreateClientWithToken(join.Token), join);
    }

    private static async Task<PlayerProfile> MeAsync(HttpClient player) =>
        (await player.GetFromJsonAsync<PlayerProfile>("/api/me", ServerFactory.Json))!;

    [Fact]
    public async Task A_new_participant_has_no_avatar_until_one_is_saved_and_saving_again_replaces_it()
    {
        var (player, join) = await JoinAsync();
        Assert.Null(join.Player.Avatar);
        Assert.Null((await MeAsync(player)).Avatar);

        var saved = await player.PostAsJsonAsync("/api/avatar", Festive);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal(Festive, (await ReadAsync<PlayerProfile>(saved)).Avatar);
        Assert.Equal(Festive, (await MeAsync(player)).Avatar);

        var changed = Festive with { Accessory = "cap", Hair = "bald" };
        (await player.PostAsJsonAsync("/api/avatar", changed)).EnsureSuccessStatusCode();
        Assert.Equal(changed, (await MeAsync(player)).Avatar);
    }

    [Fact]
    public async Task The_options_come_from_the_server_and_its_default_look_is_one_of_them()
    {
        var (player, _) = await JoinAsync();

        var options = (await player.GetFromJsonAsync<AvatarOptions>("/api/avatar/options", ServerFactory.Json))!;

        Assert.True(Avatars.IsValid(options.Default));
        Assert.All(
            new[] { options.Hair, options.Outfits, options.Accessories },
            list =>
            {
                Assert.NotEmpty(list);
                Assert.Equal(list.Count, list.Select(choice => choice.Key).Distinct().Count());
                Assert.All(list, choice => Assert.False(string.IsNullOrWhiteSpace(choice.Name)));
            });
        Assert.All(
            options.SkinColors.Concat(options.HairColors).Concat(options.OutfitColors),
            colour => Assert.Matches("^#[0-9a-f]{6}$", colour));
    }

    public static TheoryData<AvatarLook> NotOnTheLists => new()
    {
        Festive with { Hair = "dreadlocks" },
        Festive with { Outfit = "<script>alert(1)</script>" },
        Festive with { Accessory = "" },
        // A colour somebody typed, even a well-formed one, is not a choice of the server.
        Festive with { SkinColor = "#00ff00" },
        Festive with { HairColor = "red" },
        // Written differently from the list: refused, so a stored value is always exactly a list entry.
        Festive with { OutfitColor = "#CDF551" },
        Festive with { Hair = "Mohawk" },
    };

    [Theory]
    [MemberData(nameof(NotOnTheLists))]
    public async Task Anything_outside_the_servers_lists_is_refused_and_nothing_is_saved(AvatarLook look)
    {
        var (player, _) = await JoinAsync();
        (await player.PostAsJsonAsync("/api/avatar", Festive)).EnsureSuccessStatusCode();

        var response = await player.PostAsJsonAsync("/api/avatar", look);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ApiErrorCode.AvatarInvalid, (await ReadAsync<ApiError>(response)).Code);
        Assert.Equal(Festive, (await MeAsync(player)).Avatar);
    }

    [Fact]
    public async Task A_missing_part_is_refused()
    {
        var (player, _) = await JoinAsync();

        var response = await player.PostAsJsonAsync("/api/avatar", new { skinColor = Festive.SkinColor, hair = Festive.Hair });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null((await MeAsync(player)).Avatar);
    }

    [Fact]
    public async Task An_avatar_is_saved_only_for_the_one_signed_in_and_the_others_see_it()
    {
        var (owner, ownerJoin) = await JoinAsync();
        var (other, otherJoin) = await JoinAsync();

        // A player id in the body changes nothing: the avatar goes to the session's player.
        var body = new
        {
            playerId = otherJoin.Player.Id,
            skinColor = Festive.SkinColor,
            hair = Festive.Hair,
            hairColor = Festive.HairColor,
            outfit = Festive.Outfit,
            outfitColor = Festive.OutfitColor,
            accessory = Festive.Accessory,
        };
        (await owner.PostAsJsonAsync("/api/avatar", body)).EnsureSuccessStatusCode();

        Assert.Null((await MeAsync(other)).Avatar);

        var board = (await other.GetFromJsonAsync<LeaderboardResponse>("/api/leaderboard", ServerFactory.Json))!;
        Assert.Equal(Festive, board.Top.Single(entry => entry.PlayerId == ownerJoin.Player.Id).Avatar);
        Assert.Null(board.Me!.Avatar);

        var seen = await ReadAsync<PlayerInventoryResponse>(
            await other.PostAsJsonAsync("/api/players/inventory", new PlayerInventoryRequest(ownerJoin.Player.Id)));
        Assert.Equal(Festive, seen.Avatar);
    }

    [Fact]
    public async Task Only_a_participant_can_save_an_avatar()
    {
        var admin = factory.CreateClientWithToken(await factory.AdminTokenAsync());

        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().PostAsJsonAsync("/api/avatar", Festive)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsJsonAsync("/api/avatar", Festive)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync("/api/avatar/options")).StatusCode);
    }
}
