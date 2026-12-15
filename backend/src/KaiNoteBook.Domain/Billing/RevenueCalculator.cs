using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Billing;

/// <summary>What was collected over a period, in one currency. Made by <see cref="RevenueCalculator"/>.</summary>
/// <remarks>Gross is money collected from invoices paid in the period; Refunded is money given back in it, whichever period the invoice was paid in.</remarks>
public sealed record RevenueTotals
{
    public Money Gross { get; }
    public Money Refunded { get; }

    /// <summary>How many invoices were paid in the period.</summary>
    public int Payments { get; }

    /// <summary>How many invoices failed to be collected in the period.</summary>
    public int FailedPayments { get; }

    /// <summary>Gross minus refunded as a plain number: it is below zero when more was given back than was collected in the period (refunds of earlier payments).</summary>
    public decimal Net => Gross.Difference(Refunded);

    private RevenueTotals(Money gross, Money refunded, int payments, int failedPayments)
    {
        Gross = gross;
        Refunded = refunded;
        Payments = payments;
        FailedPayments = failedPayments;
    }

    internal static RevenueTotals Create(Money gross, Money refunded, int payments, int failedPayments) => new(gross, refunded, payments, failedPayments);
}

/// <summary>One day of <see cref="RevenueTotals"/> (days are UTC). Made by <see cref="RevenueCalculator"/>.</summary>
public sealed record RevenueDay
{
    public DateOnly Day { get; }
    public Money Gross { get; }
    public Money Refunded { get; }

    public decimal Net => Gross.Difference(Refunded);

    private RevenueDay(DateOnly day, Money gross, Money refunded)
    {
        Day = day;
        Gross = gross;
        Refunded = refunded;
    }

    internal static RevenueDay Create(DateOnly day, Money gross, Money refunded) => new(day, gross, refunded);
}

/// <summary>
/// Works revenue out of subscriptions and the payment ledger, so the rules live in one place and not in each report: what a subscription brings
/// in per month whatever its billing interval, and what was really collected and given back. It has no state and touches no database; it is
/// given the rows to add up. Money in a currency other than the one asked for is left out (amounts in different currencies can't be added
/// without an exchange rate), and callers report how much was left out.
/// </summary>
public sealed class RevenueCalculator
{
    /// <summary>
    /// Monthly recurring revenue of the given (paid-up) subscriptions: each one's price spread over a month, added up. A subscription whose price
    /// is not known, or is in another currency, adds nothing. With <paramref name="withoutEnding"/> those set to end at their period's end
    /// are left out too, which is what keeps coming in if nobody new subscribes.
    /// </summary>
    public Money MonthlyRecurring(IEnumerable<Subscription> paidUp, string currency, bool withoutEnding = false)
    {
        var total = Money.Zero(currency);
        foreach (var subscription in paidUp)
        {
            if (withoutEnding && subscription.CancelAtPeriodEnd) continue;
            if (Counted(subscription, total.Currency) is { } price) total += price.MonthlyEquivalent;
        }

        return total;
    }

    /// <summary>Whether <see cref="MonthlyRecurring"/> adds this subscription up: its price is known and in <paramref name="currency"/>.</summary>
    public bool IsCounted(Subscription subscription, string currency) => Counted(subscription, Money.Zero(currency).Currency) is not null;

    /// <summary>What was collected and given back from <paramref name="from"/> up to (not including) <paramref name="to"/>.</summary>
    public RevenueTotals Totals(IEnumerable<Payment> payments, DateTimeOffset from, DateTimeOffset to, string currency)
    {
        var gross = Money.Zero(currency);
        var refunded = gross;
        var paid = 0;
        var failed = 0;

        foreach (var payment in payments.Where(p => p.Currency == gross.Currency))
        {
            if (payment.OccurredAt >= from && payment.OccurredAt < to)
            {
                if (payment.Status == PaymentStatus.Paid)
                {
                    gross += payment.Amount;
                    paid++;
                }
                else
                {
                    failed++;
                }
            }

            if (payment.RefundedAt is { } at && at >= from && at < to) refunded += payment.Refunded;
        }

        return RevenueTotals.Create(gross, refunded, paid, failed);
    }

    /// <summary>
    /// Collected and refunded per day from <paramref name="from"/> to <paramref name="to"/> (both included), with days where nothing happened
    /// filled in. A refund counts on the day it was made, not on the day of the payment.
    /// </summary>
    public IReadOnlyList<RevenueDay> PerDay(IEnumerable<Payment> payments, DateOnly from, DateOnly to, string currency)
    {
        var zero = Money.Zero(currency);
        var gross = new Dictionary<DateOnly, Money>();
        var refunded = new Dictionary<DateOnly, Money>();

        foreach (var payment in payments.Where(p => p.Currency == zero.Currency))
        {
            if (payment.Status == PaymentStatus.Paid) Add(gross, DateOnly.FromDateTime(payment.OccurredAt.UtcDateTime), payment.Amount);
            if (payment.RefundedAt is { } at) Add(refunded, DateOnly.FromDateTime(at.UtcDateTime), payment.Refunded);
        }

        var days = new List<RevenueDay>();
        for (var day = from; day <= to; day = day.AddDays(1))
        {
            days.Add(RevenueDay.Create(day, gross.GetValueOrDefault(day, zero), refunded.GetValueOrDefault(day, zero)));
        }

        return days;

        static void Add(Dictionary<DateOnly, Money> sums, DateOnly day, Money amount) => sums[day] = sums.TryGetValue(day, out var sum) ? sum + amount : amount;
    }

    private static SubscriptionPrice? Counted(Subscription subscription, string currency) =>
        subscription.Price is { } price && price.Unit.Currency == currency ? price : null;
}
