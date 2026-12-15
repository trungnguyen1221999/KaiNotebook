using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Billing;
using Stripe;
using Stripe.Checkout;

namespace KaiNoteBook.Infrastructure.ExternalServices.Payments;

public sealed record StripeOptions(string SecretKey, string PriceId, string? WebhookSecret);

/// <summary>
/// <see cref="IPaymentGateway"/> over Stripe: hosted Checkout for paying, the hosted customer portal for managing, and
/// signed webhooks for what happens afterwards (renewals, cancellations, failed payments). Works the same with Stripe's test
/// keys, which move no real money.
/// </summary>
public sealed class StripePaymentGateway : IPaymentGateway
{
    private readonly StripeClient _client;
    private readonly StripeOptions _options;

    public StripePaymentGateway(StripeOptions options)
    {
        _options = options;
        _client = new StripeClient(options.SecretKey);
    }

    public bool IsConfigured => true;

    public bool IsTestMode => _options.SecretKey.StartsWith("sk_test_", StringComparison.Ordinal) || _options.SecretKey.StartsWith("rk_test_", StringComparison.Ordinal);

    public async Task<string> CreateCustomerAsync(Guid userId, string email, string? name, CancellationToken cancellationToken = default)
    {
        var customer = await _client.V1.Customers.CreateAsync(
            new CustomerCreateOptions { Email = email, Name = name, Metadata = new Dictionary<string, string> { ["userId"] = userId.ToString() } },
            cancellationToken: cancellationToken);
        return customer.Id;
    }

    public async Task<string> CreateCheckoutUrlAsync(string customerId, Guid userId, string successUrl, string cancelUrl, CancellationToken cancellationToken = default)
    {
        var session = await _client.V1.Checkout.Sessions.CreateAsync(
            new SessionCreateOptions
            {
                Mode = "subscription",
                Customer = customerId,
                ClientReferenceId = userId.ToString(),
                LineItems = [new SessionLineItemOptions { Price = _options.PriceId, Quantity = 1 }],
                SuccessUrl = successUrl,
                CancelUrl = cancelUrl,
                SubscriptionData = new SessionSubscriptionDataOptions { Metadata = new Dictionary<string, string> { ["userId"] = userId.ToString() } },
            },
            cancellationToken: cancellationToken);
        return session.Url;
    }

    public async Task<string> CreatePortalUrlAsync(string customerId, string returnUrl, CancellationToken cancellationToken = default)
    {
        var session = await _client.V1.BillingPortal.Sessions.CreateAsync(
            new Stripe.BillingPortal.SessionCreateOptions { Customer = customerId, ReturnUrl = returnUrl },
            cancellationToken: cancellationToken);
        return session.Url;
    }

    public async Task<CheckoutOutcome?> GetCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default)
    {
        Stripe.Checkout.Session session;
        try
        {
            session = await _client.V1.Checkout.Sessions.GetAsync(checkoutId, new SessionGetOptions { Expand = ["subscription"] }, cancellationToken: cancellationToken);
        }
        catch (StripeException ex) when (ex.StripeResponse?.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }

        var userId = Guid.TryParse(session.ClientReferenceId, out var id) ? id : (Guid?)null;
        if (session.Subscription is null || session.Status != "complete") return new CheckoutOutcome(userId, null);
        return new CheckoutOutcome(userId, ToState(session.Subscription, DateTimeOffset.UtcNow));
    }

    public PaymentSubscriptionState? ReadWebhook(string payload, string signature)
    {
        if (string.IsNullOrWhiteSpace(_options.WebhookSecret)) throw new PaymentWebhookException("No webhook secret is configured.");

        Event stripeEvent;
        try
        {
            // The account's API version can differ from the one this library reads; the fields used here are stable across them.
            stripeEvent = EventUtility.ConstructEvent(payload, signature, _options.WebhookSecret, throwOnApiVersionMismatch: false);
        }
        catch (StripeException ex)
        {
            throw new PaymentWebhookException(ex.Message);
        }

        if (stripeEvent.Type is not (EventTypes.CustomerSubscriptionCreated or EventTypes.CustomerSubscriptionUpdated or EventTypes.CustomerSubscriptionDeleted)) return null;
        if (stripeEvent.Data.Object is not Stripe.Subscription subscription) return null;

        return ToState(subscription, new DateTimeOffset(DateTime.SpecifyKind(stripeEvent.Created, DateTimeKind.Utc)));
    }

    public async Task CancelSubscriptionAsync(string subscriptionId, CancellationToken cancellationToken = default)
    {
        try
        {
            await _client.V1.Subscriptions.CancelAsync(subscriptionId, cancellationToken: cancellationToken);
        }
        catch (StripeException ex) when (ex.StripeResponse?.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            // Already gone at Stripe, which is what was wanted.
        }
    }

    private static PaymentSubscriptionState ToState(Stripe.Subscription subscription, DateTimeOffset eventAt)
    {
        var periodEnd = subscription.Items?.Data?.Count > 0
            ? subscription.Items.Data.Max(i => i.CurrentPeriodEnd)
            : (DateTime?)null;

        return new PaymentSubscriptionState(
            subscription.CustomerId,
            subscription.Id,
            MapStatus(subscription.Status),
            periodEnd is { } end ? new DateTimeOffset(DateTime.SpecifyKind(end, DateTimeKind.Utc)) : null,
            subscription.CancelAtPeriodEnd || subscription.CancelAt is not null,
            eventAt);
    }

    private static SubscriptionStatus MapStatus(string status) => status switch
    {
        "active" or "trialing" => SubscriptionStatus.Active,
        "past_due" or "unpaid" => SubscriptionStatus.PastDue,
        "canceled" or "incomplete_expired" => SubscriptionStatus.Canceled,
        _ => SubscriptionStatus.None,
    };
}
