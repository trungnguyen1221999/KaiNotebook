using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Admin;

/// <summary>Who is on the site right now and what is going on today, for the admin's Live View.</summary>
public sealed record GetLiveViewQuery : IRequest<LiveViewDto>
{
    /// <summary>A visitor counts as "right now" if they were seen this recently.</summary>
    public static readonly TimeSpan OnlineWindow = TimeSpan.FromMinutes(5);

    /// <summary>The map and "what are they doing" look this far back.</summary>
    public static readonly TimeSpan RecentWindow = TimeSpan.FromMinutes(10);

    public const int ChartMinutes = 30;
}

/// <summary>Visitor traffic over the days <paramref name="From"/> to <paramref name="To"/> (same meaning and limits as the overview), compared as <paramref name="Compare"/> says.</summary>
public sealed record GetTrafficQuery(DateOnly? From = null, DateOnly? To = null, string? Compare = null) : IRequest<TrafficDto>
{
    public const int TopCount = 10;
}

public sealed class GetLiveViewQueryHandler : IRequestHandler<GetLiveViewQuery, LiveViewDto>
{
    private readonly IVisitorStore _store;
    private readonly IGeoLocator _geo;
    private readonly TimeProvider _clock;

    public GetLiveViewQueryHandler(IVisitorStore store, IGeoLocator geo, TimeProvider clock)
    {
        _store = store;
        _geo = geo;
        _clock = clock;
    }

    public async Task<LiveViewDto> Handle(GetLiveViewQuery request, CancellationToken cancellationToken)
    {
        var now = _clock.GetUtcNow();
        var live = await _store.GetLiveAsync(now, cancellationToken);
        return live with { PageViewsPerMinute = FillMinutes(live.PageViewsPerMinute, now, GetLiveViewQuery.ChartMinutes), GeoConfigured = _geo.IsConfigured };
    }

    /// <summary>One bar for each of the last <paramref name="minutes"/> minutes (the current one last), with zero where nothing was viewed, so the chart has no gaps.</summary>
    public static IReadOnlyList<PerMinuteDto> FillMinutes(IReadOnlyList<PerMinuteDto> found, DateTimeOffset now, int minutes)
    {
        static DateTimeOffset Floor(DateTimeOffset t) => new(t.Year, t.Month, t.Day, t.Hour, t.Minute, 0, TimeSpan.Zero);

        var current = Floor(now.ToUniversalTime());
        var byMinute = found.GroupBy(m => Floor(m.Minute.ToUniversalTime())).ToDictionary(g => g.Key, g => g.Sum(m => m.Views));
        return [.. Enumerable.Range(0, minutes).Select(i => current.AddMinutes(i - (minutes - 1))).Select(m => new PerMinuteDto(m, byMinute.GetValueOrDefault(m)))];
    }
}

public sealed class GetTrafficQueryHandler : IRequestHandler<GetTrafficQuery, TrafficDto>
{
    private readonly IVisitorStore _store;
    private readonly IGeoLocator _geo;
    private readonly TimeProvider _clock;

    public GetTrafficQueryHandler(IVisitorStore store, IGeoLocator geo, TimeProvider clock)
    {
        _store = store;
        _geo = geo;
        _clock = clock;
    }

    public async Task<TrafficDto> Handle(GetTrafficQuery request, CancellationToken cancellationToken)
    {
        var now = _clock.GetUtcNow();
        var (from, to) = GetAdminOverviewQueryHandler.ResolveRange(request.From, request.To, DateOnly.FromDateTime(now.UtcDateTime));
        var compare = GetAdminOverviewQueryHandler.ResolveCompare(request.Compare, from, to);

        var current = await _store.GetTrafficStatsAsync(StartOf(from), StartOf(to.AddDays(1)), cancellationToken);
        var daily = await _store.GetDailyTrafficAsync(StartOf(from), StartOf(to.AddDays(1)), cancellationToken);
        var breakdown = await _store.GetBreakdownAsync(StartOf(from), StartOf(to.AddDays(1)), GetTrafficQuery.TopCount, cancellationToken);
        var funnel = await _store.GetFunnelAsync(StartOf(from), StartOf(to.AddDays(1)), cancellationToken);

        TrafficStatsDto? previous = null;
        IReadOnlyList<DayTrafficDto>? previousDays = null;
        if (compare is var (compareFrom, compareTo))
        {
            previous = await _store.GetTrafficStatsAsync(StartOf(compareFrom), StartOf(compareTo.AddDays(1)), cancellationToken);
            previousDays = FillDays(await _store.GetDailyTrafficAsync(StartOf(compareFrom), StartOf(compareTo.AddDays(1)), cancellationToken), compareFrom, compareTo);
        }

        return new TrafficDto(
            from, to, current, compare?.From, compare?.To, previous, previousDays, FillDays(daily, from, to),
            breakdown.TopPages, breakdown.TopReferrers, breakdown.TopCountries, breakdown.TopCities, funnel, _geo.IsConfigured);
    }

    private static DateTimeOffset StartOf(DateOnly day) => new(day.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

    public static IReadOnlyList<DayTrafficDto> FillDays(IReadOnlyList<DayTrafficDto> found, DateOnly from, DateOnly to)
    {
        var byDay = found.ToDictionary(d => d.Day);
        return [.. Enumerable.Range(0, to.DayNumber - from.DayNumber + 1).Select(i => from.AddDays(i)).Select(day => byDay.TryGetValue(day, out var d) ? d : new DayTrafficDto(day, 0, 0))];
    }
}
