using KaiNoteBook.Domain.Billing;

namespace KaiNoteBook.Application.Common.Models;

public sealed record UsageDto(int Used, int? Limit);

public sealed record AiUsageDto(int Used, int? Limit, DateTimeOffset? ResetsAt);

/// <summary>
/// A user's paid subscription, as the page shows it.
/// </summary>
/// <param name="Status">"Active", "PastDue" (the last payment failed), "Canceled" or "None".</param>
/// <param name="CurrentPeriodEnd">When the period already paid for ends and the next payment is due.</param>
/// <param name="CancelAtPeriodEnd">The user cancelled: Pro continues until <paramref name="CurrentPeriodEnd"/>.</param>
/// <param name="GraceEndsAt">For a failed payment, when Pro stops if it still hasn't gone through.</param>
public sealed record SubscriptionDto(string Status, DateTimeOffset? CurrentPeriodEnd, bool CancelAtPeriodEnd, DateTimeOffset? GraceEndsAt)
{
    public static SubscriptionDto From(Subscription subscription, TimeSpan grace) =>
        new(subscription.Status.ToString(), subscription.CurrentPeriodEnd, subscription.CancelAtPeriodEnd, subscription.GraceEndsAt(grace));
}

/// <summary>A user's plan, what it allows, and how much of it they have used.</summary>
/// <param name="Complimentary">The paid plan is granted without paying (an admin).</param>
/// <param name="CanUseAi">Guests have to sign in with Google before they can use AI.</param>
/// <param name="Tasks">How many scheduled tasks exist, against the most one user may have (the same for every plan).</param>
/// <param name="TaskRuns">Runs of scheduled tasks used this period, against the plan's allowance.</param>
/// <param name="Plans">What each plan includes and costs, from the same settings the limits come from.</param>
/// <param name="Subscription">The user's paid subscription, if they have started one.</param>
public sealed record EntitlementsDto(
    Plan Plan,
    bool Complimentary,
    bool CanUseAi,
    AiUsageDto Ai,
    UsageDto Notebooks,
    UsageDto Tasks,
    AiUsageDto TaskRuns,
    PlansDto Plans,
    SubscriptionDto? Subscription = null);
