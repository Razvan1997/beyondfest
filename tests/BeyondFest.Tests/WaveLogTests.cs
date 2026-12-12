using BeyondFest.Server.Features.Crowd;

namespace BeyondFest.Tests;

/// <summary>
/// The wave guard on its own: one wave per zone within the repeat gap, whichever request of a double tap
/// read the clock first. (CrowdTests.A_double_tap_starts_one_wave failed now and then before this.)
/// </summary>
public sealed class WaveLogTests
{
    private static readonly Guid Festival = Guid.NewGuid();
    private static readonly Guid Zone = Guid.NewGuid();
    private static readonly DateTime Start = new(2026, 12, 13, 11, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void A_second_tap_that_read_the_clock_earlier_but_arrives_later_starts_nothing()
    {
        var log = new WaveLog();

        Assert.True(log.TryBegin(Festival, Zone, Start));
        Assert.False(log.TryBegin(Festival, Zone, Start.AddMilliseconds(-3)));
        Assert.False(log.TryBegin(Festival, Zone, Start.AddMilliseconds(3)));
    }

    [Fact]
    public void After_the_gap_or_in_another_zone_a_new_wave_starts()
    {
        var log = new WaveLog();

        Assert.True(log.TryBegin(Festival, Zone, Start));
        Assert.True(log.TryBegin(Festival, Guid.NewGuid(), Start));
        Assert.True(log.TryBegin(Festival, Zone, Start + WaveLog.RepeatGap));
    }

    [Fact]
    public void A_failed_wave_gives_the_zone_back()
    {
        var log = new WaveLog();

        Assert.True(log.TryBegin(Festival, Zone, Start));
        log.Release(Festival, Zone);

        Assert.True(log.TryBegin(Festival, Zone, Start.AddSeconds(1)));
    }
}
