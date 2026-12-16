using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Domain.Billing;
using MediatR;

namespace KaiNoteBook.Application.Queries.Admin;

public sealed class GetAdminOverviewQueryHandler : IRequestHandler<GetAdminOverviewQuery, AdminOverviewDto>
{
    private readonly IAdminReadStore _store;
    private readonly PlanCatalog _plans;
    private readonly SchedulerOptions _scheduler;
    private readonly IPaymentGateway _payments;
    private readonly IAiClient _ai;
    private readonly IWebSearchService _web;
    private readonly IVideoSearchService _videos;
    private readonly ISpeechToTextService _speech;
    private readonly RevenueCalculator _revenue;
    private readonly TimeProvider _clock;

    public GetAdminOverviewQueryHandler(
        IAdminReadStore store,
        PlanCatalog plans,
        SchedulerOptions scheduler,
        IPaymentGateway payments,
        IAiClient ai,
        IWebSearchService web,
        IVideoSearchService videos,
        ISpeechToTextService speech,
        RevenueCalculator revenue,
        TimeProvider clock)
    {
        _store = store;
        _plans = plans;
        _scheduler = scheduler;
        _payments = payments;
        _ai = ai;
        _web = web;
        _videos = videos;
        _speech = speech;
        _revenue = revenue;
        _clock = clock;
    }

    public async Task<AdminOverviewDto> Handle(GetAdminOverviewQuery request, CancellationToken cancellationToken)
    {
        var now = _clock.GetUtcNow();
        var (from, to) = ResolveRange(request.From, request.To, DateOnly.FromDateTime(now.UtcDateTime));
        var compare = ResolveCompare(request.Compare, from, to);

        var counts = await _store.GetCountsAsync(now - _scheduler.StaleAfter, cancellationToken);
        var subscriptions = await _store.GetSubscriptionCountsAsync(now, now - _plans.PastDueGrace, cancellationToken);
        var paidUp = await _store.ListPaidUpSubscriptionsAsync(now - _plans.PastDueGrace, cancellationToken);
        var current = await _store.GetRangeStatsAsync(StartOf(from), StartOf(to.AddDays(1)), cancellationToken);
        var daily = await _store.GetDailyAsync(StartOf(from), StartOf(to.AddDays(1)), cancellationToken);

        RangeStatsDto? previous = null;
        IReadOnlyList<DayStatsDto>? previousDays = null;
        if (compare is var (compareFrom, compareTo))
        {
            previous = await _store.GetRangeStatsAsync(StartOf(compareFrom), StartOf(compareTo.AddDays(1)), cancellationToken);
            previousDays = FillDays(await _store.GetDailyAsync(StartOf(compareFrom), StartOf(compareTo.AddDays(1)), cancellationToken), compareFrom, compareTo);
        }

        return new AdminOverviewDto(
            from, to, current, compare?.From, compare?.To, previous, previousDays, FillDays(daily, from, to),
            counts.Users, counts.GoogleUsers, counts.Guests, counts.Admins,
            counts.Notebooks, counts.ScheduledTasks, counts.EnabledScheduledTasks, counts.StuckRuns,
            subscriptions.Active, subscriptions.PastDue, _revenue.MonthlyRecurring(paidUp, _plans.Currency).Amount, _plans.Currency,
            new SystemStatusDto(_ai.IsConfigured, _web.IsConfigured, _videos.IsConfigured, _speech.IsConfigured, _payments.IsConfigured, _payments.IsTestMode));
    }

    private static DateTimeOffset StartOf(DateOnly day) => new(day.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

    /// <summary>
    /// The days to look at: what was asked for, or the last <see cref="GetAdminOverviewQuery.DefaultDays"/> days ending today. A range given backwards
    /// is turned round, one in the future stops today, and one longer than <see cref="GetAdminOverviewQuery.MaxDays"/> keeps its last days.
    /// </summary>
    public static (DateOnly From, DateOnly To) ResolveRange(DateOnly? from, DateOnly? to, DateOnly today)
    {
        var end = to ?? today;
        var start = from ?? end.AddDays(-(GetAdminOverviewQuery.DefaultDays - 1));
        if (start > end) (start, end) = (end, start);
        // Nothing has happened after today, so a range stops there (a range wholly in the future is just today).
        if (end > today) end = today;
        if (start > end) start = end;
        if (end.DayNumber - start.DayNumber + 1 > GetAdminOverviewQuery.MaxDays) start = end.AddDays(-(GetAdminOverviewQuery.MaxDays - 1));
        return (start, end);
    }

    /// <summary>
    /// The days to compare <paramref name="from"/> to <paramref name="to"/> with, always as many as the range itself so the two line up: the days
    /// right before it (the default, also for anything unknown), the same dates a year earlier, or none.
    /// </summary>
    public static (DateOnly From, DateOnly To)? ResolveCompare(string? compare, DateOnly from, DateOnly to)
    {
        var days = to.DayNumber - from.DayNumber + 1;
        switch (compare?.Trim().ToLowerInvariant())
        {
            case GetAdminOverviewQuery.CompareNone:
                return null;
            case GetAdminOverviewQuery.CompareYear:
                var yearFrom = from.AddYears(-1);
                return (yearFrom, yearFrom.AddDays(days - 1));
            default:
                var previousTo = from.AddDays(-1);
                return (previousTo.AddDays(-(days - 1)), previousTo);
        }
    }

    /// <summary>One entry for every day from <paramref name="from"/> to <paramref name="to"/>, with zeros for days nothing happened, so a chart has no gaps.</summary>
    public static IReadOnlyList<DayStatsDto> FillDays(IReadOnlyList<DayStatsDto> found, DateOnly from, DateOnly to)
    {
        var byDay = found.ToDictionary(d => d.Day);
        return [.. Enumerable.Range(0, to.DayNumber - from.DayNumber + 1).Select(i => from.AddDays(i)).Select(day => byDay.TryGetValue(day, out var d) ? d : new DayStatsDto(day, 0, 0, 0, 0))];
    }
}

public sealed class ListAdminUsersQueryHandler : IRequestHandler<ListAdminUsersQuery, PagedDto<AdminUserRowDto>>
{
    private readonly IAdminReadStore _store;
    private readonly PlanCatalog _plans;
    private readonly TimeProvider _clock;

    public ListAdminUsersQueryHandler(IAdminReadStore store, PlanCatalog plans, TimeProvider clock)
    {
        _store = store;
        _plans = plans;
        _clock = clock;
    }

    public Task<PagedDto<AdminUserRowDto>> Handle(ListAdminUsersQuery request, CancellationToken cancellationToken)
    {
        var pageSize = request.PageSize <= 0 ? ListAdminUsersQuery.DefaultPageSize : Math.Min(request.PageSize, ListAdminUsersQuery.MaxPageSize);
        var search = string.IsNullOrWhiteSpace(request.Search) ? null : request.Search.Trim();
        if (search is { Length: > 100 }) search = search[..100];

        var plan = request.Plan?.Trim().ToLowerInvariant() switch
        {
            "free" => "Free",
            "pro" or "paid" => "Pro",
            _ => null,
        };
        var sort = request.Sort?.Trim().ToLowerInvariant() switch
        {
            "oldest" => "oldest",
            "email" => "email",
            _ => "newest",
        };

        var filter = new AdminUserFilter(search, request.AccountType, request.Role, plan, sort, request.SearchEmails);
        return _store.ListUsersAsync(filter, _clock.GetUtcNow(), _clock.GetUtcNow() - _plans.PastDueGrace, Math.Max(request.Page, 1), pageSize, cancellationToken);
    }
}

public sealed class GetAdminUserQueryHandler : IRequestHandler<GetAdminUserQuery, AdminUserDto?>
{
    private const int RecentRuns = 10;

    private readonly IAdminReadStore _store;
    private readonly IAiUsageStore _usage;
    private readonly IAdminEmailPolicy _adminEmails;
    private readonly PlanCatalog _plans;
    private readonly TimeProvider _clock;

    public GetAdminUserQueryHandler(IAdminReadStore store, IAiUsageStore usage, IAdminEmailPolicy adminEmails, PlanCatalog plans, TimeProvider clock)
    {
        _store = store;
        _usage = usage;
        _adminEmails = adminEmails;
        _plans = plans;
        _clock = clock;
    }

    public async Task<AdminUserDto?> Handle(GetAdminUserQuery request, CancellationToken cancellationToken)
    {
        var data = await _store.GetUserAsync(request.UserId, RecentRuns, cancellationToken);
        if (data is null) return null;

        var user = data.User;
        var now = _clock.GetUtcNow();
        var plan = EntitlementService.PlanFor(user, data.Subscription, now, _plans.PastDueGrace);
        var limits = _plans.For(plan);
        var (start, end) = EntitlementService.FreePeriod(user.CreatedAt, now);
        var aiUsed = await _usage.GetUsedAsync(user.Id, start, cancellationToken);
        var runsUsed = await _usage.GetTaskRunsUsedAsync(user.Id, start, cancellationToken);

        return new AdminUserDto(
            user.Id,
            user.Email?.Value,
            user.Name,
            user.AvatarUrl,
            user.AccountType,
            user.Role,
            plan == Plan.Paid ? "Pro" : "Free",
            Complimentary: user.Role == Domain.Users.ValueObjects.Role.Admin || user.HasComplimentaryPro(now),
            user.HasComplimentaryPro(now) ? user.ComplimentaryProUntil : null,
            AdminFromList: user.Email is { } email && _adminEmails.IsAdminEmail(email),
            AdminByHand: user.Role == Domain.Users.ValueObjects.Role.Admin && user.AdminGrantedByHand,
            user.CreatedAt,
            data.Notebooks,
            data.Tasks,
            data.EnabledTasks,
            new AiUsageDto(aiUsed, limits.AiUsesPerMonth, end),
            new AiUsageDto(runsUsed, limits.TaskRunsPerMonth, end),
            data.Subscription is null ? null : AdminSubscriptionDto.From(data.Subscription, user.Email?.Value),
            data.RecentRuns);
    }
}

public sealed class GetAdminRevenueQueryHandler : IRequestHandler<GetAdminRevenueQuery, AdminRevenueDto>
{
    private const int ListedSubscriptions = 100;
    private const int ListedPayments = 50;

    private readonly IAdminReadStore _store;
    private readonly PlanCatalog _plans;
    private readonly IPaymentGateway _payments;
    private readonly RevenueCalculator _revenue;
    private readonly TimeProvider _clock;

    public GetAdminRevenueQueryHandler(IAdminReadStore store, PlanCatalog plans, IPaymentGateway payments, RevenueCalculator revenue, TimeProvider clock)
    {
        _store = store;
        _plans = plans;
        _payments = payments;
        _revenue = revenue;
        _clock = clock;
    }

    public async Task<AdminRevenueDto> Handle(GetAdminRevenueQuery request, CancellationToken cancellationToken)
    {
        var now = _clock.GetUtcNow();
        var (from, to) = GetAdminOverviewQueryHandler.ResolveRange(request.From, request.To, DateOnly.FromDateTime(now.UtcDateTime));
        var compare = GetAdminOverviewQueryHandler.ResolveCompare(request.Compare, from, to);
        var currency = _plans.Currency;

        var counts = await _store.GetSubscriptionCountsAsync(now, now - _plans.PastDueGrace, cancellationToken);
        var paidUp = await _store.ListPaidUpSubscriptionsAsync(now - _plans.PastDueGrace, cancellationToken);
        var subscriptions = await _store.ListSubscriptionsAsync(ListedSubscriptions, cancellationToken);

        var (start, end) = (StartOf(from), StartOf(to.AddDays(1)));
        var ledger = await _store.ListPaymentsAsync(start, end, cancellationToken);

        RevenueTotalsDto? previous = null;
        IReadOnlyList<RevenueDayDto>? previousDays = null;
        if (compare is var (compareFrom, compareTo))
        {
            var compared = await _store.ListPaymentsAsync(StartOf(compareFrom), StartOf(compareTo.AddDays(1)), cancellationToken);
            previous = RevenueTotalsDto.From(_revenue.Totals(compared, StartOf(compareFrom), StartOf(compareTo.AddDays(1)), currency));
            previousDays = [.. _revenue.PerDay(compared, compareFrom, compareTo, currency).Select(RevenueDayDto.From)];
        }

        return new AdminRevenueDto(
            from,
            to,
            compare?.From,
            compare?.To,
            currency,
            RevenueTotalsDto.From(_revenue.Totals(ledger, start, end, currency)),
            previous,
            [.. _revenue.PerDay(ledger, from, to, currency).Select(RevenueDayDto.From)],
            previousDays,
            _revenue.MonthlyRecurring(paidUp, currency).Amount,
            _revenue.MonthlyRecurring(paidUp, currency, withoutEnding: true).Amount,
            paidUp.Count(s => !_revenue.IsCounted(s, currency)),
            ledger.Count(p => !string.Equals(p.Currency, currency, StringComparison.OrdinalIgnoreCase)),
            counts.Active,
            counts.PastDue,
            counts.PaidUpEnding,
            counts.CanceledLast30Days,
            _payments.IsConfigured,
            _payments.IsTestMode,
            subscriptions,
            await _store.ListRecentPaymentsAsync(ListedPayments, cancellationToken));
    }

    private static DateTimeOffset StartOf(DateOnly day) => new(day.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
}

public sealed class GetAdminAuditQueryHandler : IRequestHandler<GetAdminAuditQuery, IReadOnlyList<AuditEntryDto>>
{
    private readonly IAdminAuditLog _audit;

    public GetAdminAuditQueryHandler(IAdminAuditLog audit)
    {
        _audit = audit;
    }

    public Task<IReadOnlyList<AuditEntryDto>> Handle(GetAdminAuditQuery request, CancellationToken cancellationToken) =>
        _audit.ListRecentAsync("", request.Take <= 0 ? GetAdminAuditQuery.DefaultTake : Math.Min(request.Take, GetAdminAuditQuery.MaxTake), cancellationToken);
}

public sealed class GetAdminSettingsQueryHandler : IRequestHandler<GetAdminSettingsQuery, AdminSettingsDto>
{
    private readonly PlanCatalog _plans;
    private readonly SchedulerOptions _scheduler;
    private readonly IPaymentGateway _payments;

    public GetAdminSettingsQueryHandler(PlanCatalog plans, SchedulerOptions scheduler, IPaymentGateway payments)
    {
        _plans = plans;
        _scheduler = scheduler;
        _payments = payments;
    }

    public Task<AdminSettingsDto> Handle(GetAdminSettingsQuery request, CancellationToken cancellationToken) =>
        Task.FromResult(new AdminSettingsDto(
            PlansDto.From(_plans, _payments.IsConfigured),
            (int)_plans.PastDueGrace.TotalDays,
            _scheduler.MinIntervalMinutes,
            _scheduler.RunBudgetMinutes,
            _scheduler.TickSeconds,
            _scheduler.MaxParallelRuns,
            _scheduler.MaxTasksPerUser));
}
