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
    private readonly ILogger<ConfirmCheckoutCommandHandler> _logger;

    public ConfirmCheckoutCommandHandler(IRepository<Subscription> subscriptions, IPaymentGateway payments, IUnitOfWork unitOfWork, ILogger<ConfirmCheckoutCommandHandler> logger)
    {
        _subscriptions = subscriptions;
        _payments = payments;
        _unitOfWork = unitOfWork;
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

        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionByUserSpecification(request.UserId), cancellationToken);
        if (subscription is null || subscription.CustomerId != outcome.State.CustomerId) return Result.Failure(PaymentErrors.CheckoutNotFound);

        var s = outcome.State;
        if (subscription.Apply(s.SubscriptionId, s.Status, s.CurrentPeriodEnd, s.CancelAtPeriodEnd, s.EventAt)) await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}

public sealed class HandlePaymentWebhookCommandHandler : IRequestHandler<HandlePaymentWebhookCommand, Result>
{
    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly IUnitOfWork _unitOfWork;
    private readonly ILogger<HandlePaymentWebhookCommandHandler> _logger;

    public HandlePaymentWebhookCommandHandler(IRepository<Subscription> subscriptions, IPaymentGateway payments, IUnitOfWork unitOfWork, ILogger<HandlePaymentWebhookCommandHandler> logger)
    {
        _subscriptions = subscriptions;
        _payments = payments;
        _unitOfWork = unitOfWork;
        _logger = logger;
    }

    public async Task<Result> Handle(HandlePaymentWebhookCommand request, CancellationToken cancellationToken)
    {
        if (!_payments.IsConfigured) return Result.Failure(PaymentErrors.NotConfigured);

        PaymentSubscriptionState? state;
        try
        {
            state = _payments.ReadWebhook(request.Payload, request.Signature);
        }
        catch (PaymentWebhookException)
        {
            return Result.Failure(PaymentErrors.InvalidWebhook);
        }

        // Notifications about anything but a subscription are fine to ignore.
        if (state is null) return Result.Success();

        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionByCustomerSpecification(state.CustomerId), cancellationToken);
        if (subscription is null)
        {
            _logger.LogWarning("A payment notification named customer {CustomerId}, who has no account here", state.CustomerId);
            return Result.Success();
        }

        if (subscription.Apply(state.SubscriptionId, state.Status, state.CurrentPeriodEnd, state.CancelAtPeriodEnd, state.EventAt)) await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}
