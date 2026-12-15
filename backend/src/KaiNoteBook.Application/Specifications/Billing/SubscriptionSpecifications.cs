using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Billing;

namespace KaiNoteBook.Application.Specifications.Billing;

/// <summary>A user's subscription, if they have started one.</summary>
public sealed class SubscriptionByUserSpecification : BaseSpecification<Subscription>
{
    public SubscriptionByUserSpecification(Guid userId) : base(s => s.UserId == userId)
    {
    }
}

/// <summary>The subscription of the customer the provider names, with its payment ledger, for recording a payment or a refund.</summary>
public sealed class SubscriptionWithPaymentsByCustomerSpecification : BaseSpecification<Subscription>
{
    public SubscriptionWithPaymentsByCustomerSpecification(string customerId) : base(s => s.CustomerId == customerId)
    {
        AddInclude(s => s.Payments);
    }
}

/// <summary>A user's subscription with its payment ledger.</summary>
public sealed class SubscriptionWithPaymentsByUserSpecification : BaseSpecification<Subscription>
{
    public SubscriptionWithPaymentsByUserSpecification(Guid userId) : base(s => s.UserId == userId)
    {
        AddInclude(s => s.Payments);
    }
}

/// <summary>Every subscription (even one whose checkout looks unpaid, since its paying notification may be what was missed), most recently changed first, with its ledger. Limited to <c>take</c>.</summary>
public sealed class SubscriptionsToSyncSpecification : BaseSpecification<Subscription>
{
    public SubscriptionsToSyncSpecification(int take) : base()
    {
        AddInclude(s => s.Payments);
        ApplyOrderByDescending(s => s.UpdatedAt);
        ApplyPaging(0, take);
    }
}
