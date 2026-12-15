using KaiNoteBook.Application.Commands.Visitors;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Admin;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Application.Visitors;

namespace KaiNoteBook.Application.UnitTests.Queries;

public class VisitorTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 30, 45, TimeSpan.Zero);
    private const string Chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class FakeVisitorStore : IVisitorStore
    {
        public List<VisitRecord> Visits { get; } = [];
        public GeoLocation? LocatedAs { get; private set; }
        public bool StartsVisits { get; init; } = true;
        public LiveViewDto Live { get; init; } = new(Now, 0, 0, 0, 0, [], new LiveBehaviorDto(0, 0, 0, 0), [], false);
        public List<(DateTimeOffset From, DateTimeOffset To)> RangesAsked { get; } = [];

        public async Task<VisitOutcome> RecordAsync(VisitRecord visit, Func<CancellationToken, Task<GeoLocation?>> locate, CancellationToken cancellationToken = default)
        {
            Visits.Add(visit);
            if (!StartsVisits) return new VisitOutcome(false, null);
            LocatedAs = await locate(cancellationToken);
            return new VisitOutcome(true, LocatedAs);
        }

        public Task PurgeBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken = default) => Task.CompletedTask;

        public Task<LiveViewDto> GetLiveAsync(DateTimeOffset now, CancellationToken cancellationToken = default) => Task.FromResult(Live);

        public Task<TrafficStatsDto> GetTrafficStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
        {
            RangesAsked.Add((from, to));
            return Task.FromResult(new TrafficStatsDto(7, 30));
        }

        public Task<IReadOnlyList<DayTrafficDto>> GetDailyTrafficAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<DayTrafficDto>>([new(DateOnly.FromDateTime(to.UtcDateTime.AddDays(-1)), 2, 9)]);

        public Task<TrafficBreakdown> GetBreakdownAsync(DateTimeOffset from, DateTimeOffset to, int take, CancellationToken cancellationToken = default) =>
            Task.FromResult(new TrafficBreakdown([new("/", 5)], [new("google.com", 3)], [new("FI", "Finland", null, 4)], [new("FI", "Finland", "Helsinki", 3)]));

        public Task<FunnelDto> GetFunnelAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default) => Task.FromResult(new FunnelDto(100, 20, 15, 8, 1));
    }

    private sealed class FakeGeo : IGeoLocator
    {
        public bool IsConfigured { get; init; } = true;
        public int Lookups { get; private set; }

        public Task<GeoLocation?> LocateAsync(string? ipAddress, CancellationToken cancellationToken = default)
        {
            Lookups++;
            return Task.FromResult<GeoLocation?>(new("FI", "Finland", "Helsinki", 60.17, 24.94));
        }
    }

    private sealed class FakeHasher : IVisitorHasher
    {
        public string Hash(string ipAddress, string userAgent, DateTimeOffset at) => $"{ipAddress}|{userAgent.Length}|{at:yyyy-MM-dd}";
    }

    private static TrackVisitCommandHandler TrackHandler(FakeVisitorStore store, FakeGeo? geo = null, FakeLiveNotifier? live = null) =>
        new(store, new FakeHasher(), geo ?? new FakeGeo(), live ?? new FakeLiveNotifier(), new FixedClock());

    [Theory]
    [InlineData("/", "/")]
    [InlineData("/dashboard?tab=1#top", "/dashboard")]
    [InlineData("/notebooks/1976424a-daeb-488b-8091-673a681e92dd", "/notebooks/:id")]
    [InlineData("/notebooks/1976424A-DAEB-488B-8091-673A681E92DD/", "/notebooks/:id")]
    [InlineData("/dashboard/pricing/", "/dashboard/pricing")]
    [InlineData("/admin", null)]
    [InlineData("/admin/users/5", null)]
    [InlineData("/api/users/me", null)]
    [InlineData("/_next/static/x.js", null)]
    [InlineData("//evil.example/x", null)]
    [InlineData("dashboard", null)]
    [InlineData("/has space", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void A_page_is_recorded_without_its_query_or_any_id_and_the_admin_area_and_api_are_not_counted(string? path, string? expected) =>
        Assert.Equal(expected, VisitorRules.NormalizePath(path));

    [Fact]
    public void A_very_long_path_is_cut()
    {
        var path = VisitorRules.NormalizePath("/" + new string('a', 500));

        Assert.Equal(VisitorRules.MaxPathLength, path!.Length);
    }

    [Theory]
    [InlineData("https://www.google.com/search?q=notes", "kainotebook.com", "google.com")]
    [InlineData("https://news.ycombinator.com/item?id=1", "kainotebook.com", "news.ycombinator.com")]
    [InlineData("https://kainotebook.com/dashboard", "kainotebook.com", null)]
    [InlineData("https://www.kainotebook.com/", "kainotebook.com", null)]
    [InlineData("android-app://com.google.android.gm", "kainotebook.com", null)]
    [InlineData("not a url", "kainotebook.com", null)]
    [InlineData("", "kainotebook.com", null)]
    [InlineData(null, null, null)]
    public void A_referrer_is_kept_as_a_host_only_and_a_move_inside_the_site_is_not_a_referrer(string? referrer, string? own, string? expected) =>
        Assert.Equal(expected, VisitorRules.ReferrerHost(referrer, own));

    [Theory]
    [InlineData(Chrome, false)]
    [InlineData("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", true)]
    [InlineData("Mozilla/5.0 HeadlessChrome/158.0.0.0 Safari/537.36", true)]
    [InlineData("curl/8.4.0", true)]
    [InlineData("python-requests/2.31", true)]
    [InlineData("", true)]
    [InlineData(null, true)]
    public void Robots_and_scripts_are_not_visitors(string? userAgent, bool isBot) => Assert.Equal(isBot, VisitorRules.IsBot(userAgent));

    [Theory]
    [InlineData("/", VisitorActivity.Browsing)]
    [InlineData("/dashboard", VisitorActivity.Browsing)]
    [InlineData("/notebooks/:id", VisitorActivity.InNotebook)]
    [InlineData("/dashboard/pricing", VisitorActivity.OnPricing)]
    [InlineData("/dashboard/settings/billing", VisitorActivity.OnPricing)]
    public void What_a_visitor_is_doing_is_judged_from_the_page(string path, VisitorActivity expected) => Assert.Equal(expected, VisitorRules.ActivityOf(path));

    [Fact]
    public async Task A_new_visit_goes_to_the_live_feed_with_its_place_but_a_page_in_a_visit_already_open_only_says_the_numbers_changed()
    {
        var live = new FakeLiveNotifier();

        await TrackHandler(new FakeVisitorStore(), live: live).Handle(new TrackVisitCommand("/", null, false, "203.0.113.9", Chrome, null), CancellationToken.None);
        await TrackHandler(new FakeVisitorStore { StartsVisits = false }, live: live).Handle(new TrackVisitCommand("/dashboard", null, false, "203.0.113.9", Chrome, null), CancellationToken.None);

        Assert.Equal([(LiveEventKind.Visit, "New visitor from Helsinki, Finland")], live.Published);
        Assert.Equal(2, live.ChangedCount);
    }

    [Fact]
    public async Task A_visit_that_is_not_counted_tells_the_live_view_nothing()
    {
        var live = new FakeLiveNotifier();

        await TrackHandler(new FakeVisitorStore(), live: live).Handle(new TrackVisitCommand("/", null, false, "203.0.113.9", "Googlebot/2.1", null), CancellationToken.None);
        await TrackHandler(new FakeVisitorStore(), live: live).Handle(new TrackVisitCommand("/admin", null, false, "203.0.113.9", Chrome, null), CancellationToken.None);

        Assert.Empty(live.Published);
        Assert.Equal(0, live.ChangedCount);
    }

    [Fact]
    public async Task A_visitor_with_no_known_place_is_just_a_new_visitor()
    {
        var live = new FakeLiveNotifier();
        var store = new FakeVisitorStore();

        await new TrackVisitCommandHandler(store, new FakeHasher(), new NoPlaceGeo(), live, new FixedClock())
            .Handle(new TrackVisitCommand("/", null, false, "203.0.113.9", Chrome, null), CancellationToken.None);

        Assert.Equal([(LiveEventKind.Visit, "New visitor")], live.Published);
    }

    private sealed class NoPlaceGeo : IGeoLocator
    {
        public bool IsConfigured => false;

        public Task<GeoLocation?> LocateAsync(string? ipAddress, CancellationToken cancellationToken = default) => Task.FromResult<GeoLocation?>(null);
    }

    [Fact]
    public async Task A_page_view_is_recorded_with_an_anonymous_id_the_cleaned_page_and_the_referring_site()
    {
        var store = new FakeVisitorStore();

        await TrackHandler(store).Handle(
            new TrackVisitCommand("/notebooks/1976424a-daeb-488b-8091-673a681e92dd?x=1", "https://www.google.com/", false, "203.0.113.9", Chrome, "kainotebook.com"), CancellationToken.None);

        var visit = Assert.Single(store.Visits);
        Assert.Equal("/notebooks/:id", visit.Path);
        Assert.Equal("google.com", visit.ReferrerHost);
        Assert.False(visit.Heartbeat);
        Assert.Equal(Now, visit.At);
        // The place is looked up for the store only when it starts a new visit.
        Assert.Equal("Helsinki", store.LocatedAs!.City);
    }

    [Fact]
    public async Task Robots_the_admin_area_and_a_missing_address_are_quietly_left_out()
    {
        var store = new FakeVisitorStore();
        var handler = TrackHandler(store);

        await handler.Handle(new TrackVisitCommand("/", null, false, "203.0.113.9", "Googlebot/2.1", null), CancellationToken.None);
        await handler.Handle(new TrackVisitCommand("/admin/users", null, false, "203.0.113.9", Chrome, null), CancellationToken.None);
        await handler.Handle(new TrackVisitCommand("/", null, false, null, Chrome, null), CancellationToken.None);
        await handler.Handle(new TrackVisitCommand("/", null, false, "203.0.113.9", null, null), CancellationToken.None);

        Assert.Empty(store.Visits);
    }

    [Fact]
    public void The_minute_chart_has_a_bar_for_each_of_the_last_30_minutes_with_zeros_where_nothing_was_viewed()
    {
        var current = new DateTimeOffset(2026, 12, 14, 12, 30, 0, TimeSpan.Zero);

        var bars = GetLiveViewQueryHandler.FillMinutes([new(current, 4), new(current.AddMinutes(-2).AddSeconds(10), 1), new(current.AddMinutes(-45), 9)], Now, 30);

        Assert.Equal(30, bars.Count);
        Assert.Equal(current, bars[^1].Minute);
        Assert.Equal(current.AddMinutes(-29), bars[0].Minute);
        Assert.Equal(4, bars[^1].Views);
        Assert.Equal(1, bars[^3].Views);
        // A bar older than the chart is not shown.
        Assert.Equal(5, bars.Sum(b => b.Views));
    }

    [Fact]
    public async Task The_live_view_comes_with_every_minute_filled_in_and_says_whether_places_are_known()
    {
        var handler = new GetLiveViewQueryHandler(new FakeVisitorStore(), new FakeGeo { IsConfigured = false }, new FixedClock());

        var live = await handler.Handle(new GetLiveViewQuery(), CancellationToken.None);

        Assert.Equal(GetLiveViewQuery.ChartMinutes, live.PageViewsPerMinute.Count);
        Assert.False(live.GeoConfigured);
    }

    [Fact]
    public async Task Traffic_is_compared_with_the_days_before_and_can_be_compared_with_nothing()
    {
        var store = new FakeVisitorStore();
        var handler = new GetTrafficQueryHandler(store, new FakeGeo(), new FixedClock());

        var traffic = await handler.Handle(new GetTrafficQuery(new DateOnly(2026, 12, 8), new DateOnly(2026, 12, 14)), CancellationToken.None);

        Assert.Equal(7, traffic.Days.Count);
        Assert.Equal(7, traffic.PreviousDays!.Count);
        Assert.Equal(new DateOnly(2026, 12, 1), traffic.CompareFrom);
        Assert.Equal(new TrafficStatsDto(7, 30), traffic.Previous);
        Assert.Equal(new FunnelDto(100, 20, 15, 8, 1), traffic.Funnel);
        Assert.Equal("Helsinki", traffic.TopCities.Single().City);

        var alone = await handler.Handle(new GetTrafficQuery(new DateOnly(2026, 12, 8), new DateOnly(2026, 12, 14), "none"), CancellationToken.None);

        Assert.Null(alone.Previous);
        Assert.Null(alone.PreviousDays);
    }
}
