using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Admin;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Application.UnitTests.Queries;

public class AdminTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class FakeAdminReadStore : IAdminReadStore
    {
        public AdminCounts Counts { get; init; } = new(10, 6, 2, 1, 20, 5, 4, 1);
        public RangeStatsDto Range { get; init; } = new(3, 4, 30, 12, 40, 4);
        public AdminSubscriptionCounts Subscriptions { get; init; } = new(5, 1, 5, 2, 1);
        public IReadOnlyList<DayStatsDto> Daily { get; init; } = [];
        public AdminUserData? UserData { get; init; }
        public AdminUserFilter? LastFilter { get; private set; }
        public int LastPage { get; private set; }
        public int LastPageSize { get; private set; }
        public DateTimeOffset LastGraceCutoff { get; private set; }
        public List<(DateTimeOffset From, DateTimeOffset To)> RangesAsked { get; } = [];

        public Task<AdminCounts> GetCountsAsync(DateTimeOffset stuckBefore, CancellationToken cancellationToken = default) => Task.FromResult(Counts);

        public Task<RangeStatsDto> GetRangeStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
        {
            RangesAsked.Add((from, to));
            return Task.FromResult(Range);
        }

        public Task<IReadOnlyList<DayStatsDto>> GetDailyAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default) => Task.FromResult(Daily);

        public Task<AdminSubscriptionCounts> GetSubscriptionCountsAsync(DateTimeOffset now, DateTimeOffset graceCutoff, CancellationToken cancellationToken = default) => Task.FromResult(Subscriptions);

        public DateTimeOffset LastNow { get; private set; }

        public Task<PagedDto<AdminUserRowDto>> ListUsersAsync(AdminUserFilter filter, DateTimeOffset now, DateTimeOffset graceCutoff, int page, int pageSize, CancellationToken cancellationToken = default)
        {
            LastFilter = filter;
            LastPage = page;
            LastPageSize = pageSize;
            LastNow = now;
            LastGraceCutoff = graceCutoff;
            return Task.FromResult(new PagedDto<AdminUserRowDto>([], page, pageSize, 0));
        }

        public Task<AdminUserData?> GetUserAsync(Guid userId, int recentRuns, CancellationToken cancellationToken = default) => Task.FromResult(UserData);

        public Task<IReadOnlyList<AdminSubscriptionDto>> ListSubscriptionsAsync(int take, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<AdminSubscriptionDto>>([]);

        public IReadOnlyList<Subscription> PaidUp { get; init; } = [];
        public IReadOnlyList<Payment> Ledger { get; init; } = [];
        public List<(DateTimeOffset From, DateTimeOffset To)> LedgerRangesAsked { get; } = [];

        public Task<IReadOnlyList<Subscription>> ListPaidUpSubscriptionsAsync(DateTimeOffset graceCutoff, CancellationToken cancellationToken = default) => Task.FromResult(PaidUp);

        public Task<IReadOnlyList<Payment>> ListPaymentsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
        {
            LedgerRangesAsked.Add((from, to));
            return Task.FromResult<IReadOnlyList<Payment>>([.. Ledger.Where(p => (p.OccurredAt >= from && p.OccurredAt < to) || (p.RefundedAt >= from && p.RefundedAt < to))]);
        }

        public Task<IReadOnlyList<AdminPaymentDto>> ListRecentPaymentsAsync(int take, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<AdminPaymentDto>>([]);

        public IReadOnlyDictionary<Guid, TemplateUsage> TemplateUses { get; init; } = new Dictionary<Guid, TemplateUsage>();

        public Task<IReadOnlyDictionary<Guid, TemplateUsage>> GetTemplateUsageAsync(IReadOnlyCollection<Guid> templateIds, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyDictionary<Guid, TemplateUsage>>(TemplateUses.Where(u => templateIds.Contains(u.Key)).ToDictionary(u => u.Key, u => u.Value));
    }

    private static Subscription Priced(decimal amount, BillingInterval interval = BillingInterval.Month, bool endsAtPeriodEnd = false, string currency = "EUR")
    {
        var subscription = Subscription.Start(Guid.NewGuid(), $"cus_{Guid.NewGuid():N}");
        subscription.Apply($"sub_{Guid.NewGuid():N}", SubscriptionStatus.Active, Now.AddDays(10), endsAtPeriodEnd, Now, SubscriptionPrice.Create(Money.Create(amount, currency), interval));
        return subscription;
    }

    private static GetAdminOverviewQueryHandler OverviewHandler(FakeAdminReadStore store, FakePaymentGateway? payments = null, FakeAiClient? ai = null, FakeSearch? web = null, FakeSearch? videos = null, FakeSpeechToText? speech = null) =>
        new(store, Plans, new SchedulerOptions(), payments ?? new FakePaymentGateway(), ai ?? new FakeAiClient(), web ?? new FakeSearch(), videos ?? new FakeSearch(), speech ?? new FakeSpeechToText(), new RevenueCalculator(), new FixedClock());

    private sealed class FakeAdminEmails(params string[] emails) : IAdminEmailPolicy
    {
        public bool IsAdminEmail(Email email) => emails.Contains(email.Value);
    }

    private sealed class FakeTokens : IJwtTokenGenerator
    {
        public string GenerateToken(User user) => "token";
    }

    private static readonly PlanCatalog Plans = new(new PlanOptions());

    [Fact]
    public async Task Taking_an_address_off_the_admin_list_demotes_the_account_at_the_next_sign_in_and_putting_it_on_promotes()
    {
        var wasAdmin = User.CreateFromGoogle("g-1", Email.Create("former@example.com"), "Former", null);
        wasAdmin.PromoteToAdmin();
        var member = User.CreateFromGoogle("g-2", Email.Create("new-admin@example.com"), "New", null);
        var stays = User.CreateFromGoogle("g-3", Email.Create("stays@example.com"), "Stays", null);
        stays.PromoteToAdmin();
        var users = new FakeRepository<User>(wasAdmin, member, stays);
        var handler = new SignInWithGoogleCommandHandler(users, new FakeUnitOfWork(), new FakeAdminEmails("new-admin@example.com", "stays@example.com"), new FakeTokens(), new FakeLiveNotifier());

        await handler.Handle(new("g-1", "former@example.com", "Former", null, null), CancellationToken.None);
        await handler.Handle(new("g-2", "new-admin@example.com", "New", null, null), CancellationToken.None);
        await handler.Handle(new("g-3", "stays@example.com", "Stays", null, null), CancellationToken.None);

        Assert.Equal(Role.Member, wasAdmin.Role);
        Assert.Equal(Role.Admin, member.Role);
        Assert.Equal(Role.Admin, stays.Role);
    }

    [Fact]
    public void An_admin_is_on_Pro_and_so_is_a_paid_up_subscriber_but_a_lapsed_one_is_on_Free()
    {
        var grace = TimeSpan.FromDays(3);
        var admin = TestEntitlements.GoogleUser("admin@example.com");
        admin.PromoteToAdmin();
        var user = TestEntitlements.GoogleUser();
        var paying = Subscription.Start(user.Id, "cus_1");
        paying.Apply("sub_1", SubscriptionStatus.Active, Now.AddDays(5), false, Now);
        var lapsed = Subscription.Start(user.Id, "cus_2");
        lapsed.Apply("sub_2", SubscriptionStatus.PastDue, Now.AddDays(-10), false, Now);

        Assert.Equal(Plan.Paid, EntitlementService.PlanFor(admin, null, Now, grace));
        Assert.Equal(Plan.Paid, EntitlementService.PlanFor(user, paying, Now, grace));
        Assert.Equal(Plan.Free, EntitlementService.PlanFor(user, lapsed, Now, grace));
        Assert.Equal(Plan.Free, EntitlementService.PlanFor(user, null, Now, grace));
    }

    [Fact]
    public void A_chart_gets_one_entry_for_each_day_with_zeros_where_nothing_happened()
    {
        var today = new DateOnly(2026, 12, 14);

        var days = GetAdminOverviewQueryHandler.FillDays([new(today, 3, 0, 0, 5), new(today.AddDays(-2), 1, 2, 0, 0)], today.AddDays(-3), today);

        Assert.Equal([new DateOnly(2026, 12, 11), new DateOnly(2026, 12, 12), new DateOnly(2026, 12, 13), today], days.Select(d => d.Day));
        Assert.Equal([0, 1, 0, 3], days.Select(d => d.Signups));
        Assert.Equal([0, 2, 0, 0], days.Select(d => d.AiUses));
        Assert.Equal([0, 0, 0, 5], days.Select(d => d.Runs));
    }

    [Theory]
    [InlineData(null, null, "2026-11-15", "2026-12-14")]
    [InlineData("2026-12-01", "2026-12-10", "2026-12-01", "2026-12-10")]
    [InlineData("2026-12-10", "2026-12-01", "2026-12-01", "2026-12-10")]
    [InlineData("2026-12-01", "2027-02-01", "2026-12-01", "2026-12-14")]
    [InlineData("2020-01-01", "2026-12-14", "2025-12-14", "2026-12-14")]
    [InlineData("2026-12-20", "2027-03-01", "2026-12-14", "2026-12-14")]
    public void The_range_defaults_to_30_days_is_turned_round_if_backwards_and_never_passes_today_or_366_days(string? from, string? to, string expectedFrom, string expectedTo)
    {
        var (start, end) = GetAdminOverviewQueryHandler.ResolveRange(from is null ? null : DateOnly.Parse(from), to is null ? null : DateOnly.Parse(to), new DateOnly(2026, 12, 14));

        Assert.Equal(DateOnly.Parse(expectedFrom), start);
        Assert.Equal(DateOnly.Parse(expectedTo), end);
    }

    [Theory]
    [InlineData(null, "2026-12-08", "2026-12-14", "2026-12-01", "2026-12-07")]
    [InlineData("previous", "2026-12-08", "2026-12-14", "2026-12-01", "2026-12-07")]
    [InlineData("whatever", "2026-12-14", "2026-12-14", "2026-12-13", "2026-12-13")]
    [InlineData("year", "2026-12-08", "2026-12-14", "2025-12-08", "2025-12-14")]
    [InlineData("YEAR", "2024-02-28", "2024-03-02", "2023-02-28", "2023-03-03")]
    public void A_range_is_compared_with_as_many_days_before_it_or_a_year_earlier(string? compare, string from, string to, string expectedFrom, string expectedTo)
    {
        var result = GetAdminOverviewQueryHandler.ResolveCompare(compare, DateOnly.Parse(from), DateOnly.Parse(to));

        Assert.Equal((DateOnly.Parse(expectedFrom), DateOnly.Parse(expectedTo)), result);
    }

    [Fact]
    public async Task Comparing_can_be_switched_off_and_then_nothing_is_read_for_it()
    {
        var store = new FakeAdminReadStore();
        var handler = OverviewHandler(store);

        var overview = await handler.Handle(new(new DateOnly(2026, 12, 8), new DateOnly(2026, 12, 14), "none"), CancellationToken.None);

        Assert.Null(overview.Previous);
        Assert.Null(overview.PreviousDays);
        Assert.Null(overview.CompareFrom);
        Assert.Single(store.RangesAsked);
    }

    [Fact]
    public async Task The_overview_reports_this_range_the_stretch_before_it_and_which_services_are_set_up()
    {
        // Two monthly subscriptions and a yearly one, from the prices Stripe reported: 20 + 30 + 120 / 12.
        var store = new FakeAdminReadStore { PaidUp = [Priced(20m), Priced(30m), Priced(120m, BillingInterval.Year)] };
        var handler = OverviewHandler(
            store, new FakePaymentGateway { IsTestMode = true }, new FakeAiClient { IsConfigured = true },
            new FakeSearch { IsConfigured = false }, new FakeSearch { IsConfigured = true }, new FakeSpeechToText { IsConfigured = false });

        var overview = await handler.Handle(new(new DateOnly(2026, 12, 8), new DateOnly(2026, 12, 14)), CancellationToken.None);

        Assert.Equal(new DateOnly(2026, 12, 8), overview.From);
        Assert.Equal(7, overview.Days.Count);
        // Seven days, then the seven days right before them; each runs from midnight to midnight UTC.
        Assert.Equal(
            [(new DateTimeOffset(2026, 12, 8, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 12, 15, 0, 0, 0, TimeSpan.Zero)),
             (new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 12, 8, 0, 0, 0, TimeSpan.Zero))],
            store.RangesAsked);
        Assert.Equal(3, overview.Current.Signups);
        Assert.Equal(new DateOnly(2026, 12, 1), overview.CompareFrom);
        Assert.Equal(new DateOnly(2026, 12, 7), overview.CompareTo);
        Assert.Equal(7, overview.PreviousDays!.Count);
        Assert.Equal(10, overview.Users);
        Assert.Equal(2, overview.Guests);
        Assert.Equal(5, overview.ActiveSubscribers);
        Assert.Equal(60m, overview.MonthlyRecurringRevenue);
        Assert.Equal("EUR", overview.Currency);
        Assert.Equal(new SystemStatusDto(Ai: true, WebSearch: false, VideoSearch: true, Voice: false, Payments: true, PaymentsTestMode: true), overview.System);
    }

    [Fact]
    public async Task The_revenue_page_counts_what_keeps_coming_in_without_the_subscriptions_that_are_ending()
    {
        var store = new FakeAdminReadStore { PaidUp = [Priced(30m), Priced(30m, endsAtPeriodEnd: true), Priced(10m, endsAtPeriodEnd: true)] };
        var handler = new GetAdminRevenueQueryHandler(store, Plans, new FakePaymentGateway(), new RevenueCalculator(), new FixedClock());

        var revenue = await handler.Handle(new(), CancellationToken.None);

        Assert.Equal(70m, revenue.MonthlyRecurringRevenue);
        Assert.Equal(30m, revenue.MrrAfterEndings);
        Assert.Equal(2, revenue.EndingAtPeriodEnd);
        Assert.Equal(1, revenue.PastDue);
        Assert.Equal(0, revenue.SubscriptionsNotCounted);
    }

    [Fact]
    public async Task The_revenue_page_reports_what_was_collected_in_the_range_against_the_stretch_before_and_counts_what_it_left_out()
    {
        var subscription = Priced(30m);
        // 8 to 14 December is the range; 1 to 7 December is the stretch before it.
        subscription.RecordPayment("in_now", Money.Create(30m, "EUR"), true, new DateTimeOffset(2026, 12, 10, 8, 0, 0, TimeSpan.Zero));
        subscription.RecordPayment("in_before", Money.Create(25m, "EUR"), true, new DateTimeOffset(2026, 12, 3, 8, 0, 0, TimeSpan.Zero));
        subscription.RecordPayment("in_usd", Money.Create(40m, "USD"), true, new DateTimeOffset(2026, 12, 11, 8, 0, 0, TimeSpan.Zero));
        subscription.RecordRefund("in_before", Money.Create(5m, "EUR"), new DateTimeOffset(2026, 12, 12, 8, 0, 0, TimeSpan.Zero));
        var unpriced = Subscription.Start(Guid.NewGuid(), "cus_unpriced");
        unpriced.Apply("sub_x", SubscriptionStatus.Active, Now.AddDays(5), false, Now);
        var store = new FakeAdminReadStore { PaidUp = [subscription, unpriced], Ledger = [.. subscription.Payments] };
        var handler = new GetAdminRevenueQueryHandler(store, Plans, new FakePaymentGateway(), new RevenueCalculator(), new FixedClock());

        var revenue = await handler.Handle(new(new DateOnly(2026, 12, 8), new DateOnly(2026, 12, 14)), CancellationToken.None);

        Assert.Equal("EUR", revenue.Currency);
        Assert.Equal((30m, 5m, 25m, 1), (revenue.Current.Gross, revenue.Current.Refunded, revenue.Current.Net, revenue.Current.Payments));
        Assert.Equal((25m, 0m, 25m, 1), (revenue.Previous!.Gross, revenue.Previous.Refunded, revenue.Previous.Net, revenue.Previous.Payments));
        Assert.Equal(7, revenue.Days.Count);
        Assert.Equal(7, revenue.PreviousDays!.Count);
        Assert.Equal(30m, revenue.Days.Single(d => d.Day == new DateOnly(2026, 12, 10)).Gross);
        Assert.Equal(1, revenue.PaymentsInOtherCurrency);
        Assert.Equal(1, revenue.SubscriptionsNotCounted);
        Assert.Equal(30m, revenue.MonthlyRecurringRevenue);
    }

    [Fact]
    public async Task The_user_list_is_capped_at_a_hundred_and_what_was_typed_is_cleaned_up()
    {
        var store = new FakeAdminReadStore();
        var handler = new ListAdminUsersQueryHandler(store, Plans, new FixedClock());

        await handler.Handle(new("  kai  ", AccountType.Google, null, "PRO", "Email", 0, 100_000), CancellationToken.None);

        Assert.Equal(1, store.LastPage);
        Assert.Equal(ListAdminUsersQuery.MaxPageSize, store.LastPageSize);
        Assert.Equal("kai", store.LastFilter!.Search);
        Assert.Equal("Pro", store.LastFilter.Plan);
        Assert.Equal("email", store.LastFilter.Sort);
        Assert.Equal(AccountType.Google, store.LastFilter.AccountType);
        Assert.Equal(Now - TimeSpan.FromDays(3), store.LastGraceCutoff);

        await handler.Handle(new("   ", null, null, "nonsense", "whatever", 3, 0), CancellationToken.None);

        Assert.Null(store.LastFilter!.Search);
        Assert.Null(store.LastFilter.Plan);
        Assert.Equal("newest", store.LastFilter.Sort);
        Assert.Equal(3, store.LastPage);
        Assert.Equal(ListAdminUsersQuery.DefaultPageSize, store.LastPageSize);
    }

    [Fact]
    public async Task A_users_page_shows_their_plan_and_usage_this_period_and_an_unknown_user_is_not_found()
    {
        var user = TestEntitlements.GoogleUser();
        var usage = new FakeAiUsageStore();
        var (start, _) = EntitlementService.FreePeriod(user.CreatedAt, Now);
        await usage.TryReserveAsync(user.Id, start, 20);
        await usage.TryReserveTaskRunAsync(user.Id, start, 10);
        var data = new AdminUserData(user, null, Notebooks: 3, Tasks: 2, EnabledTasks: 1, []);
        var handler = new GetAdminUserQueryHandler(new FakeAdminReadStore { UserData = data }, usage, new FakeAdminEmails(), Plans, new FixedClock());

        var found = await handler.Handle(new(user.Id), CancellationToken.None);
        var missing = await new GetAdminUserQueryHandler(new FakeAdminReadStore(), usage, new FakeAdminEmails(), Plans, new FixedClock()).Handle(new(Guid.NewGuid()), CancellationToken.None);

        Assert.Equal("Free", found!.Plan);
        Assert.False(found.Complimentary);
        Assert.Equal(new AiUsageDto(1, 20, found.Ai.ResetsAt), found.Ai);
        Assert.Equal(1, found.TaskRuns.Used);
        Assert.Equal(10, found.TaskRuns.Limit);
        Assert.Equal(3, found.Notebooks);
        Assert.Null(found.Subscription);
        Assert.Null(missing);
    }

    [Fact]
    public async Task A_user_given_Pro_shows_as_Pro_with_when_it_ends_and_where_an_admin_role_comes_from()
    {
        var gifted = TestEntitlements.GoogleUser("gift@example.com");
        gifted.GrantComplimentaryPro(30, Now);
        var owner = TestEntitlements.GoogleUser("owner@example.com");
        owner.PromoteToAdmin();
        var byHand = TestEntitlements.GoogleUser("hand@example.com");
        byHand.MakeAdminByHand();
        var usage = new FakeAiUsageStore();
        var emails = new FakeAdminEmails("owner@example.com");

        async Task<AdminUserDto> Read(User u) =>
            (await new GetAdminUserQueryHandler(new FakeAdminReadStore { UserData = new AdminUserData(u, null, 0, 0, 0, []) }, usage, emails, Plans, new FixedClock()).Handle(new(u.Id), CancellationToken.None))!;

        var giftedDto = await Read(gifted);
        var ownerDto = await Read(owner);
        var handDto = await Read(byHand);

        Assert.Equal(("Pro", true, Now.AddDays(30)), (giftedDto.Plan, giftedDto.Complimentary, giftedDto.ComplimentaryProUntil));
        Assert.Equal((true, false), (ownerDto.AdminFromList, ownerDto.AdminByHand));
        Assert.Equal((false, true), (handDto.AdminFromList, handDto.AdminByHand));
    }

    [Fact]
    public async Task The_settings_page_shows_the_numbers_that_govern_plans_and_tasks()
    {
        var handler = new GetAdminSettingsQueryHandler(Plans, new SchedulerOptions { MinIntervalMinutes = 30 }, new FakePaymentGateway());

        var settings = await handler.Handle(new(), CancellationToken.None);

        Assert.Equal(3, settings.PastDueGraceDays);
        Assert.Equal(30, settings.TaskMinIntervalMinutes);
        Assert.Equal(250, settings.Plans.Paid.TaskRunsPerMonth);
        Assert.Equal(50, settings.MaxTasksPerUser);
    }
}
