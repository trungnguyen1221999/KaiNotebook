namespace KaiNoteBook.Application.Common.Models;

/// <summary>Where a visit came from, as far as the network address says. Only the place is kept, never the address.</summary>
public sealed record GeoLocation(string CountryCode, string Country, string? City, double? Latitude, double? Longitude);

/// <summary>One page view or heartbeat, ready to be stored. <paramref name="VisitorHash"/> is the daily-rotating anonymous id.</summary>
public sealed record VisitRecord(string VisitorHash, DateTimeOffset At, string Path, string? ReferrerHost, bool Heartbeat);

public sealed record PerMinuteDto(DateTimeOffset Minute, int Views);

/// <summary>Visitors seen at one place in the last few minutes, for the map.</summary>
public sealed record LiveLocationDto(string CountryCode, string Country, string? City, double? Latitude, double? Longitude, int Visitors);

/// <summary>What the visitors of the last few minutes are doing. <paramref name="UsingAi"/> counts signed-in users who used the AI, not visitors.</summary>
public sealed record LiveBehaviorDto(int Browsing, int InNotebook, int OnPricing, int UsingAi);

/// <summary>The Live View: who is on the site right now and what is going on today.</summary>
public sealed record LiveViewDto(
    DateTimeOffset At,
    int VisitorsNow,
    int SessionsToday,
    int PageViewsToday,
    int SignupsToday,
    IReadOnlyList<PerMinuteDto> PageViewsPerMinute,
    LiveBehaviorDto Behavior,
    IReadOnlyList<LiveLocationDto> Locations,
    bool GeoConfigured);

public sealed record TrafficStatsDto(int Sessions, int PageViews);

public sealed record DayTrafficDto(DateOnly Day, int Sessions, int PageViews);

/// <summary>A page or a referring site and how many views or visits it had.</summary>
public sealed record CountDto(string Name, int Count);

/// <summary>A country (<paramref name="City"/> null) or a city and how many visits came from it.</summary>
public sealed record PlaceDto(string CountryCode, string Country, string? City, int Sessions);

/// <summary>Where the people who signed up in the range got to: visits, sign-ups, then how many of those accounts made a notebook, used the AI and subscribed.</summary>
public sealed record FunnelDto(int Visits, int Signups, int CreatedNotebook, int UsedAi, int Subscribed);

public sealed record TrafficBreakdown(IReadOnlyList<CountDto> TopPages, IReadOnlyList<CountDto> TopReferrers, IReadOnlyList<PlaceDto> TopCountries, IReadOnlyList<PlaceDto> TopCities);

/// <summary>Visitor traffic over a range, set against another range of the same length when comparing.</summary>
public sealed record TrafficDto(
    DateOnly From,
    DateOnly To,
    TrafficStatsDto Current,
    DateOnly? CompareFrom,
    DateOnly? CompareTo,
    TrafficStatsDto? Previous,
    IReadOnlyList<DayTrafficDto>? PreviousDays,
    IReadOnlyList<DayTrafficDto> Days,
    IReadOnlyList<CountDto> TopPages,
    IReadOnlyList<CountDto> TopReferrers,
    IReadOnlyList<PlaceDto> TopCountries,
    IReadOnlyList<PlaceDto> TopCities,
    FunnelDto Funnel,
    bool GeoConfigured);
