using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Admin;
using KaiNoteBook.Application.Visitors;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Users.ValueObjects;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary><see cref="IVisitorStore"/> over `visitor_sessions` and `page_views`.</summary>
internal sealed class VisitorStore : IVisitorStore
{
    /// <summary>A visitor idle for longer than this starts a new visit when they come back.</summary>
    internal static readonly TimeSpan SessionTimeout = TimeSpan.FromMinutes(30);

    private const int RecentSessionsCap = 5000;

    private readonly ApplicationDbContext _db;

    public VisitorStore(ApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<VisitOutcome> RecordAsync(VisitRecord visit, Func<CancellationToken, Task<GeoLocation?>> locate, CancellationToken cancellationToken = default)
    {
        var at = visit.At.ToUniversalTime();
        var since = at - SessionTimeout;

        // Two requests from one visitor can arrive together (the first page of a visit often does). Taking a lock on the visitor for the
        // length of the transaction makes the second one wait and find the session the first one made, instead of making another.
        await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);
        await _db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({visit.VisitorHash}, 0))", cancellationToken);

        var session = await _db.Set<VisitorSessionRow>()
            .Where(s => s.VisitorHash == visit.VisitorHash && s.LastSeenAt >= since)
            .OrderByDescending(s => s.LastSeenAt)
            .FirstOrDefaultAsync(cancellationToken);

        GeoLocation? startedAt = null;
        var started = session is null;
        if (session is null)
        {
            // Only a new visit needs a place, so it is looked up once per visit, not on every page or heartbeat.
            var geo = await locate(cancellationToken);
            startedAt = geo;
            session = new VisitorSessionRow
            {
                Id = Guid.NewGuid(),
                VisitorHash = visit.VisitorHash,
                StartedAt = at,
                LastSeenAt = at,
                CountryCode = geo?.CountryCode,
                Country = geo?.Country,
                City = geo?.City,
                Latitude = geo?.Latitude,
                Longitude = geo?.Longitude,
                ReferrerHost = visit.ReferrerHost,
                EntryPath = visit.Path,
                LastPath = visit.Path,
            };
            _db.Add(session);
        }

        session.LastSeenAt = at;
        if (!visit.Heartbeat)
        {
            session.LastPath = visit.Path;
            session.PageViews++;
            _db.Add(new PageViewRow { Id = Guid.NewGuid(), SessionId = session.Id, Path = visit.Path, OccurredAt = at });
        }

        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new VisitOutcome(started, startedAt);
    }

    public async Task PurgeBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken = default)
    {
        var before = cutoff.ToUniversalTime();
        await _db.Set<PageViewRow>().Where(p => p.OccurredAt < before).ExecuteDeleteAsync(cancellationToken);
        // Page views of a session that old go with it.
        await _db.Set<VisitorSessionRow>().Where(s => s.LastSeenAt < before).ExecuteDeleteAsync(cancellationToken);
    }

    public async Task<LiveViewDto> GetLiveAsync(DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var at = now.ToUniversalTime();
        var onlineSince = at - GetLiveViewQuery.OnlineWindow;
        var recentSince = at - GetLiveViewQuery.RecentWindow;
        var todayStart = new DateTimeOffset(at.Year, at.Month, at.Day, 0, 0, 0, TimeSpan.Zero);
        var chartStart = new DateTimeOffset(at.Year, at.Month, at.Day, at.Hour, at.Minute, 0, TimeSpan.Zero).AddMinutes(-(GetLiveViewQuery.ChartMinutes - 1));

        var sessions = _db.Set<VisitorSessionRow>().AsNoTracking();
        var views = _db.Set<PageViewRow>().AsNoTracking();

        // One after the other: a DbContext runs one query at a time.
        var visitorsNow = await sessions.Where(s => s.LastSeenAt >= onlineSince).Select(s => s.VisitorHash).Distinct().CountAsync(cancellationToken);
        var sessionsToday = await sessions.CountAsync(s => s.StartedAt >= todayStart, cancellationToken);
        var viewsToday = await views.CountAsync(p => p.OccurredAt >= todayStart, cancellationToken);
        var signupsToday = await _db.Users.AsNoTracking().CountAsync(u => u.CreatedAt >= todayStart && u.Role != Role.System, cancellationToken);

        // Thirty minutes of views is small, so the minute buckets are made here rather than in SQL.
        var times = await views.Where(p => p.OccurredAt >= chartStart).Select(p => p.OccurredAt).ToListAsync(cancellationToken);
        var perMinute = times
            .GroupBy(t => new DateTimeOffset(t.Year, t.Month, t.Day, t.Hour, t.Minute, 0, TimeSpan.Zero))
            .Select(g => new PerMinuteDto(g.Key, g.Count()))
            .OrderBy(m => m.Minute)
            .ToList();

        var recent = await sessions
            .Where(s => s.LastSeenAt >= recentSince)
            .OrderByDescending(s => s.LastSeenAt)
            .Take(RecentSessionsCap)
            .Select(s => new { s.VisitorHash, s.LastPath, s.CountryCode, s.Country, s.City, s.Latitude, s.Longitude })
            .ToListAsync(cancellationToken);

        // A visitor with several visits in the window is counted once, by the latest.
        var visitors = recent.GroupBy(s => s.VisitorHash).Select(g => g.First()).ToList();
        var activities = visitors.Select(v => VisitorRules.ActivityOf(v.LastPath)).ToList();

        var usingAi = await _db.Set<UsageEventRow>().AsNoTracking()
            .Where(e => e.Kind == UsageEventRow.AiUse && e.OccurredAt >= recentSince)
            .Select(e => e.UserId).Distinct().CountAsync(cancellationToken);

        var behavior = new LiveBehaviorDto(
            activities.Count(a => a == VisitorActivity.Browsing),
            activities.Count(a => a == VisitorActivity.InNotebook),
            activities.Count(a => a == VisitorActivity.OnPricing),
            usingAi);

        var locations = visitors
            .Where(v => v.CountryCode is not null)
            .GroupBy(v => (v.CountryCode, v.Country, v.City))
            .Select(g => new LiveLocationDto(g.Key.CountryCode!, g.Key.Country ?? g.Key.CountryCode!, g.Key.City, g.Select(v => v.Latitude).FirstOrDefault(l => l is not null), g.Select(v => v.Longitude).FirstOrDefault(l => l is not null), g.Count()))
            .OrderByDescending(l => l.Visitors)
            .ToList();

        return new LiveViewDto(at, visitorsNow, sessionsToday, viewsToday, signupsToday, perMinute, behavior, locations, GeoConfigured: false);
    }

    public async Task<TrafficStatsDto> GetTrafficStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();
        var sessions = await _db.Set<VisitorSessionRow>().AsNoTracking().CountAsync(s => s.StartedAt >= start && s.StartedAt < end, cancellationToken);
        var views = await _db.Set<PageViewRow>().AsNoTracking().CountAsync(p => p.OccurredAt >= start && p.OccurredAt < end, cancellationToken);
        return new TrafficStatsDto(sessions, views);
    }

    public async Task<IReadOnlyList<DayTrafficDto>> GetDailyTrafficAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();

        var sessions = await _db.Set<VisitorSessionRow>().AsNoTracking()
            .Where(s => s.StartedAt >= start && s.StartedAt < end)
            .GroupBy(s => new { s.StartedAt.Year, s.StartedAt.Month, s.StartedAt.Day })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Day, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var views = await _db.Set<PageViewRow>().AsNoTracking()
            .Where(p => p.OccurredAt >= start && p.OccurredAt < end)
            .GroupBy(p => new { p.OccurredAt.Year, p.OccurredAt.Month, p.OccurredAt.Day })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Day, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var days = new Dictionary<DateOnly, int[]>();
        void Add(int year, int month, int day, int slot, int count)
        {
            var key = new DateOnly(year, month, day);
            if (!days.TryGetValue(key, out var row)) days[key] = row = new int[2];
            row[slot] += count;
        }

        foreach (var s in sessions) Add(s.Year, s.Month, s.Day, 0, s.Count);
        foreach (var v in views) Add(v.Year, v.Month, v.Day, 1, v.Count);

        return [.. days.OrderBy(d => d.Key).Select(d => new DayTrafficDto(d.Key, d.Value[0], d.Value[1]))];
    }

    public async Task<TrafficBreakdown> GetBreakdownAsync(DateTimeOffset from, DateTimeOffset to, int take, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();
        var sessions = _db.Set<VisitorSessionRow>().AsNoTracking().Where(s => s.StartedAt >= start && s.StartedAt < end);

        // Sorted before they become records: EF can order what it projects into plain values, not into a constructor call.
        var pages = (await _db.Set<PageViewRow>().AsNoTracking()
            .Where(p => p.OccurredAt >= start && p.OccurredAt < end)
            .GroupBy(p => p.Path)
            .Select(g => new { Name = g.Key, Count = g.Count() })
            .OrderByDescending(c => c.Count).ThenBy(c => c.Name)
            .Take(take)
            .ToListAsync(cancellationToken)).Select(c => new CountDto(c.Name, c.Count)).ToList();

        var referrers = (await sessions
            .Where(s => s.ReferrerHost != null)
            .GroupBy(s => s.ReferrerHost!)
            .Select(g => new { Name = g.Key, Count = g.Count() })
            .OrderByDescending(c => c.Count).ThenBy(c => c.Name)
            .Take(take)
            .ToListAsync(cancellationToken)).Select(c => new CountDto(c.Name, c.Count)).ToList();

        var countries = (await sessions
            .Where(s => s.CountryCode != null)
            .GroupBy(s => new { s.CountryCode, s.Country })
            .Select(g => new { g.Key.CountryCode, g.Key.Country, Count = g.Count() })
            .OrderByDescending(p => p.Count).ThenBy(p => p.Country)
            .Take(take)
            .ToListAsync(cancellationToken)).Select(p => new PlaceDto(p.CountryCode!, p.Country ?? p.CountryCode!, null, p.Count)).ToList();

        var cities = (await sessions
            .Where(s => s.CountryCode != null && s.City != null)
            .GroupBy(s => new { s.CountryCode, s.Country, s.City })
            .Select(g => new { g.Key.CountryCode, g.Key.Country, g.Key.City, Count = g.Count() })
            .OrderByDescending(p => p.Count).ThenBy(p => p.City)
            .Take(take)
            .ToListAsync(cancellationToken)).Select(p => new PlaceDto(p.CountryCode!, p.Country ?? p.CountryCode!, p.City, p.Count)).ToList();
        return new TrafficBreakdown(pages, referrers, countries, cities);
    }

    public async Task<FunnelDto> GetFunnelAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();

        var visits = await _db.Set<VisitorSessionRow>().AsNoTracking().CountAsync(s => s.StartedAt >= start && s.StartedAt < end, cancellationToken);

        // The people who signed up in the range (the owner's own and test accounts are left out) and how far each got.
        var cohort = _db.Users.AsNoTracking().Where(u => u.CreatedAt >= start && u.CreatedAt < end && u.Role == Role.Member);
        var signups = await cohort.CountAsync(cancellationToken);
        var notebooks = await cohort.CountAsync(u => _db.Notebooks.Any(n => n.OwnerId == u.Id), cancellationToken);
        var usedAi = await cohort.CountAsync(u => _db.Set<UsageEventRow>().Any(e => e.UserId == u.Id && e.Kind == UsageEventRow.AiUse), cancellationToken);
        var subscribed = await cohort.CountAsync(u => _db.Subscriptions.Any(s => s.UserId == u.Id && s.Status != SubscriptionStatus.None), cancellationToken);

        return new FunnelDto(visits, signups, notebooks, usedAi, subscribed);
    }
}
