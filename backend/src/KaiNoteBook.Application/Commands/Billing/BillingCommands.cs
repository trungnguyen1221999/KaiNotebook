using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Billing;

/// <summary>Starts paying for the paid plan: returns where to send the user to pay.</summary>
public sealed record StartCheckoutCommand(Guid UserId, string SuccessUrl, string CancelUrl) : IRequest<Result<RedirectDto>>;

/// <summary>Where the user manages their subscription (card, invoices, cancelling).</summary>
public sealed record OpenBillingPortalCommand(Guid UserId, string ReturnUrl) : IRequest<Result<RedirectDto>>;

/// <summary>The user is back from paying: reads the checkout so the plan is right at once, without waiting for the provider's notification.</summary>
public sealed record ConfirmCheckoutCommand(Guid UserId, string CheckoutId) : IRequest<Result>;

/// <summary>A notification from the payment provider (body and signature as received).</summary>
public sealed record HandlePaymentWebhookCommand(string Payload, string Signature) : IRequest<Result>;

/// <summary>
/// An admin asks to catch the app up with the payment provider: for each customer, read their subscription, invoices and refunds from the provider
/// and fill in what the app is missing (the price, ledger lines from before the ledger existed or from a notification that never arrived).
/// Safe to run again: what is already known changes nothing.
/// </summary>
public sealed record SyncPaymentsCommand(Guid ActorId) : IRequest<Result<PaymentSyncDto>>;
