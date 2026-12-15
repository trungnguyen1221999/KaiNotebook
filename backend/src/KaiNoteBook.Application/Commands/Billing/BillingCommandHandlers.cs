using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Billing;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.Commands.Billing;

public sealed class StartCheckoutCommandHandler : IRequestHandler<StartCheckoutCommand, Result<RedirectDto>>
{
    private readonly IRepository<User> _users;
    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly IUnitOfWork _unitOfWork;
    private readonly PlanCatalog _plans;
    private readonly TimeProvider _clock;
    private readonly ILogger<StartCheckoutCommandHandler> _logger;

    public StartCheckoutCommandHandler(
        IRepository<User> users,
        IRepository<Subscription> subscriptions,
        IPaymentGateway payments,
        IUnitOfWork unitOfWork,
        PlanCatalog plans,
        TimeProvider clock,
        ILogger<StartCheckoutCommandHandler> logger)
    {
        _users = users;
        _subscriptions = subscriptions;
        _payments = payments;
        _unitOfWork = unitOfWork;
        _plans = plans;
        _clock = clock;
        _logger = logger;
    }

    public async Task<Result<RedirectDto>> Handle(StartCheckoutCommand request, CancellationToken cancellationToken)
    {
        if (!_payments.IsConfigured) return Result.Failure<RedirectDto>(PaymentErrors.NotConfigured);

        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure<RedirectDto>(UserApplicationErrors.NotFound);
        // Paying needs an email address to send the receipt to, which only a Google account has.
        if (user.AccountType != AccountType.Google || user.Email is null) return Result.Failure<RedirectDto>(BillingApplicationErrors.GoogleRequired);
        if (user.Role == Role.Admin) return Result.Failure<RedirectDto>(PaymentErrors.AlreadyPro);

        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionByUserSpecification(user.Id), cancellationToken);
        if (subscription?.GrantsPro(_clock.GetUtcNow(), _plans.PastDueGrace) == true) return Result.Failure<RedirectDto>(PaymentErrors.AlreadyPro);

        try
        {
            if (subscription is null)
            {
                var customerId = await _payments.CreateCustomerAsync(user.Id, user.Email.Value, user.Name, cancellationToken);
                subscription = Subscription.Start(user.Id, customerId);
                _subscriptions.Add(subscription);
                await _unitOfWork.SaveChangesAsync(cancellationToken);
            }

            var url = await _payments.CreateCheckoutUrlAsync(subscription.CustomerId, user.Id, request.SuccessUrl, request.CancelUrl, cancellationToken);
            return Result.Success(new RedirectDto(url));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Could not start a checkout for user {UserId}", user.Id);
            return Result.Failure<RedirectDto>(PaymentErrors.Unavailable);
        }
    }
}

public sealed class OpenBillingPortalCommandHandler : IRequestHandler<OpenBillingPortalCommand, Result<RedirectDto>>
{
    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly ILogger<OpenBillingPortalCommandHandler> _logger;

    public OpenBillingPortalCommandHandler(IRepository<Subscription> subscriptions, IPaymentGateway payments, ILogger<OpenBillingPortalCommandHandler> logger)
    {
        _subscriptions = subscriptions;
        _payments = payments;
        _logger = logger;
    }

    public async Task<Result<RedirectDto>> Handle(OpenBillingPortalCommand request, CancellationToken cancellationToken)
    {
        if (!_payments.IsConfigured) return Result.Failure<RedirectDto>(PaymentErrors.NotConfigured);

        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionByUserSpecification(request.UserId), cancellationToken);
        if (subscription?.ProviderSubscriptionId is null) return Result.Failure<RedirectDto>(PaymentErrors.NoSubscription);

        try
        {
            return Result.Success(new RedirectDto(await _payments.CreatePortalUrlAsync(subscription.CustomerId, request.ReturnUrl, cancellationToken)));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Could not open the billing portal for user {UserId}", request.UserId);
            return Result.Failure<RedirectDto>(PaymentErrors.Unavailable);
        }
    }
}

public sealed class ConfirmCheckoutCommandHandler : IRequestHandler<ConfirmCheckoutCommand, Result>
{
    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly IUnitOfWork _unitOfWork;
    private readonly ILiveNotifier _live;
    private readonly IUserNotifier _users;
    private readonly ILogger<ConfirmCheckoutCommandHandler> _logger;

    public ConfirmCheckoutCommandHandler(IRepository<Subscription> subscriptions, IPaymentGateway payments, IUnitOfWork unitOfWork, ILiveNotifier live, IUserNotifier users, ILogger<ConfirmCheckoutCommandHandler> logger)
    {
        _subscriptions = subscriptions;
        _payments = payments;
        _unitOfWork = unitOfWork;
        _live = live;
        _users = users;
        _logger = logger;
    }

    public async Task<Result> Handle(ConfirmCheckoutCommand request, CancellationToken cancellationToken)
    {
        if (!_payments.IsConfigured) return Result.Failure(PaymentErrors.NotConfigured);

        CheckoutOutcome? outcome;
        try
        {
            outcome = await _payments.GetCheckoutAsync(request.CheckoutId, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Could not read checkout {CheckoutId}", request.CheckoutId);
            return Result.Failure(PaymentErrors.Unavailable);
        }

        // A checkout is only honoured for the user it was started for.
        if (outcome is null || outcome.UserId != request.UserId) return Result.Failure(PaymentErrors.CheckoutNotFound);
        if (outcome.State is null) return Result.Failure(PaymentErrors.CheckoutNotPaid);

        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionWithPaymentsByUserSpecification(request.UserId), cancellationToken);
        if (subscription is null || subscription.CustomerId != outcome.State.CustomerId) return Result.Failure(PaymentErrors.CheckoutNotFound);

        await SubscriptionSync.ApplyAsync(subscription, outcome.State, _unitOfWork, _live, _users, cancellationToken);

        // The payment made at checkout goes in the ledger now; Stripe's own notification for it, which may come first or later, changes nothing.
        if (outcome.FirstInvoice is { } invoice && invoice.CustomerId == subscription.CustomerId)
        {
            try
            {
                await PaymentLedger.RecordAsync(subscription, invoice, _unitOfWork, cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Most likely the notification got there first. The ledger is still right; the subscription is already saved.
                _logger.LogWarning(ex, "Could not record the first payment of checkout {CheckoutId}", request.CheckoutId);
            }
        }

        return Result.Success();
    }
}

/// <summary>Writes the provider's reports about invoices and refunds into a subscription's ledger.</summary>
internal static class PaymentLedger
{
    public static async Task RecordAsync(Subscription subscription, InvoiceNotice invoice, IUnitOfWork unitOfWork, CancellationToken cancellationToken)
    {
        if (subscription.RecordPayment(invoice.InvoiceId, invoice.Amount, invoice.Paid, invoice.EventAt) is not null)
            await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    public static async Task RecordAsync(Subscription subscription, RefundNotice refund, IUnitOfWork unitOfWork, CancellationToken cancellationToken)
    {
        if (subscription.RecordRefund(refund.InvoiceId, refund.TotalRefunded, refund.EventAt) is not null)
            await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}

/// <summary>
/// Applies what the payment provider says about a subscription, saves it, and tells people: the Live View when someone has just started
/// paying, and the user themselves whenever their plan changes, so their pages can follow without a reload.
/// </summary>
internal static class SubscriptionSync
{
    public static async Task ApplyAsync(Subscription subscription, PaymentSubscriptionState state, IUnitOfWork unitOfWork, ILiveNotifier live, IUserNotifier users, CancellationToken cancellationToken)
    {
        var before = subscription.Status;
        if (!subscription.Apply(state.SubscriptionId, state.Status, state.CurrentPeriodEnd, state.CancelAtPeriodEnd, state.EventAt, state.Price)) return;

        await unitOfWork.SaveChangesAsync(cancellationToken);

        // Both the return from checkout and Stripe's notification arrive; only the one that changes the status announces it.
        var after = subscription.Status;
        if (after == before) return;

        // Someone paying again after a failed payment is not a new subscriber.
        var recovered = before == SubscriptionStatus.PastDue && after == SubscriptionStatus.Active;
        if (after == SubscriptionStatus.Active && !recovered) live.Publish(LiveEventKind.Subscription, "A new Pro subscriber");

        var message = after switch
        {
            SubscriptionStatus.Active when recovered => "Your payment went through. You're on Pro again.",
            SubscriptionStatus.Active => "You're on Pro now. Thank you for subscribing!",
            SubscriptionStatus.PastDue => "We couldn't take your last payment. Pro stays on for a few days: please update your card.",
            SubscriptionStatus.Canceled => "Your Pro subscription has ended. You're back on the Free plan.",
            _ => null,
        };
        if (message is not null) await users.NotifyAsync(subscription.UserId, UserEventKind.PlanChanged, message, "/dashboard/settings/billing", CancellationToken.None);
    }
}

public sealed class HandlePaymentWebhookCommandHandler : IRequestHandler<HandlePaymentWebhookCommand, Result>
{
    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly IUnitOfWork _unitOfWork;
    private readonly ILiveNotifier _live;
    private readonly IUserNotifier _users;
    private readonly ILogger<HandlePaymentWebhookCommandHandler> _logger;

    public HandlePaymentWebhookCommandHandler(IRepository<Subscription> subscriptions, IPaymentGateway payments, IUnitOfWork unitOfWork, ILiveNotifier live, IUserNotifier users, ILogger<HandlePaymentWebhookCommandHandler> logger)
    {
        _subscriptions = subscriptions;
        _payments = payments;
        _unitOfWork = unitOfWork;
        _live = live;
        _users = users;
        _logger = logger;
    }

    public async Task<Result> Handle(HandlePaymentWebhookCommand request, CancellationToken cancellationToken)
    {
        if (!_payments.IsConfigured) return Result.Failure(PaymentErrors.NotConfigured);

        PaymentNotice? notice;
        try
        {
            notice = await _payments.ReadWebhookAsync(request.Payload, request.Signature, cancellationToken);
        }
        catch (PaymentWebhookException)
        {
            return Result.Failure(PaymentErrors.InvalidWebhook);
        }

        // Notifications about anything but a subscription, an invoice or a refund are fine to ignore.
        if (notice is null) return Result.Success();

        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionWithPaymentsByCustomerSpecification(notice.CustomerId), cancellationToken);
        if (subscription is null)
        {
            _logger.LogWarning("A payment notification named customer {CustomerId}, who has no account here", notice.CustomerId);
            return Result.Success();
        }

        switch (notice)
        {
            case PaymentSubscriptionState state:
                await SubscriptionSync.ApplyAsync(subscription, state, _unitOfWork, _live, _users, cancellationToken);
                break;
            case InvoiceNotice invoice:
                await PaymentLedger.RecordAsync(subscription, invoice, _unitOfWork, cancellationToken);
                break;
            case RefundNotice refund:
                await PaymentLedger.RecordAsync(subscription, refund, _unitOfWork, cancellationToken);
                break;
        }

        return Result.Success();
    }
}
