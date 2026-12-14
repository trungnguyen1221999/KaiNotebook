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

/// <summary>The subscription of the customer the provider names.</summary>
public sealed class SubscriptionByCustomerSpecification : BaseSpecification<Subscription>
{
    public SubscriptionByCustomerSpecification(string customerId) : base(s => s.CustomerId == customerId)
    {
    }
}
