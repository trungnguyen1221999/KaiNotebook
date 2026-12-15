using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>Something the payment provider reported about a customer.</summary>
/// <param name="CustomerId">The provider's customer id, which ties it to a user.</param>
/// <param name="EventAt">When the provider says this was true, so late news about an older state is recognised.</param>
public abstract record PaymentNotice(string CustomerId, DateTimeOffset EventAt);

/// <summary>A subscription as the payment provider reports it.</summary>
/// <param name="Price">What it costs, when the provider's report says.</param>
public sealed record PaymentSubscriptionState(
    string CustomerId,
    string SubscriptionId,
    SubscriptionStatus Status,
    DateTimeOffset? CurrentPeriodEnd,
    bool CancelAtPeriodEnd,
    DateTimeOffset EventAt,
    SubscriptionPrice? Price = null) : PaymentNotice(CustomerId, EventAt);

/// <summary>An invoice that was collected (<paramref name="Paid"/>) or that the provider failed to collect, with the amount involved.</summary>
public sealed record InvoiceNotice(string CustomerId, string InvoiceId, Money Amount, bool Paid, DateTimeOffset EventAt) : PaymentNotice(CustomerId, EventAt);

/// <summary>Money given back for an invoice. <paramref name="TotalRefunded"/> is everything refunded for it so far, not only the latest refund.</summary>
public sealed record RefundNotice(string CustomerId, string InvoiceId, Money TotalRefunded, DateTimeOffset EventAt) : PaymentNotice(CustomerId, EventAt);

/// <summary>What a checkout the user came back from turned out to be. <paramref name="State"/> is null while nothing has been paid.</summary>
/// <param name="UserId">The user the checkout was started for, as recorded when it was created.</param>
/// <param name="FirstInvoice">The invoice that was paid at checkout, so it is in the ledger without waiting for the provider's notification.</param>
public sealed record CheckoutOutcome(Guid? UserId, PaymentSubscriptionState? State, InvoiceNotice? FirstInvoice = null);

/// <summary>Everything the provider has about one customer, for catching the app up: their latest subscription, and their paid and failed invoices and the refunds made for them.</summary>
public sealed record CustomerSnapshot(PaymentSubscriptionState? Subscription, IReadOnlyList<InvoiceNotice> Invoices, IReadOnlyList<RefundNotice> Refunds);

/// <summary>Raised when a payment notification can't be trusted (a missing or wrong signature, or a body that isn't one).</summary>
public sealed class PaymentWebhookException : Exception
{
    public PaymentWebhookException(string message) : base(message)
    {
    }
}

/// <summary>
/// The payment provider (Stripe). Application decides who may pay and what a subscription means; this only talks to the
/// provider and reports back in neutral terms. Methods throw when the provider can't be reached.
/// </summary>
public interface IPaymentGateway
{
    /// <summary>Whether payments are set up (a provider key and the price to charge). Without it the pages say upgrades are coming soon.</summary>
    bool IsConfigured { get; }

    /// <summary>Whether the provider is in its test mode (no real money moves). Shown to admins so a test setup isn't mistaken for the real one.</summary>
    bool IsTestMode { get; }

    /// <summary>Makes the user a customer at the provider and returns its id.</summary>
    Task<string> CreateCustomerAsync(Guid userId, string email, string? name, CancellationToken cancellationToken = default);

    /// <summary>
    /// The address of the provider's hosted checkout page for the paid plan. <paramref name="successUrl"/> may contain
    /// <c>{CHECKOUT_SESSION_ID}</c>, which the provider replaces with the checkout's id.
    /// </summary>
    Task<string> CreateCheckoutUrlAsync(string customerId, Guid userId, string successUrl, string cancelUrl, CancellationToken cancellationToken = default);

    /// <summary>The address of the provider's page where a customer manages the subscription: card, invoices, cancelling.</summary>
    Task<string> CreatePortalUrlAsync(string customerId, string returnUrl, CancellationToken cancellationToken = default);

    /// <summary>What a finished checkout produced, or null if the provider doesn't know it.</summary>
    Task<CheckoutOutcome?> GetCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Checks the signature of a provider notification and reads it. Returns null for notifications that aren't about a subscription's state, an invoice
    /// or a refund; throws <see cref="PaymentWebhookException"/> when it can't be verified. May ask the provider for more (to find the invoice a refund
    /// belongs to), so it throws like the other calls when the provider can't be reached.
    /// </summary>
    Task<PaymentNotice?> ReadWebhookAsync(string payload, string signature, CancellationToken cancellationToken = default);

    /// <summary>Reads everything the provider has about a customer: their latest subscription, paid and failed invoices, and refunds. Null parts mean nothing there.</summary>
    Task<CustomerSnapshot> GetCustomerSnapshotAsync(string customerId, CancellationToken cancellationToken = default);

    /// <summary>Ends a subscription at once (the account is being deleted).</summary>
    Task CancelSubscriptionAsync(string subscriptionId, CancellationToken cancellationToken = default);
}
