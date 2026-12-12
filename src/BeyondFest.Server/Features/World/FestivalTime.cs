using System.Globalization;

namespace BeyondFest.Server.Features.World;

/// <summary>
/// Writes a moment the way people at the festival read it: in the festival's own time zone.
/// Only for messages meant to be shown; on the wire every moment stays UTC.
/// </summary>
public static class FestivalTime
{
    /// <summary>"12.12, 22:00".</summary>
    public static string DayAndHour(string timeZoneId, DateTime utc)
    {
        var (moment, zone) = ToLocal(timeZoneId, utc);
        return $"{Day(moment)}, {Hour(moment)}{zone}";
    }

    /// <summary>"la 22:00" when it is the same day as <paramref name="nowUtc"/> at the festival, otherwise "pe 13.12, la 22:00".</summary>
    public static string At(string timeZoneId, DateTime utc, DateTime nowUtc)
    {
        var (moment, zone) = ToLocal(timeZoneId, utc);
        return moment.Date == ToLocal(timeZoneId, nowUtc).Moment.Date
            ? $"la {Hour(moment)}{zone}"
            : $"pe {Day(moment)}, la {Hour(moment)}{zone}";
    }

    private static string Hour(DateTime moment) => moment.ToString("HH:mm", CultureInfo.InvariantCulture);

    private static string Day(DateTime moment) => moment.ToString("dd.MM", CultureInfo.InvariantCulture);

    private static (DateTime Moment, string Zone) ToLocal(string timeZoneId, DateTime utc)
    {
        var moment = DateTime.SpecifyKind(utc, DateTimeKind.Utc);
        try
        {
            return (TimeZoneInfo.ConvertTimeFromUtc(moment, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId)), string.Empty);
        }
        catch (Exception exception) when (exception is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            // A machine without that zone's data still answers, and says the hour is in UTC.
            return (moment, " UTC");
        }
    }
}
