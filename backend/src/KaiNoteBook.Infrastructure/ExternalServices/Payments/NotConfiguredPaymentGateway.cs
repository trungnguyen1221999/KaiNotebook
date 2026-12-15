using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Infrastructure.ExternalServices.Payments;

/// <summary>Used when no Stripe key and price are configured: the API still starts, and the pages say upgrades are coming soon.</summary>
public sealed class NotConfiguredPaymentGateway : IPaymentGateway
{
    private static InvalidOperationException NotConfigured() => new("Payments are not configured. Set Stripe:SecretKey and Stripe:PriceId.");

    public bool IsConfigured => false;

    public bool IsTestMode => false;

    public Task<string> CreateCustomerAsync(Guid userId, string email, string? name, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<string> CreateCheckoutUrlAsync(string customerId, Guid userId, string successUrl, string cancelUrl, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<string> CreatePortalUrlAsync(string customerId, string returnUrl, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<CheckoutOutcome?> GetCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<PaymentNotice?> ReadWebhookAsync(string payload, string signature, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task<CustomerSnapshot> GetCustomerSnapshotAsync(string customerId, CancellationToken cancellationToken = default) => throw NotConfigured();
    public Task CancelSubscriptionAsync(string subscriptionId, CancellationToken cancellationToken = default) => throw NotConfigured();
}
