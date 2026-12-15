using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Commands.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Billing;

public class PaymentTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan Grace = TimeSpan.FromDays(3);

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static Subscription Paid(User user, SubscriptionStatus status = SubscriptionStatus.Active, DateTimeOffset? periodEnd = null, bool cancelAtEnd = false)
    {
        var subscription = Subscription.Start(user.Id, $"cus_{user.Id:N}");
        subscription.Apply("sub_1", status, periodEnd ?? Now.AddDays(20), cancelAtEnd, Now.AddDays(-5));
        return subscription;
    }

    private static PaymentSubscriptionState State(Subscription s, SubscriptionStatus status, DateTimeOffset at, bool cancelAtEnd = false, string subscriptionId = "sub_1") =>
        new(s.CustomerId, subscriptionId, status, Now.AddDays(25), cancelAtEnd, at);

    [Fact]
    public void A_subscription_gives_Pro_while_active_and_for_a_grace_period_after_a_failed_payment()
    {
        var user = TestEntitlements.GoogleUser();
        var ended = Now.AddDays(-2);

        Assert.True(Paid(user).GrantsPro(Now, Grace));
        Assert.True(Paid(user, cancelAtEnd: true).GrantsPro(Now, Grace));
        Assert.True(Paid(user, SubscriptionStatus.PastDue, ended).GrantsPro(Now, Grace));
        Assert.False(Paid(user, SubscriptionStatus.PastDue, Now.AddDays(-4)).GrantsPro(Now, Grace));
        Assert.False(Paid(user, SubscriptionStatus.Canceled).GrantsPro(Now, Grace));
        Assert.False(Subscription.Start(user.Id, "cus_x").GrantsPro(Now, Grace));
        Assert.Equal(ended + Grace, Paid(user, SubscriptionStatus.PastDue, ended).GraceEndsAt(Grace));
        Assert.Null(Paid(user).GraceEndsAt(Grace));
    }

    [Fact]
    public void News_older_than_what_is_known_is_ignored_and_so_is_the_end_of_an_earlier_subscription()
    {
        var user = TestEntitlements.GoogleUser();
        var subscription = Paid(user);

        var stale = subscription.Apply("sub_1", SubscriptionStatus.Canceled, Now, false, Now.AddDays(-9));
        var repeat = subscription.Apply("sub_1", SubscriptionStatus.Active, Now.AddDays(20), false, Now.AddDays(-5));
        var oldOne = subscription.Apply("sub_old", SubscriptionStatus.Canceled, Now, false, Now);
        var cancelled = subscription.Apply("sub_1", SubscriptionStatus.Canceled, Now, false, Now);

        Assert.False(stale);
        Assert.True(repeat);
        Assert.False(oldOne);
        Assert.True(cancelled);
        Assert.Equal(SubscriptionStatus.Canceled, subscription.Status);
    }

    [Fact]
    public async Task A_paid_up_subscription_puts_the_user_on_Pro_and_a_lapsed_one_back_on_Free()
    {
        var user = TestEntitlements.GoogleUser();
        Task<Application.Common.Models.EntitlementsDto> Entitlements(Subscription subscription) =>
            TestEntitlements.For(user, clock: new FixedClock(), subscriptions: new FakeRepository<Subscription>(subscription)).GetAsync(user.Id, CancellationToken.None)!;

        var active = await Entitlements(Paid(user, cancelAtEnd: true));
        var failedButInGrace = await Entitlements(Paid(user, SubscriptionStatus.PastDue, Now.AddDays(-1)));
        var lapsed = await Entitlements(Paid(user, SubscriptionStatus.PastDue, Now.AddDays(-5)));
        var cancelled = await Entitlements(Paid(user, SubscriptionStatus.Canceled));

        Assert.Equal(Plan.Paid, active.Plan);
        Assert.False(active.Complimentary);
        Assert.Null(active.Ai.Limit);
        Assert.Equal("Active", active.Subscription!.Status);
        Assert.True(active.Subscription.CancelAtPeriodEnd);
        Assert.Equal(Plan.Paid, failedButInGrace.Plan);
        Assert.Equal(Now.AddDays(-1) + Grace, failedButInGrace.Subscription!.GraceEndsAt);
        Assert.Equal(Plan.Free, lapsed.Plan);
        Assert.Equal(20, lapsed.Ai.Limit);
        Assert.Equal(Plan.Free, cancelled.Plan);
    }

    [Fact]
    public async Task The_plan_says_whether_payments_are_set_up()
    {
        var user = TestEntitlements.GoogleUser();

        var on = await TestEntitlements.For(user).GetAsync(user.Id, CancellationToken.None);
        var off = await TestEntitlements.For(user, payments: new FakePaymentGateway { IsConfigured = false }).GetAsync(user.Id, CancellationToken.None);

        Assert.True(on!.Plans.PaymentsEnabled);
        Assert.False(off!.Plans.PaymentsEnabled);
        Assert.Null(on.Subscription);
    }

    private static StartCheckoutCommandHandler Checkout(User user, FakeRepository<Subscription> subscriptions, FakePaymentGateway payments) =>
        new(new FakeRepository<User>(user), subscriptions, payments, new FakeUnitOfWork(), new PlanCatalog(new PlanOptions()), new FixedClock(), NullLogger<StartCheckoutCommandHandler>.Instance);

    [Fact]
    public async Task Checkout_makes_the_customer_once_and_sends_the_user_to_pay()
    {
        var user = TestEntitlements.GoogleUser();
        var subscriptions = new FakeRepository<Subscription>();
        var payments = new FakePaymentGateway();
        var command = new StartCheckoutCommand(user.Id, "https://app/ok", "https://app/cancel");

        var first = await Checkout(user, subscriptions, payments).Handle(command, CancellationToken.None);
        var second = await Checkout(user, subscriptions, payments).Handle(command, CancellationToken.None);

        Assert.StartsWith("https://pay.test/checkout/", first.Value.Url);
        Assert.Equal(first.Value.Url, second.Value.Url);
        Assert.Equal([user.Id], payments.CustomersCreatedFor);
        Assert.Single(subscriptions.Items);
    }

    [Fact]
    public async Task Checkout_is_refused_for_guests_admins_people_already_on_Pro_and_when_payments_are_off_or_down()
    {
        var user = TestEntitlements.GoogleUser();
        var guest = User.CreateGuest();
        var admin = TestEntitlements.GoogleUser("admin@example.com");
        admin.PromoteToAdmin();
        var command = (User who) => new StartCheckoutCommand(who.Id, "https://app/ok", "https://app/cancel");

        var asGuest = await Checkout(guest, new FakeRepository<Subscription>(), new FakePaymentGateway()).Handle(command(guest), CancellationToken.None);
        var asAdmin = await Checkout(admin, new FakeRepository<Subscription>(), new FakePaymentGateway()).Handle(command(admin), CancellationToken.None);
        var alreadyPro = await Checkout(user, new FakeRepository<Subscription>(Paid(user)), new FakePaymentGateway()).Handle(command(user), CancellationToken.None);
        var off = await Checkout(user, new FakeRepository<Subscription>(), new FakePaymentGateway { IsConfigured = false }).Handle(command(user), CancellationToken.None);
        var down = await Checkout(user, new FakeRepository<Subscription>(), new FakePaymentGateway { Fails = true }).Handle(command(user), CancellationToken.None);
        var cancelledBefore = await Checkout(user, new FakeRepository<Subscription>(Paid(user, SubscriptionStatus.Canceled)), new FakePaymentGateway()).Handle(command(user), CancellationToken.None);

        Assert.Equal(BillingApplicationErrors.GoogleRequired, asGuest.Error);
        Assert.Equal(PaymentErrors.AlreadyPro, asAdmin.Error);
        Assert.Equal(PaymentErrors.AlreadyPro, alreadyPro.Error);
        Assert.Equal(PaymentErrors.NotConfigured, off.Error);
        Assert.Equal(PaymentErrors.Unavailable, down.Error);
        // Someone whose subscription ended can subscribe again.
        Assert.True(cancelledBefore.IsSuccess);
    }

    [Fact]
    public async Task The_billing_portal_needs_a_subscription()
    {
        var user = TestEntitlements.GoogleUser();
        OpenBillingPortalCommandHandler Portal(FakeRepository<Subscription> subscriptions) =>
            new(subscriptions, new FakePaymentGateway(), NullLogger<OpenBillingPortalCommandHandler>.Instance);
        var command = new OpenBillingPortalCommand(user.Id, "https://app/billing");

        var none = await Portal(new FakeRepository<Subscription>()).Handle(command, CancellationToken.None);
        var startedOnly = await Portal(new FakeRepository<Subscription>(Subscription.Start(user.Id, "cus_1"))).Handle(command, CancellationToken.None);
        var subscribed = await Portal(new FakeRepository<Subscription>(Paid(user))).Handle(command, CancellationToken.None);

        Assert.Equal(PaymentErrors.NoSubscription, none.Error);
        Assert.Equal(PaymentErrors.NoSubscription, startedOnly.Error);
        Assert.StartsWith("https://pay.test/portal/", subscribed.Value.Url);
    }

    [Fact]
    public async Task Coming_back_from_a_paid_checkout_makes_the_user_Pro_at_once_but_only_their_own_checkout()
    {
        var user = TestEntitlements.GoogleUser();
        var subscription = Subscription.Start(user.Id, "cus_1");
        var payments = new FakePaymentGateway();
        var paidState = new PaymentSubscriptionState("cus_1", "sub_1", SubscriptionStatus.Active, Now.AddDays(30), false, Now);
        payments.Checkouts["cs_paid"] = new CheckoutOutcome(user.Id, paidState);
        payments.Checkouts["cs_open"] = new CheckoutOutcome(user.Id, null);
        payments.Checkouts["cs_theirs"] = new CheckoutOutcome(Guid.NewGuid(), paidState);
        var uow = new FakeUnitOfWork();
        var live = new FakeLiveNotifier();
        var notices = new FakeUserNotifier();
        var handler = new ConfirmCheckoutCommandHandler(new FakeRepository<Subscription>(subscription), payments, uow, live, notices, NullLogger<ConfirmCheckoutCommandHandler>.Instance);

        var theirs = await handler.Handle(new(user.Id, "cs_theirs"), CancellationToken.None);
        var unknown = await handler.Handle(new(user.Id, "cs_nope"), CancellationToken.None);
        var open = await handler.Handle(new(user.Id, "cs_open"), CancellationToken.None);
        Assert.False(subscription.GrantsPro(Now, Grace));
        Assert.Empty(live.Published);
        var paid = await handler.Handle(new(user.Id, "cs_paid"), CancellationToken.None);
        Assert.Equal(1, uow.Saves);
        // Coming back twice (a reload) is not a second subscriber.
        await handler.Handle(new(user.Id, "cs_paid"), CancellationToken.None);

        Assert.Equal(PaymentErrors.CheckoutNotFound, theirs.Error);
        Assert.Equal(PaymentErrors.CheckoutNotFound, unknown.Error);
        Assert.Equal(PaymentErrors.CheckoutNotPaid, open.Error);
        Assert.True(paid.IsSuccess);
        Assert.True(subscription.GrantsPro(Now, Grace));
        Assert.Equal("sub_1", subscription.ProviderSubscriptionId);
        Assert.Equal([(LiveEventKind.Subscription, "A new Pro subscriber")], live.Published);
        // The user is told once too, with where to look.
        var notice = Assert.Single(notices.Sent);
        Assert.Equal((user.Id, UserEventKind.PlanChanged, "/dashboard/settings/billing"), (notice.UserId, notice.Kind, notice.Path));
        Assert.Contains("Pro", notice.Message);
    }

    [Fact]
    public async Task Notifications_from_the_provider_are_verified_applied_and_late_ones_ignored()
    {
        var user = TestEntitlements.GoogleUser();
        var subscription = Paid(user);
        var payments = new FakePaymentGateway();
        payments.Webhooks["cancel-at-end"] = State(subscription, SubscriptionStatus.Active, Now, cancelAtEnd: true);
        payments.Webhooks["late-past-due"] = State(subscription, SubscriptionStatus.PastDue, Now.AddDays(-9));
        payments.Webhooks["not-about-subscriptions"] = null;
        payments.Webhooks["someone-else"] = new PaymentSubscriptionState("cus_unknown", "sub_9", SubscriptionStatus.Active, Now.AddDays(3), false, Now);
        var uow = new FakeUnitOfWork();
        var handler = new HandlePaymentWebhookCommandHandler(new FakeRepository<Subscription>(subscription), payments, uow, new FakeLiveNotifier(), new FakeUserNotifier(), NullLogger<HandlePaymentWebhookCommandHandler>.Instance);

        var forged = await handler.Handle(new("cancel-at-end", "forged"), CancellationToken.None);
        var applied = await handler.Handle(new("cancel-at-end", "valid"), CancellationToken.None);
        var late = await handler.Handle(new("late-past-due", "valid"), CancellationToken.None);
        var ignored = await handler.Handle(new("not-about-subscriptions", "valid"), CancellationToken.None);
        var stranger = await handler.Handle(new("someone-else", "valid"), CancellationToken.None);
        var off = await new HandlePaymentWebhookCommandHandler(new FakeRepository<Subscription>(subscription), new FakePaymentGateway { IsConfigured = false }, uow, new FakeLiveNotifier(), new FakeUserNotifier(), NullLogger<HandlePaymentWebhookCommandHandler>.Instance)
            .Handle(new("cancel-at-end", "valid"), CancellationToken.None);

        Assert.Equal(PaymentErrors.InvalidWebhook, forged.Error);
        Assert.True(applied.IsSuccess);
        Assert.True(subscription.CancelAtPeriodEnd);
        Assert.True(late.IsSuccess);
        Assert.Equal(SubscriptionStatus.Active, subscription.Status);
        Assert.True(ignored.IsSuccess);
        Assert.True(stranger.IsSuccess);
        Assert.Equal(PaymentErrors.NotConfigured, off.Error);
        Assert.Equal(1, uow.Saves);
    }
}
