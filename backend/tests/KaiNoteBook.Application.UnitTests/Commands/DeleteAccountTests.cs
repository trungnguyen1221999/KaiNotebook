using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class DeleteAccountTests
{
    private static readonly User Me = User.CreateFromGoogle("g-me", Email.Create("me@example.com"), "Me", null);

    private static DeleteAccountCommandHandler Handler(
        FakeRepository<User> users, FakeRepository<Notebook> notebooks, FakeUnitOfWork uow, FakeFileStorage storage,
        FakeRepository<Subscription>? subscriptions = null, FakePaymentGateway? payments = null) =>
        new(users, notebooks, subscriptions ?? new FakeRepository<Subscription>(), payments ?? new FakePaymentGateway(), uow, storage, NullLogger<DeleteAccountCommandHandler>.Instance);

    [Fact]
    public async Task A_running_subscription_is_cancelled_first_and_if_that_fails_nothing_is_deleted()
    {
        var subscription = Subscription.Start(Me.Id, "cus_1");
        subscription.Apply("sub_1", SubscriptionStatus.Active, DateTimeOffset.UtcNow.AddDays(10), false, DateTimeOffset.UtcNow);
        var users = new FakeRepository<User>(Me);
        var payments = new FakePaymentGateway();

        var refused = await Handler(users, new FakeRepository<Notebook>(), new FakeUnitOfWork(), new FakeFileStorage(), new FakeRepository<Subscription>(subscription), new FakePaymentGateway { Fails = true })
            .Handle(new DeleteAccountCommand(Me.Id), CancellationToken.None);
        var deleted = await Handler(users, new FakeRepository<Notebook>(), new FakeUnitOfWork(), new FakeFileStorage(), new FakeRepository<Subscription>(subscription), payments)
            .Handle(new DeleteAccountCommand(Me.Id), CancellationToken.None);

        Assert.Equal(PaymentErrors.CouldNotCancel, refused.Error);
        Assert.True(deleted.IsSuccess);
        Assert.Equal(["sub_1"], payments.CanceledSubscriptions);
        Assert.Empty(users.Items);
    }

    [Fact]
    public async Task Deletes_the_user_their_notebooks_their_files_and_their_place_on_notebooks_shared_with_them()
    {
        var mine = Notebook.Create(Me.Id, "Mine", Template.Blank);
        var other = User.CreateFromGoogle("g-other", Email.Create("other@example.com"), "Other", null);
        var theirs = Notebook.Create(other.Id, "Theirs", Template.Blank);
        theirs.InviteByEmail("me@example.com", ShareRole.Edit);
        theirs.InviteByEmail("friend@example.com", ShareRole.View);
        var users = new FakeRepository<User>(Me, other);
        var notebooks = new FakeRepository<Notebook>(mine, theirs);
        var uow = new FakeUnitOfWork();
        var storage = new FakeFileStorage();

        var result = await Handler(users, notebooks, uow, storage).Handle(new DeleteAccountCommand(Me.Id), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.DoesNotContain(Me, users.Items);
        Assert.Contains(other, users.Items);
        Assert.DoesNotContain(mine, notebooks.Items);
        Assert.Contains(theirs, notebooks.Items);
        Assert.Equal(["friend@example.com"], theirs.Shares.Select(s => s.Email.Value));
        Assert.Equal(1, uow.Saves);
        Assert.Contains(StorageKeys.CoverPrefix(Me.Id), storage.DeletedPrefixes);
        Assert.Contains(StorageKeys.OwnerPrefix(Me.Id), storage.DeletedPrefixes);
    }

    [Fact]
    public async Task Still_deletes_the_account_when_storage_is_down()
    {
        var users = new FakeRepository<User>(Me);

        var result = await Handler(users, new FakeRepository<Notebook>(), new FakeUnitOfWork(), new FakeFileStorage { FailDeletes = true })
            .Handle(new DeleteAccountCommand(Me.Id), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Empty(users.Items);
    }

    [Fact]
    public async Task An_unknown_account_is_not_found()
    {
        var result = await Handler(new FakeRepository<User>(), new FakeRepository<Notebook>(), new FakeUnitOfWork(), new FakeFileStorage())
            .Handle(new DeleteAccountCommand(Guid.NewGuid()), CancellationToken.None);

        Assert.False(result.IsSuccess);
        Assert.Equal(UserApplicationErrors.NotFound, result.Error);
    }
}
