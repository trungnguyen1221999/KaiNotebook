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
public sealed record AdminUserFilter(string? Search, AccountType? AccountType, Role? Role, string? Plan, string Sort);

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
public sealed record AdminUserDto(
    Guid Id,
    string? Email,
    string? Name,
    string? AvatarUrl,
    AccountType AccountType,
    Role Role,
    string Plan,
    bool Complimentary,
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
    DateTimeOffset UpdatedAt);

/// <summary>Subscriptions and what they bring in. The price is per month in <paramref name="Currency"/>.</summary>
/// <param name="MonthlyRecurringRevenue">Subscriptions that are paid up (active, or past due but still in the grace period), times the price.</param>
/// <param name="MrrAfterEndings">The same without subscriptions set to end at the period's end: what keeps coming in if nobody new subscribes.</param>
public sealed record AdminRevenueDto(
    decimal Price,
    string Currency,
    int Active,
    int PastDue,
    int EndingAtPeriodEnd,
    int CanceledLast30Days,
    decimal MonthlyRecurringRevenue,
    decimal MrrAfterEndings,
    bool PaymentsEnabled,
    bool PaymentsTestMode,
    IReadOnlyList<AdminSubscriptionDto> Subscriptions);

/// <summary>The settings that govern plans and tasks, read-only. They are changed in appsettings.json ([configuration.md]).</summary>
public sealed record AdminSettingsDto(
    PlansDto Plans,
    int PastDueGraceDays,
    int TaskMinIntervalMinutes,
    int TaskRunBudgetMinutes,
    int SchedulerTickSeconds,
    int MaxParallelRuns,
    int MaxTasksPerUser);
