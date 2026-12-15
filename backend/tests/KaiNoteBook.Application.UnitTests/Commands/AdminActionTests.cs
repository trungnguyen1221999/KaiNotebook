using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Commands.Admin;
using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class AdminActionTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan Grace = TimeSpan.FromDays(3);
    private static readonly Guid Actor = Guid.NewGuid();

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class ListedEmails(params string[] emails) : IAdminEmailPolicy
    {
        public bool IsAdminEmail(Email email) => emails.Contains(email.Value);
    }

    private sealed class FakeTokens : IJwtTokenGenerator
    {
        public string GenerateToken(User user) => "token";
    }

    /// <summary>Answers a delete-account command the way it is told to, and remembers what was asked.</summary>
    private sealed class FakeSender : ISender
    {
        public Result DeleteResult { get; init; } = Result.Success();
        public List<Guid> Deleted { get; } = [];

        public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
        {
            if (request is DeleteAccountCommand delete)
            {
                Deleted.Add(delete.UserId);
                return Task.FromResult((TResponse)(object)DeleteResult);
            }

            throw new NotSupportedException();
        }

        public Task Send<TRequest>(TRequest request, CancellationToken cancellationToken = default) where TRequest : IRequest => throw new NotSupportedException();
        public Task<object?> Send(object request, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public IAsyncEnumerable<TResponse> CreateStream<TResponse>(IStreamRequest<TResponse> request, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public IAsyncEnumerable<object?> CreateStream(object request, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    // ---- A Pro plan given by an admin

    [Fact]
    public async Task Giving_Pro_puts_the_user_on_the_paid_plan_until_it_runs_out_and_tells_them_and_the_log()
    {
        var user = TestEntitlements.GoogleUser();
        var audit = new FakeAudit();
        var notices = new FakeUserNotifier();
        var uow = new FakeUnitOfWork();
        var handler = new GrantProCommandHandler(new FakeRepository<User>(user), uow, audit, notices, new FixedClock());

        var result = await handler.Handle(new(Actor, user.Id, 30), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(Now.AddDays(30), user.ComplimentaryProUntil);
        Assert.Equal(Plan.Paid, EntitlementService.PlanFor(user, null, Now.AddDays(29), Grace));
        Assert.Equal(Plan.Free, EntitlementService.PlanFor(user, null, Now.AddDays(31), Grace));
        Assert.Equal(1, uow.Saves);
        var entry = Assert.Single(audit.Entries);
        Assert.Equal((Actor, AdminAuditActions.ProGranted, user.Id.ToString()), (entry.Actor, entry.Action, entry.Target));
        Assert.Equal("30 days, until 2027-01-13", entry.Detail);
        var notice = Assert.Single(notices.Sent);
        Assert.Equal((user.Id, UserEventKind.PlanChanged, "/dashboard/settings/billing"), (notice.UserId, notice.Kind, notice.Path));
        Assert.Contains("13 Jan 2027", notice.Message);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(User.MaxComplimentaryDays + 1)]
    public async Task A_gift_of_no_days_or_of_more_than_ten_years_is_refused_and_changes_nothing(int days)
    {
        var user = TestEntitlements.GoogleUser();
        var audit = new FakeAudit();
        var uow = new FakeUnitOfWork();

        var result = await new GrantProCommandHandler(new FakeRepository<User>(user), uow, audit, new FakeUserNotifier(), new FixedClock()).Handle(new(Actor, user.Id, days), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Null(user.ComplimentaryProUntil);
        Assert.Equal(0, uow.Saves);
        Assert.Empty(audit.Entries);
    }

    [Fact]
    public async Task Pro_is_only_given_to_a_Google_account_that_exists()
    {
        var guest = User.CreateGuest();
        var handler = new GrantProCommandHandler(new FakeRepository<User>(guest), new FakeUnitOfWork(), new FakeAudit(), new FakeUserNotifier(), new FixedClock());

        var forGuest = await handler.Handle(new(Actor, guest.Id, 30), CancellationToken.None);
        var unknown = await handler.Handle(new(Actor, Guid.NewGuid(), 30), CancellationToken.None);

        Assert.Equal(KaiNoteBook.Domain.Users.Errors.UserErrors.OnlyGoogleAccountsCanHavePro, forGuest.Error);
        Assert.Equal(UserApplicationErrors.NotFound, unknown.Error);
    }

    [Fact]
    public async Task Taking_the_gift_back_ends_it_at_once_and_does_not_touch_a_plan_the_user_pays_for()
    {
        var user = TestEntitlements.GoogleUser();
        user.GrantComplimentaryPro(90, Now);
        var paying = Subscription.Start(user.Id, "cus_1");
        paying.Apply("sub_1", SubscriptionStatus.Active, Now.AddDays(20), false, Now);
        var audit = new FakeAudit();
        var notices = new FakeUserNotifier();
        var handler = new RevokeProCommandHandler(new FakeRepository<User>(user), new FakeUnitOfWork(), audit, notices);

        var first = await handler.Handle(new(Actor, user.Id), CancellationToken.None);
        var again = await handler.Handle(new(Actor, user.Id), CancellationToken.None);

        Assert.True(first.IsSuccess && again.IsSuccess);
        Assert.Null(user.ComplimentaryProUntil);
        Assert.Equal(Plan.Paid, EntitlementService.PlanFor(user, paying, Now, Grace));
        Assert.Equal(Plan.Free, EntitlementService.PlanFor(user, null, Now, Grace));
        // Taking back what was never given says nothing and is not logged.
        Assert.Equal([AdminAuditActions.ProRevoked], audit.Entries.Select(e => e.Action));
        Assert.Single(notices.Sent);
    }

    // ---- The admin role

    [Fact]
    public async Task An_admin_can_make_a_Google_user_an_admin_and_take_it_away_again_and_both_are_logged()
    {
        var user = TestEntitlements.GoogleUser("member@example.com");
        var audit = new FakeAudit();
        var handler = new ChangeRoleCommandHandler(new FakeRepository<User>(user), new FakeUnitOfWork(), new ListedEmails(), audit);

        await handler.Handle(new(Actor, user.Id, Role.Admin), CancellationToken.None);
        var madeByHand = (user.Role, user.AdminGrantedByHand);
        await handler.Handle(new(Actor, user.Id, Role.Member), CancellationToken.None);

        Assert.Equal((Role.Admin, true), madeByHand);
        Assert.Equal((Role.Member, false), (user.Role, user.AdminGrantedByHand));
        Assert.Equal([("Member → Admin"), ("Admin → Member")], audit.Entries.Select(e => e.Detail));
        Assert.All(audit.Entries, e => Assert.Equal((Actor, AdminAuditActions.RoleChanged, user.Id.ToString()), (e.Actor, e.Action, e.Target)));
    }

    [Fact]
    public async Task Nobody_changes_their_own_role_a_guest_cannot_be_made_an_admin_and_one_from_the_list_is_changed_in_the_list()
    {
        var owner = TestEntitlements.GoogleUser("owner@example.com");
        owner.PromoteToAdmin();
        var guest = User.CreateGuest();
        var audit = new FakeAudit();
        var handler = new ChangeRoleCommandHandler(new FakeRepository<User>(owner, guest), new FakeUnitOfWork(), new ListedEmails("owner@example.com"), audit);

        var own = await handler.Handle(new(owner.Id, owner.Id, Role.Member), CancellationToken.None);
        var fromList = await handler.Handle(new(Actor, owner.Id, Role.Member), CancellationToken.None);
        var forGuest = await handler.Handle(new(Actor, guest.Id, Role.Admin), CancellationToken.None);
        var unknown = await handler.Handle(new(Actor, Guid.NewGuid(), Role.Admin), CancellationToken.None);
        var same = await handler.Handle(new(Actor, owner.Id, Role.Admin), CancellationToken.None);

        Assert.Equal(AdminActionErrors.CannotChangeOwnRole, own.Error);
        Assert.Equal(AdminActionErrors.AdminFromList, fromList.Error);
        Assert.Equal(KaiNoteBook.Domain.Users.Errors.UserErrors.OnlyGoogleAccountsCanBeAdmin, forGuest.Error);
        Assert.Equal(UserApplicationErrors.NotFound, unknown.Error);
        Assert.True(same.IsSuccess);
        Assert.Equal(Role.Admin, owner.Role);
        Assert.Empty(audit.Entries);
    }

    [Fact]
    public async Task An_admin_made_by_hand_stays_one_at_sign_in_and_one_from_the_list_is_demoted_when_taken_off_it()
    {
        var byHand = User.CreateFromGoogle("g-1", Email.Create("hand@example.com"), "Hand", null);
        byHand.MakeAdminByHand();
        var fromList = User.CreateFromGoogle("g-2", Email.Create("list@example.com"), "List", null);
        fromList.PromoteToAdmin();
        var addedToList = User.CreateFromGoogle("g-3", Email.Create("added@example.com"), "Added", null);
        addedToList.MakeAdminByHand();
        var users = new FakeRepository<User>(byHand, fromList, addedToList);
        // The list now holds only "added@example.com".
        var signIn = new SignInWithGoogleCommandHandler(users, new FakeUnitOfWork(), new ListedEmails("added@example.com"), new FakeTokens(), new FakeLiveNotifier());

        await signIn.Handle(new("g-1", "hand@example.com", "Hand", null, null), CancellationToken.None);
        await signIn.Handle(new("g-2", "list@example.com", "List", null, null), CancellationToken.None);
        await signIn.Handle(new("g-3", "added@example.com", "Added", null, null), CancellationToken.None);

        Assert.Equal((Role.Admin, true), (byHand.Role, byHand.AdminGrantedByHand));
        Assert.Equal(Role.Member, fromList.Role);
        // Once its address is on the list the role is the list's, not the hand's.
        Assert.Equal((Role.Admin, false), (addedToList.Role, addedToList.AdminGrantedByHand));
    }

    // ---- Deleting an account

    [Fact]
    public async Task An_admin_deletes_another_users_account_through_the_same_use_case_as_the_user_and_only_the_id_is_logged()
    {
        var user = TestEntitlements.GoogleUser("gone@example.com");
        var audit = new FakeAudit();
        var sender = new FakeSender();

        var result = await new DeleteUserCommandHandler(new FakeRepository<User>(user), sender, audit).Handle(new(Actor, user.Id), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal([user.Id], sender.Deleted);
        var entry = Assert.Single(audit.Entries);
        Assert.Equal((AdminAuditActions.UserDeleted, user.Id.ToString(), "Google account"), (entry.Action, entry.Target, entry.Detail));
        Assert.DoesNotContain("gone@example.com", entry.Target + entry.Detail);
    }

    [Fact]
    public async Task Deleting_refuses_oneself_an_admin_and_an_unknown_user_and_a_failed_delete_is_not_logged()
    {
        var admin = TestEntitlements.GoogleUser("admin@example.com");
        admin.PromoteToAdmin();
        var user = TestEntitlements.GoogleUser("user@example.com");
        var audit = new FakeAudit();
        var sender = new FakeSender { DeleteResult = Result.Failure(PaymentErrors.CouldNotCancel) };
        var handler = new DeleteUserCommandHandler(new FakeRepository<User>(admin, user), sender, audit);

        var self = await handler.Handle(new(admin.Id, admin.Id), CancellationToken.None);
        var anAdmin = await handler.Handle(new(Actor, admin.Id), CancellationToken.None);
        var unknown = await handler.Handle(new(Actor, Guid.NewGuid()), CancellationToken.None);
        var failed = await handler.Handle(new(Actor, user.Id), CancellationToken.None);

        Assert.Equal(AdminActionErrors.CannotDeleteSelf, self.Error);
        Assert.Equal(AdminActionErrors.CannotDeleteAdmin, anAdmin.Error);
        Assert.Equal(UserApplicationErrors.NotFound, unknown.Error);
        Assert.Equal(PaymentErrors.CouldNotCancel, failed.Error);
        // Only the real attempt reached the delete, and nothing was logged.
        Assert.Equal([user.Id], sender.Deleted);
        Assert.Empty(audit.Entries);
    }

}
