using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Where visits are kept and read back for the admin's Live View and traffic reports. A visit is anonymous: a daily-rotating hash,
/// the page, the referring site and the place, never an address or an account.
/// </summary>
public interface IVisitorStore
{
    /// <summary>
    /// Adds a page view to the visitor's session, or starts a session when there is none in the last 30 minutes. A heartbeat only keeps
    /// the session alive (so the visitor still counts as being on the site) and is not a page view. <paramref name="locate"/> is called only
    /// when a new session starts, so a place is looked up once per visit and not on every page. Says whether a new visit began.
    /// </summary>
    Task<VisitOutcome> RecordAsync(VisitRecord visit, Func<CancellationToken, Task<GeoLocation?>> locate, CancellationToken cancellationToken = default);

    /// <summary>Deletes sessions and page views older than <paramref name="cutoff"/>.</summary>
    Task PurgeBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken = default);

    /// <summary>The Live View as of <paramref name="now"/>. The minute-by-minute views have only the minutes that had any; the caller fills the rest.</summary>
    Task<LiveViewDto> GetLiveAsync(DateTimeOffset now, CancellationToken cancellationToken = default);

    /// <summary>Sessions and page views from <paramref name="from"/> up to (not including) <paramref name="to"/>.</summary>
    Task<TrafficStatsDto> GetTrafficStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);

    /// <summary>Traffic per day; days with none are left out.</summary>
    Task<IReadOnlyList<DayTrafficDto>> GetDailyTrafficAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);

    Task<TrafficBreakdown> GetBreakdownAsync(DateTimeOffset from, DateTimeOffset to, int take, CancellationToken cancellationToken = default);

    /// <summary>Visits in the range and what became of the accounts created in it (admins left out).</summary>
    Task<FunnelDto> GetFunnelAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);
}

/// <summary>Turns a network address into a place. The address itself is never kept.</summary>
public interface IGeoLocator
{
    /// <summary>False when no location service is set up: visits are still counted, just without a place.</summary>
    bool IsConfigured { get; }

    /// <summary>The place of <paramref name="ipAddress"/>, or null when it is unknown, private, invalid or the service is down. Never throws.</summary>
    Task<GeoLocation?> LocateAsync(string? ipAddress, CancellationToken cancellationToken = default);
}

/// <summary>
/// An anonymous id for "this address and browser today". It changes every day, so nobody can be followed from one day to the next,
/// and it cannot be turned back into an address.
/// </summary>
public interface IVisitorHasher
{
    string Hash(string ipAddress, string userAgent, DateTimeOffset at);
}
