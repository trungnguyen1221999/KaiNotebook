using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Billing;

/// <summary>Where a user's paid subscription stands, in the payment provider's terms reduced to what the app needs.</summary>
public enum SubscriptionStatus
{
    /// <summary>A billing account exists but nothing has been paid for (checkout started or abandoned).</summary>
    None,

    /// <summary>Paid and running. It may still be set to end at <see cref="Subscription.CurrentPeriodEnd"/>.</summary>
    Active,

    /// <summary>The last payment failed; the provider is retrying.</summary>
    PastDue,

    /// <summary>Ended.</summary>
    Canceled,
}

/// <summary>
/// A user's subscription to the paid plan, kept in step with the payment provider by what it reports (webhooks, and the
/// checkout the user comes back from). The provider is the source of truth; this is the copy the app decides from.
/// A user has one row, created when they first start a checkout.
/// </summary>
public sealed class Subscription : AuditableEntity
{
    public Guid UserId { get; private set; }

    /// <summary>The provider's id for this user as a customer.</summary>
    public string CustomerId { get; private set; } = "";

    public string? ProviderSubscriptionId { get; private set; }

    public SubscriptionStatus Status { get; private set; }

    /// <summary>When the period already paid for ends (the next payment is due then).</summary>
    public DateTimeOffset? CurrentPeriodEnd { get; private set; }

    /// <summary>The user cancelled: it stays active until <see cref="CurrentPeriodEnd"/> and then ends.</summary>
    public bool CancelAtPeriodEnd { get; private set; }

    /// <summary>When the newest provider event that changed this row was created, so an older one arriving late is ignored.</summary>
    public DateTimeOffset? LastEventAt { get; private set; }

    private Subscription() { }

    public static Subscription Start(Guid userId, string customerId)
    {
        if (string.IsNullOrWhiteSpace(customerId)) throw new DomainException("A subscription needs a customer.");
        var now = DateTimeOffset.UtcNow;
        return new Subscription { Id = Guid.NewGuid(), UserId = userId, CustomerId = customerId, Status = SubscriptionStatus.None, CreatedAt = now, UpdatedAt = now };
    }

    /// <summary>
    /// Takes in what the provider says about the subscription. Returns false (and changes nothing) when the news is older than
    /// what is already known, or is about an earlier subscription that ended while a newer one runs. Repeating the same news is harmless.
    /// </summary>
    public bool Apply(string providerSubscriptionId, SubscriptionStatus status, DateTimeOffset? currentPeriodEnd, bool cancelAtPeriodEnd, DateTimeOffset eventAt)
    {
        if (LastEventAt is { } last && eventAt < last) return false;
        if (ProviderSubscriptionId is not null && ProviderSubscriptionId != providerSubscriptionId
            && status == SubscriptionStatus.Canceled && Status is SubscriptionStatus.Active or SubscriptionStatus.PastDue)
        {
            return false;
        }

        ProviderSubscriptionId = providerSubscriptionId;
        Status = status;
        CurrentPeriodEnd = currentPeriodEnd?.ToUniversalTime();
        CancelAtPeriodEnd = cancelAtPeriodEnd;
        LastEventAt = eventAt.ToUniversalTime();
        Touch();
        return true;
    }

    /// <summary>Whether this subscription gives the paid plan now: while active, and for <paramref name="grace"/> after a period whose payment failed.</summary>
    public bool GrantsPro(DateTimeOffset now, TimeSpan grace) => Status switch
    {
        SubscriptionStatus.Active => true,
        SubscriptionStatus.PastDue => CurrentPeriodEnd is { } end && now <= end + grace,
        _ => false,
    };

    /// <summary>When a failed payment's grace period runs out, or null if the subscription isn't past due.</summary>
    public DateTimeOffset? GraceEndsAt(TimeSpan grace) =>
        Status == SubscriptionStatus.PastDue && CurrentPeriodEnd is { } end ? end + grace : null;
}
