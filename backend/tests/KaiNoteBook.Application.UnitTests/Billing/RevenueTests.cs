using System.Text.Json;
using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Commands.Billing;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Billing;

public class RevenueTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan Grace = TimeSpan.FromDays(3);

    private static Money Eur(decimal amount) => Money.Create(amount, "EUR");

    private static Subscription Running(string customer = "cus_1", decimal? price = 29.99m, BillingInterval interval = BillingInterval.Month, bool endsAtPeriodEnd = false, string currency = "EUR")
    {
        var subscription = Subscription.Start(Guid.NewGuid(), customer);
        subscription.Apply("sub_1", SubscriptionStatus.Active, Now.AddDays(10), endsAtPeriodEnd, Now.AddDays(-20), price is null ? null : SubscriptionPrice.Create(Money.Create(price.Value, currency), interval));
        return subscription;
    }

    // ---- Money

    [Fact]
    public void Money_is_made_only_through_Create_which_cleans_the_currency_rounds_the_amount_and_refuses_what_is_invalid()
    {
        var euros = Money.Create(29.995m, " eur ");
        var yen = Money.Create(1234.5m, "JPY");

        Assert.Equal((30.00m, "EUR"), (euros.Amount, euros.Currency));
        Assert.Equal(1235m, yen.Amount);
        Assert.Equal(Money.Create(30m, "EUR"), euros);

        Assert.Equal(CommonErrors.MoneyNegative, Assert.Throws<DomainException>(() => Money.Create(-0.01m, "EUR")).Message);
        Assert.Throws<DomainException>(() => Money.Create(1m, "EURO"));
        Assert.Throws<DomainException>(() => Money.Create(1m, "E1R"));
        Assert.Throws<DomainException>(() => Money.Create(1m, ""));
        Assert.Throws<DomainException>(() => Money.Create(1m, null!));
    }

    [Fact]
    public void Money_in_different_currencies_is_never_mixed_and_it_never_goes_below_zero()
    {
        Assert.Equal(Eur(5m), Eur(2m) + Eur(3m));
        Assert.Equal(Eur(1m), Eur(3m) - Eur(2m));
        Assert.Equal(-1m, Eur(2m).Difference(Eur(3m)));
        Assert.Throws<DomainException>(() => Eur(1m) + Money.Create(1m, "USD"));
        Assert.Throws<DomainException>(() => Eur(1m).Difference(Money.Create(1m, "USD")));
        // Taking more than there is would be a negative amount.
        Assert.Throws<DomainException>(() => Eur(2m) - Eur(3m));
        Assert.Throws<DomainException>(() => Eur(2m).Times(-1m));
    }

    // ---- Price

    [Theory]
    [InlineData(29.99, BillingInterval.Month, 1, 1, 29.99)]
    [InlineData(30, BillingInterval.Year, 1, 1, 2.50)]
    [InlineData(30, BillingInterval.Month, 3, 1, 10.00)]
    [InlineData(30, BillingInterval.Month, 1, 2, 60.00)]
    public void A_price_is_spread_over_a_month_whatever_it_is_billed_by(double unit, BillingInterval interval, int every, int quantity, double monthly)
    {
        var price = SubscriptionPrice.Create(Eur((decimal)unit), interval, every, quantity);

        Assert.Equal((decimal)monthly, price.MonthlyEquivalent.Amount);
    }

    [Fact]
    public void A_price_needs_at_least_one_of_each()
    {
        Assert.Throws<DomainException>(() => SubscriptionPrice.Create(Eur(5m), BillingInterval.Month, 0));
        Assert.Throws<DomainException>(() => SubscriptionPrice.Create(Eur(5m), BillingInterval.Month, 1, 0));
    }

    // ---- The ledger on a subscription

    [Fact]
    public void An_invoice_is_in_the_ledger_once_however_often_it_is_reported()
    {
        var subscription = Running();

        var first = subscription.RecordPayment("in_1", Eur(29.99m), true, Now);
        var again = subscription.RecordPayment("in_1", Eur(29.99m), true, Now.AddMinutes(1));
        var failedAfterPaid = subscription.RecordPayment("in_1", Eur(29.99m), false, Now.AddMinutes(2));

        Assert.NotNull(first);
        Assert.Null(again);
        Assert.Null(failedAfterPaid);
        var line = Assert.Single(subscription.Payments);
        Assert.Equal((PaymentStatus.Paid, 29.99m, "EUR"), (line.Status, line.Amount.Amount, line.Currency));
    }

    [Fact]
    public void An_invoice_that_failed_and_is_then_paid_becomes_one_paid_line()
    {
        var subscription = Running();

        subscription.RecordPayment("in_1", Eur(29.99m), false, Now);
        subscription.RecordPayment("in_1", Eur(29.99m), false, Now.AddHours(1));
        var paid = subscription.RecordPayment("in_1", Eur(29.99m), true, Now.AddDays(1));

        Assert.NotNull(paid);
        var line = Assert.Single(subscription.Payments);
        Assert.Equal(PaymentStatus.Paid, line.Status);
        Assert.Equal(Now.AddDays(1), line.OccurredAt);
    }

    [Fact]
    public void A_refund_only_counts_when_the_running_total_grows_and_never_beyond_what_was_paid()
    {
        var subscription = Running();
        subscription.RecordPayment("in_1", Eur(30m), true, Now);
        subscription.RecordPayment("in_2", Eur(30m), false, Now);

        Assert.NotNull(subscription.RecordRefund("in_1", Eur(10m), Now.AddDays(1)));
        Assert.Null(subscription.RecordRefund("in_1", Eur(10m), Now.AddDays(2)));
        Assert.Null(subscription.RecordRefund("in_1", Eur(5m), Now.AddDays(3)));
        Assert.NotNull(subscription.RecordRefund("in_1", Eur(100m), Now.AddDays(4)));
        Assert.Null(subscription.RecordRefund("in_unknown", Eur(5m), Now));
        Assert.Null(subscription.RecordRefund("in_2", Eur(5m), Now));
        Assert.Null(subscription.RecordRefund("in_1", Money.Create(50m, "USD"), Now.AddDays(5)));

        var line = subscription.Payments.Single(p => p.InvoiceId == "in_1");
        Assert.Equal(30m, line.Refunded.Amount);
        Assert.Equal(Now.AddDays(4), line.RefundedAt);
    }

    [Fact]
    public void A_ledger_line_needs_an_invoice()
    {
        Assert.Throws<DomainException>(() => Running().RecordPayment(" ", Eur(1m), true, Now));
    }

    // ---- "Paid up" is one rule, for the code and for the database

    [Fact]
    public void The_rule_for_paid_up_is_the_same_in_the_code_and_in_the_query_condition()
    {
        var cutoff = Now - Grace;
        var cases = new List<Subscription>();
        foreach (var status in Enum.GetValues<SubscriptionStatus>())
        {
            foreach (var end in new DateTimeOffset?[] { null, cutoff.AddMinutes(-1), cutoff, cutoff.AddMinutes(1), Now.AddDays(10) })
            {
                var s = Subscription.Start(Guid.NewGuid(), "cus");
                s.Apply("sub", status, end, false, Now);
                cases.Add(s);
            }
        }

        var condition = Subscription.PaidUpAt(cutoff).Compile();

        Assert.All(cases, s =>
        {
            Assert.Equal(s.GrantsPro(Now, Grace), condition(s));
            Assert.Equal(s.GrantsPro(Now, Grace), s.IsPaidUp(cutoff));
        });
        Assert.Contains(cases, s => condition(s));
        Assert.Contains(cases, s => !condition(s));
    }

    // ---- The calculator

    private static Subscription WithLedger(params (string Invoice, decimal Amount, bool Paid, DateTimeOffset At, decimal Refunded, DateTimeOffset? RefundedAt)[] lines)
    {
        var subscription = Running();
        foreach (var line in lines)
        {
            subscription.RecordPayment(line.Invoice, Eur(line.Amount), line.Paid, line.At);
            if (line.Refunded > 0) subscription.RecordRefund(line.Invoice, Eur(line.Refunded), line.RefundedAt!.Value);
        }

        return subscription;
    }

    [Fact]
    public void Monthly_recurring_revenue_adds_up_the_known_prices_and_leaves_out_unknown_and_foreign_ones()
    {
        var calculator = new RevenueCalculator();
        var subscriptions = new[]
        {
            Running(price: 30m),
            Running(price: 120m, interval: BillingInterval.Year),
            Running(price: 10m, endsAtPeriodEnd: true),
            Running(price: null),
            Running(price: 50m, currency: "USD"),
        };

        Assert.Equal(50m, calculator.MonthlyRecurring(subscriptions, "EUR").Amount);
        Assert.Equal(40m, calculator.MonthlyRecurring(subscriptions, "eur", withoutEnding: true).Amount);
        Assert.Equal(2, subscriptions.Count(s => !calculator.IsCounted(s, "EUR")));
    }

    [Fact]
    public void Totals_count_money_collected_in_the_range_and_refunds_on_the_day_they_were_made()
    {
        var day = new DateTimeOffset(2026, 12, 10, 9, 0, 0, TimeSpan.Zero);
        var ledger = WithLedger(
            ("in_old", 30m, true, day.AddDays(-40), 30m, day.AddDays(1)),
            ("in_a", 30m, true, day, 0m, null),
            ("in_b", 20m, true, day.AddDays(2), 5m, day.AddDays(3)),
            ("in_failed", 30m, false, day.AddDays(1), 0m, null),
            ("in_later", 30m, true, day.AddDays(20), 0m, null)).Payments;

        var totals = new RevenueCalculator().Totals(ledger, day.AddDays(-1), day.AddDays(10), "EUR");

        Assert.Equal(50m, totals.Gross.Amount);
        Assert.Equal(35m, totals.Refunded.Amount);
        Assert.Equal(15m, totals.Net);
        Assert.Equal((2, 1), (totals.Payments, totals.FailedPayments));
    }

    [Fact]
    public void Net_can_be_negative_when_more_was_given_back_than_was_collected_in_the_range()
    {
        var day = new DateTimeOffset(2026, 12, 10, 9, 0, 0, TimeSpan.Zero);
        var ledger = WithLedger(("in_old", 30m, true, day.AddDays(-40), 30m, day)).Payments;

        var totals = new RevenueCalculator().Totals(ledger, day.AddDays(-1), day.AddDays(1), "EUR");

        Assert.Equal(-30m, totals.Net);
    }

    [Fact]
    public void Per_day_fills_the_empty_days_and_ignores_other_currencies()
    {
        var day = new DateTimeOffset(2026, 12, 10, 23, 30, 0, TimeSpan.Zero);
        var subscription = WithLedger(("in_a", 30m, true, day, 10m, day.AddDays(1)));
        subscription.RecordPayment("in_usd", Money.Create(99m, "USD"), true, day);

        var days = new RevenueCalculator().PerDay(subscription.Payments, new DateOnly(2026, 12, 9), new DateOnly(2026, 12, 12), "EUR");

        Assert.Equal(
            [(new DateOnly(2026, 12, 9), 0m, 0m), (new DateOnly(2026, 12, 10), 30m, 0m), (new DateOnly(2026, 12, 11), 0m, 10m), (new DateOnly(2026, 12, 12), 0m, 0m)],
            days.Select(d => (d.Day, d.Gross.Amount, d.Refunded.Amount)));
        Assert.Equal([0m, 30m, -10m, 0m], days.Select(d => d.Net));
    }

    // ---- Webhooks fill the ledger

    private static (HandlePaymentWebhookCommandHandler Handler, FakePaymentGateway Payments, FakeUnitOfWork Uow, FakeUserNotifier Notices) WebhookHandler(Subscription subscription)
    {
        var payments = new FakePaymentGateway();
        var uow = new FakeUnitOfWork();
        var notices = new FakeUserNotifier();
        var handler = new HandlePaymentWebhookCommandHandler(new FakeRepository<Subscription>(subscription), payments, uow, new FakeLiveNotifier(), notices, NullLogger<HandlePaymentWebhookCommandHandler>.Instance);
        return (handler, payments, uow, notices);
    }

    [Fact]
    public async Task An_invoice_the_provider_reports_is_written_to_the_ledger_once_and_a_refund_later_adds_to_it()
    {
        var subscription = Running();
        var (handler, payments, uow, notices) = WebhookHandler(subscription);
        payments.Webhooks["paid"] = new InvoiceNotice("cus_1", "in_1", Eur(29.99m), true, Now);
        payments.Webhooks["refund"] = new RefundNotice("cus_1", "in_1", Eur(10m), Now.AddDays(1));
        payments.Webhooks["stranger"] = new InvoiceNotice("cus_other", "in_2", Eur(29.99m), true, Now);

        await handler.Handle(new("paid", "valid"), CancellationToken.None);
        await handler.Handle(new("paid", "valid"), CancellationToken.None);
        Assert.Equal(1, uow.Saves);
        await handler.Handle(new("refund", "valid"), CancellationToken.None);
        await handler.Handle(new("refund", "valid"), CancellationToken.None);
        var stranger = await handler.Handle(new("stranger", "valid"), CancellationToken.None);

        Assert.Equal(2, uow.Saves);
        Assert.True(stranger.IsSuccess);
        var line = Assert.Single(subscription.Payments);
        Assert.Equal((29.99m, 10m), (line.Amount.Amount, line.Refunded.Amount));
        // Money moving says nothing to the user by itself; the plan notices come from the subscription's own changes.
        Assert.Empty(notices.Sent);
    }

    [Fact]
    public async Task The_price_in_a_subscription_notification_is_kept_and_an_update_without_one_keeps_the_old()
    {
        var subscription = Running(price: null);
        var (handler, payments, _, _) = WebhookHandler(subscription);
        var price = SubscriptionPrice.Create(Eur(29.99m), BillingInterval.Month);
        payments.Webhooks["priced"] = new PaymentSubscriptionState("cus_1", "sub_1", SubscriptionStatus.Active, Now.AddDays(30), false, Now, price);
        payments.Webhooks["plain"] = new PaymentSubscriptionState("cus_1", "sub_1", SubscriptionStatus.Active, Now.AddDays(30), true, Now.AddHours(1));

        await handler.Handle(new("priced", "valid"), CancellationToken.None);
        await handler.Handle(new("plain", "valid"), CancellationToken.None);

        Assert.Equal(price, subscription.Price);
        Assert.True(subscription.CancelAtPeriodEnd);
    }

    [Fact]
    public async Task The_payment_made_at_checkout_is_in_the_ledger_without_waiting_for_the_notification()
    {
        var user = TestEntitlements.GoogleUser();
        var subscription = Subscription.Start(user.Id, "cus_1");
        var payments = new FakePaymentGateway();
        var state = new PaymentSubscriptionState("cus_1", "sub_1", SubscriptionStatus.Active, Now.AddDays(30), false, Now, SubscriptionPrice.Create(Eur(29.99m), BillingInterval.Month));
        payments.Checkouts["cs_paid"] = new CheckoutOutcome(user.Id, state, new InvoiceNotice("cus_1", "in_1", Eur(29.99m), true, Now));
        payments.Webhooks["paid"] = new InvoiceNotice("cus_1", "in_1", Eur(29.99m), true, Now);
        var uow = new FakeUnitOfWork();
        var confirm = new ConfirmCheckoutCommandHandler(new FakeRepository<Subscription>(subscription), payments, uow, new FakeLiveNotifier(), new FakeUserNotifier(), NullLogger<ConfirmCheckoutCommandHandler>.Instance);
        var webhook = new HandlePaymentWebhookCommandHandler(new FakeRepository<Subscription>(subscription), payments, uow, new FakeLiveNotifier(), new FakeUserNotifier(), NullLogger<HandlePaymentWebhookCommandHandler>.Instance);

        var confirmed = await confirm.Handle(new(user.Id, "cs_paid"), CancellationToken.None);
        var saves = uow.Saves;
        await webhook.Handle(new("paid", "valid"), CancellationToken.None);

        Assert.True(confirmed.IsSuccess);
        Assert.Equal(2, saves);
        Assert.Equal(saves, uow.Saves);
        Assert.Equal(29.99m, Assert.Single(subscription.Payments).Amount.Amount);
        Assert.Equal(29.99m, subscription.Price!.MonthlyEquivalent.Amount);
    }

    // ---- Catching up with Stripe

    [Fact]
    public async Task Syncing_fills_in_the_price_the_missed_invoices_and_the_refunds_and_running_it_again_changes_nothing()
    {
        var subscription = Running("cus_1", price: null);
        var payments = new FakePaymentGateway();
        payments.Snapshots["cus_1"] = new CustomerSnapshot(
            new PaymentSubscriptionState("cus_1", "sub_1", SubscriptionStatus.Active, Now.AddDays(10), false, Now, SubscriptionPrice.Create(Eur(29.99m), BillingInterval.Month)),
            [new InvoiceNotice("cus_1", "in_1", Eur(29.99m), true, Now.AddDays(-35)), new InvoiceNotice("cus_1", "in_2", Eur(29.99m), true, Now.AddDays(-5)), new InvoiceNotice("cus_1", "in_3", Eur(29.99m), false, Now.AddDays(-2))],
            [new RefundNotice("cus_1", "in_1", Eur(10m), Now.AddDays(-30))]);
        var uow = new FakeUnitOfWork();
        var audit = new FakeAudit();
        var admin = Guid.NewGuid();
        var handler = new SyncPaymentsCommandHandler(new FakeRepository<Subscription>(subscription), payments, uow, new FakeLiveNotifier(), new FakeUserNotifier(), audit, NullLogger<SyncPaymentsCommandHandler>.Instance);

        var first = await handler.Handle(new(admin), CancellationToken.None);
        var again = await handler.Handle(new(admin), CancellationToken.None);

        Assert.Equal(new PaymentSyncDto(1, 1, 3, 1, 0, false), first.Value);
        Assert.Equal(new PaymentSyncDto(1, 0, 0, 0, 0, false), again.Value);
        Assert.Equal(29.99m, subscription.Price!.Unit.Amount);
        Assert.Equal([PaymentStatus.Paid, PaymentStatus.Paid, PaymentStatus.Failed], subscription.Payments.OrderBy(p => p.InvoiceId).Select(p => p.Status));
        Assert.Equal(10m, subscription.Payments.Single(p => p.InvoiceId == "in_1").Refunded.Amount);
        Assert.Equal([(admin, SyncPaymentsCommandHandler.AuditAction, "stripe"), (admin, SyncPaymentsCommandHandler.AuditAction, "stripe")], audit.Entries.Select(e => (e.Actor, e.Action, e.Target)));
        Assert.Contains("3 payments", audit.Entries[0].Detail);
    }

    [Fact]
    public async Task A_customer_stripe_cannot_be_read_for_is_counted_and_does_not_stop_the_others()
    {
        var unreachable = Running("cus_gone", price: null);
        var fine = Running("cus_ok", price: null);
        var payments = new FakePaymentGateway();
        payments.Snapshots["cus_ok"] = new CustomerSnapshot(null, [new InvoiceNotice("cus_ok", "in_9", Eur(5m), true, Now)], []);
        var handler = new SyncPaymentsCommandHandler(new FakeRepository<Subscription>(unreachable, fine), payments, new FakeUnitOfWork(), new FakeLiveNotifier(), new FakeUserNotifier(), new FakeAudit(), NullLogger<SyncPaymentsCommandHandler>.Instance);

        var result = await handler.Handle(new(Guid.NewGuid()), CancellationToken.None);

        Assert.Equal(new PaymentSyncDto(2, 0, 1, 0, 1, false), result.Value);
        Assert.Single(fine.Payments);
    }

    [Fact]
    public async Task Syncing_needs_payments_to_be_set_up()
    {
        var handler = new SyncPaymentsCommandHandler(new FakeRepository<Subscription>(), new FakePaymentGateway { IsConfigured = false }, new FakeUnitOfWork(), new FakeLiveNotifier(), new FakeUserNotifier(), new FakeAudit(), NullLogger<SyncPaymentsCommandHandler>.Instance);

        var result = await handler.Handle(new(Guid.NewGuid()), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(KaiNoteBook.Application.Common.PaymentErrors.NotConfigured, result.Error);
    }

    // ---- The stored steps of a run still read back

    [Fact]
    public void A_run_step_is_made_through_Create_and_reads_back_from_the_json_it_is_stored_as()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var step = RunStep.Create("Searching the web", null, Now);

        var back = JsonSerializer.Deserialize<List<RunStep>>(JsonSerializer.Serialize(new List<RunStep> { step }, options), options)!;
        var old = JsonSerializer.Deserialize<List<RunStep>>("""[{"label":"Writing","url":null,"at":1765713600000}]""", options)!;

        Assert.Equal(step, Assert.Single(back));
        Assert.Equal(("Writing", 1765713600000L), (old[0].Label, old[0].At));
        Assert.Equal("Searching the web ×2", step.WithLabel("Searching the web ×2").Label);
    }
}
