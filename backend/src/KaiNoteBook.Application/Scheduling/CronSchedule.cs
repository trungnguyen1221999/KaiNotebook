using Cronos;

namespace KaiNoteBook.Application.Scheduling;

/// <summary>Reads five-field cron expressions in a time zone: whether a schedule is acceptable and when it fires next.</summary>
public static class CronSchedule
{
    public const string Invalid = "Use five fields: minute hour day-of-month month day-of-week, e.g. “0 8 * * *”.";
    public const string NeverRuns = "That schedule never runs.";
    public const string UnknownTimeZone = "Pick a valid timezone.";

    /// <summary>The message for a schedule whose runs are closer together than the allowed minimum.</summary>
    public static string TooOften(int minIntervalMinutes) => $"Runs must be at least {minIntervalMinutes} minutes apart.";

    /// <summary>Why the schedule can't be used, or null when it is fine. Runs closer than <paramref name="minIntervalMinutes"/> are refused.</summary>
    public static string? Problem(string cron, string timeZone, int minIntervalMinutes)
    {
        if (cron is null || cron.Length > 100 || !TryParse(cron, out var expression)) return Invalid;
        if (Zone(timeZone) is not { } zone) return UnknownTimeZone;

        var from = DateTimeOffset.UtcNow;
        DateTimeOffset? previous = null;
        for (var i = 0; i < 6; i++)
        {
            var next = expression.GetNextOccurrence(from, zone);
            if (next is null) return previous is null ? NeverRuns : null;
            if (previous is not null && next.Value - previous.Value < TimeSpan.FromMinutes(minIntervalMinutes)) return TooOften(minIntervalMinutes);
            previous = next;
            from = next.Value;
        }

        return null;
    }

    /// <summary>The next time the schedule fires after <paramref name="after"/> (in UTC, which is all the database takes), or null when it never does or can't be read.</summary>
    public static DateTimeOffset? Next(string cron, string timeZone, DateTimeOffset after) =>
        TryParse(cron, out var expression) && Zone(timeZone) is { } zone ? expression.GetNextOccurrence(after, zone)?.ToUniversalTime() : null;

    private static bool TryParse(string cron, out CronExpression expression)
    {
        try
        {
            expression = CronExpression.Parse(cron.Trim(), CronFormat.Standard);
            return true;
        }
        catch (CronFormatException)
        {
            expression = null!;
            return false;
        }
    }

    private static TimeZoneInfo? Zone(string id)
    {
        if (string.IsNullOrWhiteSpace(id) || id.Length > 64) return null;
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(id);
        }
        catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            return null;
        }
    }
}
