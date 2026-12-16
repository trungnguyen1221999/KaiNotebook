using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>One day's count, for a chart.</summary>
public sealed record DayCountDto(DateOnly Day, int Count);

/// <summary>Whether each outside service the app can use is set up.</summary>
public sealed record SystemStatusDto(bool Ai, bool WebSearch, bool VideoSearch, bool Voice, bool Payments, bool PaymentsTestMode);

/// <summary>What happened in one stretch of days. Compared with the stretch just before it to show whether things are going up or down.</summary>
public sealed record RangeStatsDto(int Signups, int NotebooksCreated, int AiUses, int TaskRuns, int Runs, int FailedRuns);

/// <summary>One day's activity, for the charts.</summary>
public sealed record DayStatsDto(DateOnly Day, int Signups, int AiUses, int TaskRuns, int Runs);

/// <summary>
/// Platform-wide numbers for the admin Overview. Counts only: nothing here is anyone's content. <paramref name="Current"/> covers
/// <paramref name="From"/> to <paramref name="To"/> (both days included, UTC). <paramref name="Previous"/> is what it is compared with, over
/// <paramref name="CompareFrom"/> to <paramref name="CompareTo"/> (the same number of days), with one entry per day in <paramref name="PreviousDays"/>;
/// all four are null when comparing is off. The rest is how things stand now, whatever the range.
/// </summary>
public sealed record AdminOverviewDto(
    DateOnly From,
    DateOnly To,
    RangeStatsDto Current,
    DateOnly? CompareFrom,
    DateOnly? CompareTo,
    RangeStatsDto? Previous,
    IReadOnlyList<DayStatsDto>? PreviousDays,
    IReadOnlyList<DayStatsDto> Days,
    int Users,
    int GoogleUsers,
    int Guests,
    int Admins,
    int Notebooks,
    int ScheduledTasks,
    int EnabledScheduledTasks,
    int StuckRuns,
    int ActiveSubscribers,
    int PastDueSubscribers,
    decimal MonthlyRecurringRevenue,
    string Currency,
    SystemStatusDto System);

/// <summary>What the admin Users list can be narrowed and ordered by.</summary>
/// <param name="Search">Part of the email or name, any case.</param>
/// <param name="Plan">"Free" or "Pro", or null for both.</param>
/// <param name="Sort">"newest" (default), "oldest" or "email".</param>
/// <param name="SearchEmails">False in the admin demo, where the search looks at names only: matching on an email would give it away letter by letter.</param>
public sealed record AdminUserFilter(string? Search, AccountType? AccountType, Role? Role, string? Plan, string Sort, bool SearchEmails = true);

/// <summary>One line of the admin Users list.</summary>
public sealed record AdminUserRowDto(
    Guid Id,
    string? Email,
    string? Name,
    AccountType AccountType,
    Role Role,
    string Plan,
    string? SubscriptionStatus,
    DateTimeOffset CreatedAt,
    int Notebooks,
    int Tasks);

public sealed record PagedDto<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);

/// <summary>A task run as the admin sees it: what happened, never what was written.</summary>
public sealed record AdminRunDto(Guid Id, string TaskName, RunStatus Status, RunTrigger Trigger, DateTimeOffset CreatedAt, DateTimeOffset? FinishedAt, string? Error);

/// <summary>One user in full, for support: account, plan, subscription, usage this period and recent runs. No notebook content.</summary>
/// <param name="Complimentary">On Pro without paying: an admin, or given the plan by an admin.</param>
/// <param name="ComplimentaryProUntil">When a Pro plan given by an admin ends, if one is running.</param>
/// <param name="AdminFromList">The address is on the <c>Admin:Emails</c> list, so the role can only be taken away by removing it there.</param>
/// <param name="AdminByHand">An admin made this user an admin.</param>
public sealed record AdminUserDto(
    Guid Id,
    string? Email,
    string? Name,
    string? AvatarUrl,
    AccountType AccountType,
    Role Role,
    string Plan,
    bool Complimentary,
    DateTimeOffset? ComplimentaryProUntil,
    bool AdminFromList,
    bool AdminByHand,
    DateTimeOffset CreatedAt,
    int Notebooks,
    int Tasks,
    int EnabledTasks,
    AiUsageDto Ai,
    AiUsageDto TaskRuns,
    AdminSubscriptionDto? Subscription,
    IReadOnlyList<AdminRunDto> RecentRuns);

public sealed record AdminSubscriptionDto(
    Guid UserId,
    string? Email,
    SubscriptionStatus Status,
    DateTimeOffset? CurrentPeriodEnd,
    bool CancelAtPeriodEnd,
    DateTimeOffset UpdatedAt,
    AdminPriceDto? Price = null)
{
    public static AdminSubscriptionDto From(Subscription subscription, string? email) => new(
        subscription.UserId, email, subscription.Status, subscription.CurrentPeriodEnd, subscription.CancelAtPeriodEnd, subscription.UpdatedAt,
        subscription.Price is { } price ? AdminPriceDto.From(price) : null);
}

/// <summary>What a subscription costs, as the payment provider has it. <paramref name="MonthlyAmount"/> is that spread over a month.</summary>
public sealed record AdminPriceDto(decimal Amount, string Currency, BillingInterval Interval, int IntervalCount, int Quantity, decimal MonthlyAmount)
{
    public static AdminPriceDto From(SubscriptionPrice price) =>
        new(price.Unit.Amount, price.Unit.Currency, price.Interval, price.IntervalCount, price.Quantity, price.MonthlyEquivalent.Amount);
}

/// <summary>What a sync from the payment provider did. <paramref name="More"/> is true when there were more subscriptions than one run looks at (the least recently changed were left for the next).</summary>
/// <param name="Checked">Subscriptions looked at.</param>
/// <param name="SubscriptionsUpdated">Subscriptions whose status, period, ending or price changed.</param>
/// <param name="PaymentsAdded">Ledger lines that were new, or that went from failed to paid.</param>
/// <param name="RefundsRecorded">Refunds that were new or larger than what was known.</param>
/// <param name="Failed">Subscriptions that could not be read from the provider; the rest still went through.</param>
public sealed record PaymentSyncDto(int Checked, int SubscriptionsUpdated, int PaymentsAdded, int RefundsRecorded, int Failed, bool More);

/// <summary>One line of the payment ledger: an invoice, whether it was collected, and how much of it has been given back.</summary>
public sealed record AdminPaymentDto(string InvoiceId, string? Email, PaymentStatus Status, decimal Amount, decimal Refunded, string Currency, DateTimeOffset At)
{
    public static AdminPaymentDto From(Payment payment, string? email) =>
        new(payment.InvoiceId, email, payment.Status, payment.AmountValue, payment.RefundedAmountValue, payment.Currency, payment.OccurredAt);
}

/// <summary>What was collected over a range, all in <c>Currency</c>.</summary>
public sealed record RevenueTotalsDto(decimal Gross, decimal Refunded, decimal Net, int Payments, int FailedPayments)
{
    public static RevenueTotalsDto From(RevenueTotals totals) =>
        new(totals.Gross.Amount, totals.Refunded.Amount, totals.Net, totals.Payments, totals.FailedPayments);
}

public sealed record RevenueDayDto(DateOnly Day, decimal Gross, decimal Refunded, decimal Net)
{
    public static RevenueDayDto From(RevenueDay day) => new(day.Day, day.Gross.Amount, day.Refunded.Amount, day.Net);
}

/// <summary>
/// Real revenue from the payment ledger over a date range, and what the running subscriptions bring in per month.
/// </summary>
/// <param name="Currency">The currency everything here is in (<c>Plans:Currency</c>); money in another currency is left out and counted below.</param>
/// <param name="Current">Collected, refunded and failed in the range, and <paramref name="Previous"/> in the compared range (null for no comparison).</param>
/// <param name="MonthlyRecurringRevenue">Paid-up subscriptions' prices, each spread over a month and added up.</param>
/// <param name="MrrAfterEndings">The same without subscriptions set to end at the period's end: what keeps coming in if nobody new subscribes.</param>
/// <param name="SubscriptionsNotCounted">Paid-up subscriptions with no known price, or one in another currency, so not in the monthly figure.</param>
/// <param name="PaymentsInOtherCurrency">Ledger lines in the range in another currency, not in the totals.</param>
public sealed record AdminRevenueDto(
    DateOnly From,
    DateOnly To,
    DateOnly? CompareFrom,
    DateOnly? CompareTo,
    string Currency,
    RevenueTotalsDto Current,
    RevenueTotalsDto? Previous,
    IReadOnlyList<RevenueDayDto> Days,
    IReadOnlyList<RevenueDayDto>? PreviousDays,
    decimal MonthlyRecurringRevenue,
    decimal MrrAfterEndings,
    int SubscriptionsNotCounted,
    int PaymentsInOtherCurrency,
    int Active,
    int PastDue,
    int EndingAtPeriodEnd,
    int CanceledLast30Days,
    bool PaymentsEnabled,
    bool PaymentsTestMode,
    IReadOnlyList<AdminSubscriptionDto> Subscriptions,
    IReadOnlyList<AdminPaymentDto> RecentPayments);

/// <summary>The settings that govern plans and tasks, read-only. They are changed in appsettings.json ([configuration.md]).</summary>
public sealed record AdminSettingsDto(
    PlansDto Plans,
    int PastDueGraceDays,
    int TaskMinIntervalMinutes,
    int TaskRunBudgetMinutes,
    int SchedulerTickSeconds,
    int MaxParallelRuns,
    int MaxTasksPerUser);
