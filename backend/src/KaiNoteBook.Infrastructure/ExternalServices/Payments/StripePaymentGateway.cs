using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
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
            session = await _client.V1.Checkout.Sessions.GetAsync(checkoutId, new SessionGetOptions { Expand = ["subscription.latest_invoice"] }, cancellationToken: cancellationToken);
        }
        catch (StripeException ex) when (ex.StripeResponse?.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }

        var userId = Guid.TryParse(session.ClientReferenceId, out var id) ? id : (Guid?)null;
        if (session.Subscription is null || session.Status != "complete") return new CheckoutOutcome(userId, null);

        var now = DateTimeOffset.UtcNow;
        var invoice = session.Subscription.LatestInvoice is { Status: "paid" } paid ? ToInvoiceNotice(paid, true, now) : null;
        return new CheckoutOutcome(userId, ToState(session.Subscription, now), invoice);
    }

    public async Task<PaymentNotice?> ReadWebhookAsync(string payload, string signature, CancellationToken cancellationToken = default)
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

        var at = new DateTimeOffset(DateTime.SpecifyKind(stripeEvent.Created, DateTimeKind.Utc));
        switch (stripeEvent.Type)
        {
            case EventTypes.CustomerSubscriptionCreated or EventTypes.CustomerSubscriptionUpdated or EventTypes.CustomerSubscriptionDeleted:
                return stripeEvent.Data.Object is Stripe.Subscription subscription ? ToState(subscription, at) : null;
            case EventTypes.InvoicePaid:
                return stripeEvent.Data.Object is Invoice paid ? ToInvoiceNotice(paid, true, at) : null;
            case EventTypes.InvoicePaymentFailed:
                return stripeEvent.Data.Object is Invoice failed ? ToInvoiceNotice(failed, false, at) : null;
            case EventTypes.ChargeRefunded:
                return stripeEvent.Data.Object is Charge charge ? await ToRefundNoticeAsync(charge, at, cancellationToken) : null;
            default:
                return null;
        }
    }

    public async Task<CustomerSnapshot> GetCustomerSnapshotAsync(string customerId, CancellationToken cancellationToken = default)
    {
        var now = DateTimeOffset.UtcNow;

        // The latest subscription: one that is still running if there is one, otherwise the newest.
        var subscriptions = await _client.V1.Subscriptions.ListAsync(new SubscriptionListOptions { Customer = customerId, Status = "all", Limit = 10 }, cancellationToken: cancellationToken);
        var latest = subscriptions.Data.Where(s => MapStatus(s.Status) is not SubscriptionStatus.Canceled).OrderByDescending(s => s.Created).FirstOrDefault()
            ?? subscriptions.Data.OrderByDescending(s => s.Created).FirstOrDefault();

        var invoices = await _client.V1.Invoices.ListAsync(new InvoiceListOptions { Customer = customerId, Limit = 100, Expand = ["data.payments"] }, cancellationToken: cancellationToken);
        var notices = new List<InvoiceNotice>();
        var invoiceOfPayment = new Dictionary<string, string>();
        foreach (var invoice in invoices.Data)
        {
            var at = new DateTimeOffset(DateTime.SpecifyKind(invoice.Created, DateTimeKind.Utc));
            if (invoice.Status == "paid")
            {
                if (ToInvoiceNotice(invoice, true, at) is { } paid) notices.Add(paid);
                foreach (var payment in invoice.Payments?.Data ?? []) if (payment.Payment?.PaymentIntentId is { } intent) invoiceOfPayment[intent] = invoice.Id;
            }
            // An open invoice that was tried and not collected is a failed payment.
            else if (invoice.Status == "open" && invoice.Attempted && ToInvoiceNotice(invoice, false, at) is { } failed)
            {
                notices.Add(failed);
            }
        }

        // A charge says how much of it was given back, but not which invoice it paid: the invoice's payments say that.
        var refunds = new List<RefundNotice>();
        var charges = await _client.V1.Charges.ListAsync(new ChargeListOptions { Customer = customerId, Limit = 100 }, cancellationToken: cancellationToken);
        foreach (var charge in charges.Data.Where(c => c.AmountRefunded > 0 && c.PaymentIntentId is not null))
        {
            if (!invoiceOfPayment.TryGetValue(charge.PaymentIntentId, out var invoiceId)) continue;
            var made = await _client.V1.Refunds.ListAsync(new RefundListOptions { PaymentIntent = charge.PaymentIntentId, Limit = 100 }, cancellationToken: cancellationToken);
            var last = made.Data.Count > 0 ? made.Data.Max(r => r.Created) : charge.Created;
            refunds.Add(new RefundNotice(customerId, invoiceId, ToMoney(charge.AmountRefunded, charge.Currency), new DateTimeOffset(DateTime.SpecifyKind(last, DateTimeKind.Utc))));
        }

        return new CustomerSnapshot(latest is null ? null : ToState(latest, now), notices, refunds);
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

    /// <summary>A paid invoice with nothing to pay (a free trial, a full coupon) has no money to record, so it gives nothing.</summary>
    private static InvoiceNotice? ToInvoiceNotice(Invoice invoice, bool paid, DateTimeOffset at)
    {
        var minor = paid ? invoice.AmountPaid : invoice.AmountDue;
        if (minor <= 0 || string.IsNullOrEmpty(invoice.CustomerId) || string.IsNullOrEmpty(invoice.Currency)) return null;
        return new InvoiceNotice(invoice.CustomerId, invoice.Id, ToMoney(minor, invoice.Currency), paid, at);
    }

    /// <summary>
    /// A refund names a charge, not an invoice, and a charge no longer says which invoice it paid, so Stripe is asked which invoice the charge's
    /// payment belongs to. A charge that isn't for an invoice (not a subscription payment) gives nothing.
    /// </summary>
    private async Task<RefundNotice?> ToRefundNoticeAsync(Charge charge, DateTimeOffset at, CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(charge.PaymentIntentId) || string.IsNullOrEmpty(charge.CustomerId) || charge.AmountRefunded <= 0) return null;

        var found = await _client.V1.InvoicePayments.ListAsync(
            new InvoicePaymentListOptions { Payment = new InvoicePaymentPaymentOptions { Type = "payment_intent", PaymentIntent = charge.PaymentIntentId }, Limit = 1 },
            cancellationToken: cancellationToken);

        return found.Data.FirstOrDefault()?.InvoiceId is { } invoiceId
            ? new RefundNotice(charge.CustomerId, invoiceId, ToMoney(charge.AmountRefunded, charge.Currency), at)
            : null;
    }

    /// <summary>Stripe reports amounts in the smallest unit of the currency (cents for EUR); the app works in whole units.</summary>
    private static Money ToMoney(long minor, string currency) => Money.Create(minor / (decimal)Math.Pow(10, Money.DecimalPlaces(currency)), currency);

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
            eventAt,
            ToPrice(subscription));
    }

    /// <summary>The price of the subscription's first item. The plan has a single recurring price, so there is only one.</summary>
    private static SubscriptionPrice? ToPrice(Stripe.Subscription subscription)
    {
        var item = subscription.Items?.Data?.FirstOrDefault(i => i.Price?.UnitAmount is not null && i.Price.Recurring is not null && !string.IsNullOrEmpty(i.Price.Currency));
        if (item?.Price is not { } price) return null;

        var interval = price.Recurring.Interval switch
        {
            "day" => BillingInterval.Day,
            "week" => BillingInterval.Week,
            "month" => BillingInterval.Month,
            "year" => BillingInterval.Year,
            _ => (BillingInterval?)null,
        };
        if (interval is null) return null;

        return SubscriptionPrice.Create(
            ToMoney(price.UnitAmount!.Value, price.Currency),
            interval.Value,
            (int)Math.Max(price.Recurring.IntervalCount, 1),
            (int)Math.Max(item.Quantity, 1));
    }

    private static SubscriptionStatus MapStatus(string status) => status switch
    {
        "active" or "trialing" => SubscriptionStatus.Active,
        "past_due" or "unpaid" => SubscriptionStatus.PastDue,
        "canceled" or "incomplete_expired" => SubscriptionStatus.Canceled,
        _ => SubscriptionStatus.None,
    };
}
