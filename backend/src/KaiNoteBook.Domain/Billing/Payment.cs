using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Billing;

public enum PaymentStatus
{
    /// <summary>The provider tried to collect the invoice and could not (it may try again).</summary>
    Failed,

    /// <summary>The money was collected.</summary>
    Paid,
}

/// <summary>
/// One invoice of a subscription and what became of it: the line of the ledger revenue is worked out from. There is one per provider
/// invoice, so a notification repeated or arriving late can't count a payment twice. Part of the <see cref="Subscription"/> aggregate and
/// created only through it.
/// </summary>
public sealed class Payment : AuditableEntity
{
    public Guid SubscriptionId { get; private set; }

    /// <summary>The provider's id of the invoice, unique across all payments.</summary>
    public string InvoiceId { get; private set; } = "";

    public PaymentStatus Status { get; private set; }

    public decimal AmountValue { get; private set; }

    public string Currency { get; private set; } = "";

    /// <summary>How much of it has been given back so far, in total.</summary>
    public decimal RefundedAmountValue { get; private set; }

    /// <summary>When the money was collected, or when the attempt failed.</summary>
    public DateTimeOffset OccurredAt { get; private set; }

    /// <summary>When the latest refund was made.</summary>
    public DateTimeOffset? RefundedAt { get; private set; }

    /// <summary>The invoice's amount: collected if <see cref="Status"/> is paid, otherwise what could not be collected.</summary>
    public Money Amount => Money.Create(AmountValue, Currency);

    public Money Refunded => Money.Create(RefundedAmountValue, Currency);

    private Payment() { }

    internal static Payment Create(Guid subscriptionId, string invoiceId, Money amount, bool paid, DateTimeOffset at)
    {
        if (string.IsNullOrWhiteSpace(invoiceId)) throw new DomainException("A payment needs an invoice.");
        if (amount.Amount < 0) throw new DomainException("A payment can't be negative.");
        var now = DateTimeOffset.UtcNow;
        return new Payment
        {
            Id = Guid.NewGuid(),
            SubscriptionId = subscriptionId,
            InvoiceId = invoiceId.Trim(),
            Status = paid ? PaymentStatus.Paid : PaymentStatus.Failed,
            AmountValue = amount.Amount,
            Currency = amount.Currency,
            OccurredAt = at.ToUniversalTime(),
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    /// <summary>
    /// Takes in a later report on the same invoice. A failed one that is then paid becomes paid; a paid one stays as it is, so repeating the
    /// news changes nothing. Returns whether anything changed.
    /// </summary>
    internal bool Report(Money amount, bool paid, DateTimeOffset at)
    {
        if (Status == PaymentStatus.Paid || !paid) return false;
        Status = PaymentStatus.Paid;
        AmountValue = amount.Amount;
        Currency = amount.Currency;
        OccurredAt = at.ToUniversalTime();
        Touch();
        return true;
    }

    /// <summary>
    /// Takes in that <paramref name="totalRefunded"/> has been given back in all (the provider reports the running total). Only a larger total
    /// counts, and never more than was paid. Returns whether anything changed.
    /// </summary>
    internal bool Refund(Money totalRefunded, DateTimeOffset at)
    {
        if (Status != PaymentStatus.Paid || totalRefunded.Currency != Currency) return false;
        var total = Math.Min(totalRefunded.Amount, AmountValue);
        if (total <= RefundedAmountValue) return false;
        RefundedAmountValue = total;
        RefundedAt = at.ToUniversalTime();
        Touch();
        return true;
    }
}
