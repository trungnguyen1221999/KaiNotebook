using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Billing;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.Commands.Billing;

public sealed class SyncPaymentsCommandHandler : IRequestHandler<SyncPaymentsCommand, Result<PaymentSyncDto>>
{
    /// <summary>What the audit log calls this, so the page can find it.</summary>
    public const string AuditAction = "payments.synced";

    /// <summary>How many subscriptions one run looks at, so a run stays about as long as a request can be.</summary>
    public const int MaxSubscriptions = 200;

    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly IUnitOfWork _unitOfWork;
    private readonly ILiveNotifier _live;
    private readonly IUserNotifier _users;
    private readonly IAdminAuditLog _audit;
    private readonly ILogger<SyncPaymentsCommandHandler> _logger;

    public SyncPaymentsCommandHandler(
        IRepository<Subscription> subscriptions,
        IPaymentGateway payments,
        IUnitOfWork unitOfWork,
        ILiveNotifier live,
        IUserNotifier users,
        IAdminAuditLog audit,
        ILogger<SyncPaymentsCommandHandler> logger)
    {
        _subscriptions = subscriptions;
        _payments = payments;
        _unitOfWork = unitOfWork;
        _live = live;
        _users = users;
        _audit = audit;
        _logger = logger;
    }

    public async Task<Result<PaymentSyncDto>> Handle(SyncPaymentsCommand request, CancellationToken cancellationToken)
    {
        if (!_payments.IsConfigured) return Result.Failure<PaymentSyncDto>(PaymentErrors.NotConfigured);

        // One more than the limit, only to know whether there is more.
        var found = await _subscriptions.ListAsync(new SubscriptionsToSyncSpecification(MaxSubscriptions + 1), cancellationToken);
        var more = found.Count > MaxSubscriptions;

        int updated = 0, added = 0, refunded = 0, failed = 0;
        foreach (var subscription in found.Take(MaxSubscriptions))
        {
            try
            {
                var snapshot = await _payments.GetCustomerSnapshotAsync(subscription.CustomerId, cancellationToken);

                if (snapshot.Subscription is { } state)
                {
                    var before = (subscription.Status, subscription.CurrentPeriodEnd, subscription.CancelAtPeriodEnd, subscription.Price);
                    await SubscriptionSync.ApplyAsync(subscription, state, _unitOfWork, _live, _users, cancellationToken);
                    if (before != (subscription.Status, subscription.CurrentPeriodEnd, subscription.CancelAtPeriodEnd, subscription.Price)) updated++;
                }

                var changedLedger = false;
                foreach (var invoice in snapshot.Invoices)
                {
                    if (subscription.RecordPayment(invoice.InvoiceId, invoice.Amount, invoice.Paid, invoice.EventAt) is null) continue;
                    added++;
                    changedLedger = true;
                }

                // Refunds after the invoices, so a refund for an invoice found in this same run has its line.
                foreach (var refund in snapshot.Refunds)
                {
                    if (subscription.RecordRefund(refund.InvoiceId, refund.TotalRefunded, refund.EventAt) is null) continue;
                    refunded++;
                    changedLedger = true;
                }

                if (changedLedger) await _unitOfWork.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failed++;
                _logger.LogWarning(ex, "Could not sync the payments of subscription {SubscriptionId}", subscription.Id);
            }
        }

        var result = new PaymentSyncDto(Math.Min(found.Count, MaxSubscriptions), updated, added, refunded, failed, more);
        await _audit.RecordAsync(request.ActorId, AuditAction, "stripe", $"{result.Checked} checked, {updated} updated, {added} payments, {refunded} refunds, {failed} failed", CancellationToken.None);
        return Result.Success(result);
    }
}
