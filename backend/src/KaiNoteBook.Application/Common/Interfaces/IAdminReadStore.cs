using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>How things stand now, platform-wide.</summary>
public sealed record AdminCounts(
    int Users,
    int GoogleUsers,
    int Guests,
    int Admins,
    int Notebooks,
    int ScheduledTasks,
    int EnabledScheduledTasks,
    int StuckRuns);

/// <summary>How many subscriptions are in each state. "Paid up" is active, or past due but still inside the grace period.</summary>
public sealed record AdminSubscriptionCounts(int Active, int PastDue, int PaidUp, int PaidUpEnding, int CanceledLast30Days);

/// <summary>One user with the counts and recent runs the admin's detail page needs.</summary>
public sealed record AdminUserData(User User, Subscription? Subscription, int Notebooks, int Tasks, int EnabledTasks, IReadOnlyList<AdminRunDto> RecentRuns);

/// <summary>
/// Read-only questions the admin dashboard asks across all users: counts, lists, searches. Implemented in Infrastructure with
/// aggregate queries. It never returns notebook content, only who has what and how much.
/// </summary>
public interface IAdminReadStore
{
    /// <param name="stuckBefore">A queued or running run created before this is stuck.</param>
    Task<AdminCounts> GetCountsAsync(DateTimeOffset stuckBefore, CancellationToken cancellationToken = default);

    /// <summary>What happened from <paramref name="from"/> up to (not including) <paramref name="to"/>. AI uses and task runs come from the usage log, which only has what happened since it began.</summary>
    Task<RangeStatsDto> GetRangeStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);

    /// <summary>Activity per day over the same kind of range; days with nothing are left out.</summary>
    Task<IReadOnlyList<DayStatsDto>> GetDailyAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);
    /// <param name="graceCutoff">A past-due subscription whose period ended after this still counts as paid up.</param>
    Task<AdminSubscriptionCounts> GetSubscriptionCountsAsync(DateTimeOffset now, DateTimeOffset graceCutoff, CancellationToken cancellationToken = default);

    /// <param name="now">What "now" is, for plans an admin gave that have not run out.</param>
    /// <param name="graceCutoff">A past-due subscription whose period ended after this still counts as paid up.</param>
    Task<PagedDto<AdminUserRowDto>> ListUsersAsync(AdminUserFilter filter, DateTimeOffset now, DateTimeOffset graceCutoff, int page, int pageSize, CancellationToken cancellationToken = default);

    Task<AdminUserData?> GetUserAsync(Guid userId, int recentRuns, CancellationToken cancellationToken = default);

    /// <summary>The most recently changed subscriptions, newest first.</summary>
    Task<IReadOnlyList<AdminSubscriptionDto>> ListSubscriptionsAsync(int take, CancellationToken cancellationToken = default);

    /// <summary>The subscriptions that are paid up under the rule in <see cref="Subscription.PaidUpAt"/>, for working out recurring revenue.</summary>
    Task<IReadOnlyList<Subscription>> ListPaidUpSubscriptionsAsync(DateTimeOffset graceCutoff, CancellationToken cancellationToken = default);

    /// <summary>Ledger lines that were collected or failed in, or refunded in, the range from <paramref name="from"/> up to (not including) <paramref name="to"/>.</summary>
    Task<IReadOnlyList<Payment>> ListPaymentsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);

    /// <summary>The latest ledger lines with the payer's email, newest first.</summary>
    Task<IReadOnlyList<AdminPaymentDto>> ListRecentPaymentsAsync(int take, CancellationToken cancellationToken = default);

    /// <summary>Where each of the given templates is used: notebooks that start new pages with it, and pages that use it. A template that is not used is not in the answer.</summary>
    Task<IReadOnlyDictionary<Guid, TemplateUsage>> GetTemplateUsageAsync(IReadOnlyCollection<Guid> templateIds, CancellationToken cancellationToken = default);
}
