using KaiNoteBook.Application.Commands.Billing;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.EventHandlers.Notebooks;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Events;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class UserNotificationTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);

    private static PaymentSubscriptionState State(Subscription s, SubscriptionStatus status, DateTimeOffset at) =>
        new(s.CustomerId, "sub_1", status, Now.AddDays(25), false, at);

    [Fact]
    public async Task The_user_is_told_when_their_plan_changes_and_a_recovery_is_not_a_new_subscriber()
    {
        var user = TestEntitlements.GoogleUser();
        var subscription = Subscription.Start(user.Id, "cus_1");
        var payments = new FakePaymentGateway();
        payments.Webhooks["paid"] = State(subscription, SubscriptionStatus.Active, Now.AddHours(1));
        payments.Webhooks["failed"] = State(subscription, SubscriptionStatus.PastDue, Now.AddHours(2));
        payments.Webhooks["failed-again"] = State(subscription, SubscriptionStatus.PastDue, Now.AddHours(3));
        payments.Webhooks["recovered"] = State(subscription, SubscriptionStatus.Active, Now.AddHours(4));
        payments.Webhooks["ended"] = State(subscription, SubscriptionStatus.Canceled, Now.AddHours(5));
        var live = new FakeLiveNotifier();
        var notices = new FakeUserNotifier();
        var handler = new HandlePaymentWebhookCommandHandler(new FakeRepository<Subscription>(subscription), payments, new FakeUnitOfWork(), live, notices, NullLogger<HandlePaymentWebhookCommandHandler>.Instance);

        foreach (var name in new[] { "paid", "failed", "failed-again", "recovered", "ended" }) await handler.Handle(new(name, "valid"), CancellationToken.None);

        // "failed-again" changes nothing (still past due), so it says nothing.
        Assert.Equal(["You're on Pro now", "couldn't take your last payment", "payment went through", "has ended"], notices.Sent.Select(n => Contains(n.Message)));
        Assert.All(notices.Sent, n => Assert.Equal((user.Id, UserEventKind.PlanChanged, "/dashboard/settings/billing"), (n.UserId, n.Kind, n.Path)));
        // Only the first payment is a new subscriber for the Live View.
        Assert.Equal([(LiveEventKind.Subscription, "A new Pro subscriber")], live.Published);
    }

    private static string Contains(string message) =>
        new[] { "You're on Pro now", "couldn't take your last payment", "payment went through", "has ended" }.Single(part => message.Contains(part));

    private static NotebookSharedNotificationHandler SharedHandler(FakeRepository<User> users, FakeUserNotifier notices) => new(users, notices, NullLogger<NotebookSharedNotificationHandler>.Instance);

    private static DomainEventNotification<NotebookShareCreatedEvent> Shared(string email, Guid? invitedBy, Guid notebookId) =>
        new(new NotebookShareCreatedEvent(Guid.NewGuid(), notebookId, "Trip plan", "🧳", Email.Create(email), ShareRole.Edit, invitedBy, NotifyInvitee: false, Message: null));

    [Fact]
    public async Task Someone_who_has_an_account_is_told_a_notebook_was_shared_with_them_even_when_no_email_is_sent()
    {
        var inviter = User.CreateFromGoogle("g-1", Email.Create("ann@example.com"), "Ann", null);
        var invitee = User.CreateFromGoogle("g-2", Email.Create("bob@example.com"), "Bob", null);
        var notices = new FakeUserNotifier();
        var notebookId = Guid.NewGuid();

        await SharedHandler(new FakeRepository<User>(inviter, invitee), notices).Handle(Shared("bob@example.com", inviter.Id, notebookId), CancellationToken.None);

        var notice = Assert.Single(notices.Sent);
        Assert.Equal((invitee.Id, UserEventKind.NotebookShared, $"/notebooks/{notebookId}"), (notice.UserId, notice.Kind, notice.Path));
        Assert.Equal("Ann shared “Trip plan” with you", notice.Message);
    }

    [Fact]
    public async Task An_address_with_no_account_yet_and_an_unknown_inviter_are_handled_quietly()
    {
        var invitee = User.CreateFromGoogle("g-2", Email.Create("bob@example.com"), "Bob", null);
        var notices = new FakeUserNotifier();

        await SharedHandler(new FakeRepository<User>(invitee), notices).Handle(Shared("nobody@example.com", null, Guid.NewGuid()), CancellationToken.None);
        await SharedHandler(new FakeRepository<User>(invitee), notices).Handle(Shared("bob@example.com", null, Guid.NewGuid()), CancellationToken.None);

        var notice = Assert.Single(notices.Sent);
        Assert.Equal("Someone shared “Trip plan” with you", notice.Message);
    }
}
