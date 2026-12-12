using System.Text.RegularExpressions;

namespace BeyondFest.Server.Features.Identity;

/// <summary>The rules of a nickname: the only thing a participant tells us about themselves.</summary>
public static partial class Nicknames
{
    public const int MinLength = 3;
    public const int MaxLength = 16;

    /// <summary>Letters, digits, underscore, dash and dot; single spaces only between words.</summary>
    [GeneratedRegex(@"^[\p{L}\p{N}_.\-]+( [\p{L}\p{N}_.\-]+)*$")]
    private static partial Regex Allowed();

    public static bool TryNormalize(string? raw, out string nickname, out string normalized)
    {
        nickname = (raw ?? string.Empty).Trim();
        normalized = Normalize(nickname);
        return nickname.Length is >= MinLength and <= MaxLength && Allowed().IsMatch(nickname);
    }

    /// <summary>The form compared for uniqueness: case does not make a different nickname.</summary>
    public static string Normalize(string nickname) => nickname.ToUpperInvariant();

    /// <summary>Alternatives offered when a nickname is taken, each within the length limit.</summary>
    public static IEnumerable<string> Candidates(string nickname)
    {
        for (var number = 2; number <= 9; number++)
        {
            yield return Fit(nickname, $"_{number}");
        }

        yield return Fit(nickname, "Fest");
    }

    private static string Fit(string nickname, string suffix)
    {
        var room = MaxLength - suffix.Length;
        return (nickname.Length > room ? nickname[..room] : nickname) + suffix;
    }
}
