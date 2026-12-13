using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Application.EventHandlers.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.Events;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.EventHandlers;

public class NotebookShareCreatedEventHandlerTests
{
    private sealed class FakeEmailSender : IEmailSender
    {
        public List<NotebookInviteEmail> Sent { get; } = [];
        public bool Fail { get; init; }

        public Task SendNotebookInviteAsync(NotebookInviteEmail email, CancellationToken cancellationToken = default)
        {
            if (Fail) throw new InvalidOperationException("provider down");
            Sent.Add(email);
            return Task.CompletedTask;
        }

        public Task SendTaskRunAsync(TaskRunEmail email, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class FakeUsers : IRepository<User>
    {
        private readonly List<User> _users;
        public FakeUsers(params User[] users) => _users = [.. users];

        public Task<User?> FindByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            Task.FromResult(_users.FirstOrDefault(u => u.Id == id));

        public Task<User?> FirstOrDefaultAsync(ISpecification<User> specification, CancellationToken cancellationToken = default) =>
            Task.FromResult(_users.FirstOrDefault(specification.Criteria!.Compile()));

        public Task<IReadOnlyList<User>> ListAsync(ISpecification<User> specification, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<User>>([.. _users.Where(specification.Criteria!.Compile())]);

        public void Add(User entity) => _users.Add(entity);
        public void Remove(User entity) => _users.Remove(entity);
    }

    private static User Owner() => User.CreateFromGoogle("g-1", Email.Create("owner@example.com"), "Ada Owner", null);

    private static NotebookShareCreatedEventHandler HandlerFor(FakeEmailSender sender, params User[] users) =>
        new(sender, new FakeUsers(users), NullLogger<NotebookShareCreatedEventHandler>.Instance);

    private static DomainEventNotification<NotebookShareCreatedEvent> InviteEvent(
        User owner, string inviteeEmail, bool notify = true, string? message = null)
    {
        var notebook = Notebook.Create(owner.Id, "Trip plan", Template.Blank);
        notebook.InviteByEmail(inviteeEmail, ShareRole.Edit, owner.Id, notify, message);
        return new(notebook.DomainEvents.OfType<NotebookShareCreatedEvent>().Single());
    }

    [Fact]
    public async Task Sends_the_invite_with_the_inviters_details()
    {
        var owner = Owner();
        var sender = new FakeEmailSender();

        await HandlerFor(sender, owner).Handle(InviteEvent(owner, "friend@example.com", message: "Take a look"), CancellationToken.None);

        var email = Assert.Single(sender.Sent);
        Assert.Equal("friend@example.com", email.To.Value);
        Assert.Equal("Ada Owner", email.InviterName);
        Assert.Equal("owner@example.com", email.InviterEmail);
        Assert.Equal(ShareRole.Edit, email.Role);
        Assert.Equal("Take a look", email.Message);
    }

    [Fact]
    public async Task Sends_nothing_when_the_inviter_turned_notification_off()
    {
        var owner = Owner();
        var sender = new FakeEmailSender();

        await HandlerFor(sender, owner).Handle(InviteEvent(owner, "new@example.com", notify: false), CancellationToken.None);

        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task Sends_nothing_to_an_invitee_who_turned_share_emails_off()
    {
        var owner = Owner();
        var invitee = User.CreateFromGoogle("g-2", Email.Create("friend@example.com"), "Friend", null);
        invitee.SetNotificationPreferences(notifyOnShare: false, null);
        var sender = new FakeEmailSender();

        await HandlerFor(sender, owner, invitee).Handle(InviteEvent(owner, "friend@example.com"), CancellationToken.None);

        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task Does_not_throw_when_the_email_provider_fails()
    {
        var owner = Owner();

        await HandlerFor(new FakeEmailSender { Fail = true }, owner).Handle(InviteEvent(owner, "new@example.com"), CancellationToken.None);
    }
}
