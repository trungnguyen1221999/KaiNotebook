using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Billing;

/// <summary>How often a subscription is billed.</summary>
public enum BillingInterval
{
    Day,
    Week,
    Month,
    Year,
}

/// <summary>
/// What a subscription costs as the payment provider has it: <paramref name="Unit"/> for each <paramref name="Quantity"/>, every
/// <paramref name="IntervalCount"/> <paramref name="Interval"/>s. It is the list price; a coupon the customer used is not taken off.
/// </summary>
public sealed record SubscriptionPrice
{
    public Money Unit { get; }
    public BillingInterval Interval { get; }
    public int IntervalCount { get; }
    public int Quantity { get; }

    private SubscriptionPrice(Money unit, BillingInterval interval, int intervalCount, int quantity)
    {
        Unit = unit;
        Interval = interval;
        IntervalCount = intervalCount;
        Quantity = quantity;
    }

    public static SubscriptionPrice Create(Money unit, BillingInterval interval, int intervalCount = 1, int quantity = 1)
    {
        if (intervalCount < 1) throw new DomainException("A billing interval has to be at least one.");
        if (quantity < 1) throw new DomainException("A subscription has to be for at least one.");
        return new SubscriptionPrice(unit, interval, intervalCount, quantity);
    }

    /// <summary>What one billing period costs in all.</summary>
    public Money PerPeriod => Unit.Times(Quantity);

    /// <summary>The cost spread over a month: a yearly price divided by twelve, a weekly one scaled up. Rounded to the smallest unit.</summary>
    public Money MonthlyEquivalent => PerPeriod.Times(1m / (MonthsPerInterval * IntervalCount));

    private decimal MonthsPerInterval => Interval switch
    {
        BillingInterval.Day => 12m / 365m,
        BillingInterval.Week => 12m / 52m,
        BillingInterval.Month => 1m,
        _ => 12m,
    };
}
