using System.Linq.Expressions;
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

    // The price is stored as separate columns; Price puts them back together.
    public decimal? PriceAmount { get; private set; }
    public string? PriceCurrency { get; private set; }
    public BillingInterval? PriceInterval { get; private set; }
    public int? PriceIntervalCount { get; private set; }
    public int? PriceQuantity { get; private set; }

    /// <summary>What the provider charges for it, or null while that isn't known (a row from before prices were kept gets one with its next update).</summary>
    public SubscriptionPrice? Price =>
        PriceAmount is { } amount && PriceCurrency is { } currency && PriceInterval is { } interval
            ? SubscriptionPrice.Create(Money.Create(amount, currency), interval, PriceIntervalCount ?? 1, PriceQuantity ?? 1)
            : null;

    private readonly List<Payment> _payments = [];

    /// <summary>The ledger: one line per invoice the provider has reported. Loaded only when asked for (see the specifications).</summary>
    public IReadOnlyCollection<Payment> Payments => _payments.AsReadOnly();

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
    /// A <paramref name="price"/> of null leaves the price known so far as it is.
    /// </summary>
    public bool Apply(string providerSubscriptionId, SubscriptionStatus status, DateTimeOffset? currentPeriodEnd, bool cancelAtPeriodEnd, DateTimeOffset eventAt, SubscriptionPrice? price = null)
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
        if (price is not null)
        {
            PriceAmount = price.Unit.Amount;
            PriceCurrency = price.Unit.Currency;
            PriceInterval = price.Interval;
            PriceIntervalCount = price.IntervalCount;
            PriceQuantity = price.Quantity;
        }

        Touch();
        return true;
    }

    /// <summary>
    /// Writes down what became of one of the provider's invoices: collected, or failed. Returns the ledger line when something changed, or null when
    /// the news repeats what is known (the same invoice reported again, or a failure for one already paid), so it is safe to receive twice.
    /// Needs <see cref="Payments"/> loaded.
    /// </summary>
    public Payment? RecordPayment(string invoiceId, Money amount, bool paid, DateTimeOffset at)
    {
        var existing = _payments.FirstOrDefault(p => p.InvoiceId == invoiceId);
        if (existing is null)
        {
            var payment = Payment.Create(Id, invoiceId, amount, paid, at);
            _payments.Add(payment);
            return payment;
        }

        return existing.Report(amount, paid, at) ? existing : null;
    }

    /// <summary>
    /// Writes down that part of a paid invoice was given back; <paramref name="totalRefunded"/> is the running total, as the provider reports it.
    /// Returns the ledger line when something changed, or null for an unknown invoice or a total that is not larger than what is known.
    /// Needs <see cref="Payments"/> loaded.
    /// </summary>
    public Payment? RecordRefund(string invoiceId, Money totalRefunded, DateTimeOffset at)
    {
        var payment = _payments.FirstOrDefault(p => p.InvoiceId == invoiceId);
        return payment?.Refund(totalRefunded, at) == true ? payment : null;
    }

    /// <summary>
    /// The one rule for "paid up": active, or past due with the period that ran out no earlier than <paramref name="graceCutoff"/> (now minus the
    /// grace period). Written once as an expression so the database can apply the very same rule (<see cref="PaidUpAt"/>) as the code does here.
    /// </summary>
    private static readonly Expression<Func<Subscription, DateTimeOffset, bool>> PaidUpRule =
        (s, graceCutoff) => s.Status == SubscriptionStatus.Active || (s.Status == SubscriptionStatus.PastDue && s.CurrentPeriodEnd >= graceCutoff);

    private static readonly Func<Subscription, DateTimeOffset, bool> PaidUpCheck = PaidUpRule.Compile();

    /// <summary>The paid-up rule as a query condition, with <paramref name="graceCutoff"/> filled in. Use it in database queries instead of repeating the rule.</summary>
    public static Expression<Func<Subscription, bool>> PaidUpAt(DateTimeOffset graceCutoff)
    {
        // A member of a constant is sent to the database as a parameter, the way a captured variable is, instead of being baked into the SQL.
        var cutoff = Expression.Property(Expression.Constant(new Cutoff(graceCutoff)), nameof(Cutoff.Value));
        var body = new ParameterSwap(PaidUpRule.Parameters[1], cutoff).Visit(PaidUpRule.Body);
        return Expression.Lambda<Func<Subscription, bool>>(body, PaidUpRule.Parameters[0]);
    }

    public bool IsPaidUp(DateTimeOffset graceCutoff) => PaidUpCheck(this, graceCutoff.ToUniversalTime());

    /// <summary>Whether this subscription gives the paid plan now: while active, and for <paramref name="grace"/> after a period whose payment failed.</summary>
    public bool GrantsPro(DateTimeOffset now, TimeSpan grace) => IsPaidUp(now - grace);

    /// <summary>When a failed payment's grace period runs out, or null if the subscription isn't past due.</summary>
    public DateTimeOffset? GraceEndsAt(TimeSpan grace) =>
        Status == SubscriptionStatus.PastDue && CurrentPeriodEnd is { } end ? end + grace : null;

    private sealed record Cutoff(DateTimeOffset Value);

    private sealed class ParameterSwap : ExpressionVisitor
    {
        private readonly ParameterExpression _from;
        private readonly Expression _to;

        public ParameterSwap(ParameterExpression from, Expression to)
        {
            _from = from;
            _to = to;
        }

        protected override Expression VisitParameter(ParameterExpression node) => node == _from ? _to : base.VisitParameter(node);
    }
}
