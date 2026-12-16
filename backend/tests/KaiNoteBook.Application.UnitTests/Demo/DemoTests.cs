using KaiNoteBook.Application.Commands.Admin;
using KaiNoteBook.Application.Commands.Templates;
using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Application.Queries.Admin;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Demo;

public class DemoTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);
    private static readonly DemoOptions Options = new() { AdminEnabled = true, SessionHours = 24, MaxTemplates = 2, CleanupMinutes = 30 };

    private sealed class Session(bool isDemo) : IDemoSession
    {
        public bool IsDemo => isDemo;
    }

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Limiter(bool allow) : IGuestSignupLimiter
    {
        public List<string> Asked { get; } = [];

        public bool TryAcquire(string clientKey)
        {
            Asked.Add(clientKey);
            return allow;
        }
    }

    private sealed class Tokens : IJwtTokenGenerator
    {
        public string GenerateToken(User user) => $"jwt-{user.Id}";
    }

    private sealed class NoAdmins : IAdminEmailPolicy
    {
        public bool IsAdminEmail(Email email) => false;
    }

    /// <summary>Answers the delete-account command by removing the user, as the real one does.</summary>
    private sealed class DeletingSender(FakeRepository<User> users) : ISender
    {
        public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
        {
            if (request is DeleteAccountCommand delete)
            {
                users.Remove(users.Items.Single(u => u.Id == delete.UserId));
                return Task.FromResult((TResponse)(object)Result.Success());
            }

            throw new NotSupportedException();
        }

        public Task Send<TRequest>(TRequest request, CancellationToken cancellationToken = default) where TRequest : IRequest => throw new NotSupportedException();
        public Task<object?> Send(object request, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public IAsyncEnumerable<TResponse> CreateStream<TResponse>(IStreamRequest<TResponse> request, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public IAsyncEnumerable<object?> CreateStream(object request, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    private static TemplateInput Input(string name = "Mine") =>
        new(name, "For the demo", "basic", "📜", new TemplateSpecDto("#ffffff", []));

    private static CustomTemplate DraftBy(Guid creator, string name = "Draft") =>
        CustomTemplate.Create(name, null, "basic", "📜", TemplateSpec.Create("#ffffff", []), creator);

    private static CustomTemplate BuiltIn() => Application.Templates.BuiltInTemplateCatalog.All[0];

    private static T Aged<T>(T user, double hoursAgo) where T : AuditableEntity
    {
        typeof(AuditableEntity).GetProperty(nameof(AuditableEntity.CreatedAt))!.SetValue(user, Now.AddHours(-hoursAgo));
        return user;
    }

    // ---- What the demo is not shown

    [Theory]
    [InlineData("kai@gmail.com", "k***@gmail.com")]
    [InlineData("a@b.co", "a***@b.co")]
    [InlineData("nobody", "***")]
    [InlineData(null, null)]
    public void An_email_keeps_its_first_letter_and_its_domain_and_nothing_else(string? email, string? expected) =>
        Assert.Equal(expected, DemoPrivacy.Email(email));

    private static Task<TResponse> Through<TRequest, TResponse>(bool isDemo, TRequest request, TResponse response) where TRequest : notnull =>
        new DemoPrivacyBehavior<TRequest, TResponse>(new Session(isDemo)).Handle(request, _ => Task.FromResult(response), CancellationToken.None);

    private static AdminUserRowDto Row(string? email) =>
        new(Guid.NewGuid(), email, "Kai", AccountType.Google, Role.Member, "Free", null, Now, 1, 0);

    private static AdminSubscriptionDto Subscription(string email) =>
        new(Guid.NewGuid(), email, SubscriptionStatus.Active, null, false, Now);

    [Fact]
    public async Task For_the_demo_the_users_list_shows_masked_emails_and_for_anyone_else_it_is_untouched()
    {
        var page = new PagedDto<AdminUserRowDto>([Row("kai@gmail.com"), Row(null)], 1, 25, 2);
        var query = new ListAdminUsersQuery(null, null, null, null, null, 1, 25);

        var demo = await Through(true, query, page);
        var other = await Through(false, query, page);

        Assert.Equal(["k***@gmail.com", null], demo.Items.Select(u => u.Email));
        Assert.Equal(["kai@gmail.com", null], other.Items.Select(u => u.Email));
    }

    [Fact]
    public async Task For_the_demo_a_user_page_hides_the_email_and_the_one_on_the_subscription()
    {
        var user = new AdminUserDto(
            Guid.NewGuid(), "kai@gmail.com", "Kai", null, AccountType.Google, Role.Member, "Free", false, null, false, false, Now, 0, 0, 0,
            new AiUsageDto(0, 20, Now), new AiUsageDto(0, 10, Now), Subscription("kai@gmail.com"), []);

        var shown = await Through(true, new GetAdminUserQuery(user.Id), (AdminUserDto?)user);

        Assert.Equal("k***@gmail.com", shown!.Email);
        Assert.Equal("k***@gmail.com", shown.Subscription!.Email);
    }

    [Fact]
    public async Task For_the_demo_the_audit_log_names_its_actors_by_a_masked_address()
    {
        IReadOnlyList<AuditEntryDto> log = [new(Now, "admin@example.com", "user.deleted", "id", null), new(Now, null, "user.deleted", "id", null)];

        var shown = await Through(true, new GetAdminAuditQuery(), log);

        Assert.Equal(["a***@example.com", null], shown.Select(e => e.Actor));
    }

    [Fact]
    public async Task For_the_demo_every_key_shows_only_dots_and_an_address_setting_is_masked()
    {
        var service = new IntegrationDto("sendgrid", "SendGrid", "Email", true,
        [
            new("SendGrid:ApiKey", "API key", true, true, SettingSource.Database, "••••abcd", "SG."),
            new("SendGrid:FromEmail", "Sender address", false, true, SettingSource.Configuration, "kai@gmail.com", null),
            new("Gemini:Model", "Model", false, true, SettingSource.Configuration, "gemini-3.5-flash-lite", null),
            new("Tavily:ApiKey", "API key", true, false, SettingSource.Configuration, null, null),
        ]);
        var all = new IntegrationsDto(true, [service], [new(Now, "kai@gmail.com", "integration.changed", "x", "set")]);

        var shown = await Through(true, new GetIntegrationsQuery(), all);

        Assert.Equal(["••••", "k***@gmail.com", "gemini-3.5-flash-lite", null], shown.Services.Single().Fields.Select(f => f.Value));
        Assert.Equal("k***@gmail.com", shown.RecentChanges.Single().Actor);
    }

    [Fact]
    public async Task For_the_demo_the_revenue_page_hides_who_paid()
    {
        var revenue = new AdminRevenueDto(
            new(2026, 12, 1), new(2026, 12, 16), null, null, "EUR", new RevenueTotalsDto(0, 0, 0, 0, 0), null, [], null, 0, 0, 0, 0, 0, 0, 0, 0, true, true,
            [Subscription("kai@gmail.com")],
            [new AdminPaymentDto("in_1", "kai@gmail.com", PaymentStatus.Paid, 29.99m, 0, "EUR", Now)]);

        var shown = await Through(true, new GetAdminRevenueQuery(), revenue);

        Assert.Equal("k***@gmail.com", shown.Subscriptions.Single().Email);
        Assert.Equal("k***@gmail.com", shown.RecentPayments.Single().Email);
    }

    // ---- Starting a demo

    [Fact]
    public async Task A_demo_makes_a_throwaway_admin_with_no_email_and_no_way_back_in_and_counts_against_the_client()
    {
        var users = new FakeRepository<User>();
        var limiter = new Limiter(true);

        var result = await new SignInAsDemoAdminCommandHandler(users, new FakeUnitOfWork(), new Tokens(), limiter, Options)
            .Handle(new("10.0.0.1"), CancellationToken.None);

        var user = Assert.Single(users.Items);
        Assert.True(result.IsSuccess);
        Assert.Equal((Role.DemoAdmin, AccountType.Guest, null, null), (user.Role, user.AccountType, user.Email?.Value, user.GuestToken));
        Assert.Equal($"jwt-{user.Id}", result.Value.Token);
        Assert.Null(result.Value.GuestToken);
        Assert.Equal(["demo:10.0.0.1"], limiter.Asked);
        Assert.Throws<DomainException>(() => user.UpgradeToGoogle("g-1", Email.Create("a@b.co"), null, null));
    }

    [Fact]
    public async Task No_demo_starts_while_it_is_off_or_when_the_client_has_had_its_share()
    {
        var users = new FakeRepository<User>();

        var off = await new SignInAsDemoAdminCommandHandler(users, new FakeUnitOfWork(), new Tokens(), new Limiter(true), new DemoOptions { AdminEnabled = false })
            .Handle(new("10.0.0.1"), CancellationToken.None);
        var tooMany = await new SignInAsDemoAdminCommandHandler(users, new FakeUnitOfWork(), new Tokens(), new Limiter(false), Options)
            .Handle(new("10.0.0.1"), CancellationToken.None);

        Assert.Equal(DemoErrors.Disabled, off.Error);
        Assert.Equal(DemoErrors.TooMany, tooMany.Error);
        Assert.Empty(users.Items);
    }

    // ---- What the demo may do to templates

    [Fact]
    public async Task The_demo_may_change_and_delete_its_own_drafts_but_not_a_built_in_or_someone_elses_or_one_on_offer()
    {
        var demo = Guid.NewGuid();
        var mine = DraftBy(demo, "Mine");
        var theirs = DraftBy(Guid.NewGuid(), "Theirs");
        var offered = DraftBy(demo, "Offered");
        offered.Publish();
        var builtIn = BuiltIn();
        var templates = new FakeRepository<CustomTemplate>(mine, theirs, offered, builtIn);
        var store = new UnitTests.Templates.TemplateTests.FakeAdminReadStore();
        var update = new UpdateTemplateCommandHandler(templates, new FakeUnitOfWork(), store, new FakeAudit());
        var delete = new DeleteTemplateCommandHandler(templates, new FakeUnitOfWork(), store, new FakeAudit());

        var changedMine = await update.Handle(new(demo, mine.Id, Input("Renamed"), true), CancellationToken.None);
        var updates = new List<string?>();
        var deletes = new List<string?>();
        foreach (var id in new[] { theirs.Id, offered.Id, builtIn.Id })
        {
            updates.Add((await update.Handle(new(demo, id, Input(), true), CancellationToken.None)).Error);
            deletes.Add((await delete.Handle(new(demo, id, true), CancellationToken.None)).Error);
        }

        Assert.True(changedMine.IsSuccess);
        Assert.Equal("Renamed", mine.Name);
        Assert.Equal([DemoErrors.NotYours, DemoErrors.NotYours, DemoErrors.NotYours], updates);
        Assert.Equal([DemoErrors.NotYours, DemoErrors.NotYours, TemplateApplicationErrors.BuiltIn], deletes);
        Assert.True((await delete.Handle(new(demo, mine.Id, true), CancellationToken.None)).IsSuccess);
        Assert.DoesNotContain(mine, templates.Items);
    }

    [Fact]
    public async Task The_demo_cannot_offer_a_template_and_an_admin_can_still_change_anyones()
    {
        var demo = Guid.NewGuid();
        var mine = DraftBy(demo);
        var publish = new SetTemplatePublishedCommandHandler(new FakeRepository<CustomTemplate>(mine), new FakeUnitOfWork(), new UnitTests.Templates.TemplateTests.FakeAdminReadStore(), new FakeAudit());

        var asDemo = await publish.Handle(new(demo, mine.Id, true, true), CancellationToken.None);
        var asAdmin = await publish.Handle(new(Guid.NewGuid(), mine.Id, true), CancellationToken.None);

        Assert.Equal(DemoErrors.NotAllowed, asDemo.Error);
        Assert.True(asAdmin.IsSuccess);
        Assert.True(mine.Published);
    }

    [Fact]
    public async Task The_demo_holds_only_a_few_templates()
    {
        var demo = Guid.NewGuid();
        var create = new CreateTemplateCommandHandler(new FakeRepository<CustomTemplate>(DraftBy(Guid.NewGuid())), new FakeUnitOfWork(), new FakeAudit(), Options);

        var first = await create.Handle(new(demo, Input("One"), true), CancellationToken.None);
        var second = await create.Handle(new(demo, Input("Two"), true), CancellationToken.None);
        var third = await create.Handle(new(demo, Input("Three"), true), CancellationToken.None);
        var admin = await create.Handle(new(Guid.NewGuid(), Input("Admin's")), CancellationToken.None);

        Assert.True(first.IsSuccess && second.IsSuccess);
        Assert.Equal(DemoErrors.TooManyTemplates(2), third.Error);
        Assert.True(admin.IsSuccess);
    }

    // ---- Roles

    [Fact]
    public async Task Nobody_is_made_a_demo_account_and_a_demo_account_is_never_given_another_role()
    {
        var demo = User.CreateDemoAdmin();
        var member = User.CreateFromGoogle("g-1", Email.Create("m@example.com"), "M", null);
        var handler = new ChangeRoleCommandHandler(new FakeRepository<User>(demo, member), new FakeUnitOfWork(), new NoAdmins(), new FakeAudit());

        var toDemo = await handler.Handle(new(Guid.NewGuid(), member.Id, Role.DemoAdmin), CancellationToken.None);
        var fromDemo = await handler.Handle(new(Guid.NewGuid(), demo.Id, Role.Admin), CancellationToken.None);

        Assert.Equal(AdminActionErrors.DemoRole, toDemo.Error);
        Assert.Equal(AdminActionErrors.DemoRole, fromDemo.Error);
        Assert.Equal((Role.Member, Role.DemoAdmin), (member.Role, demo.Role));
    }

    [Fact]
    public void The_demo_account_counts_as_an_admin_for_the_site_and_says_it_is_a_demo()
    {
        var me = MeDto.From(User.CreateDemoAdmin());

        Assert.True(me.IsAdmin);
        Assert.True(me.IsDemo);
        Assert.False(MeDto.From(User.CreateGuest()).IsDemo);
    }

    // ---- Clearing up

    [Fact]
    public async Task Demo_accounts_past_their_session_are_deleted_with_the_templates_they_made_and_nothing_else_is()
    {
        var old = Aged(User.CreateDemoAdmin(), 25);
        var fresh = Aged(User.CreateDemoAdmin(), 2);
        var guest = Aged(User.CreateGuest(), 24 * 30);
        var users = new FakeRepository<User>(old, fresh, guest);
        var builtIn = BuiltIn();
        var freshDraft = DraftBy(fresh.Id);
        var templates = new FakeRepository<CustomTemplate>(DraftBy(old.Id), freshDraft, builtIn);

        var deleted = await new PurgeDemoAccountsCommandHandler(users, templates, new FakeUnitOfWork(), new DeletingSender(users), Options, new FixedClock(), NullLogger<PurgeDemoAccountsCommandHandler>.Instance)
            .Handle(new(), CancellationToken.None);

        Assert.Equal(1, deleted);
        Assert.Equal([fresh.Id, guest.Id], users.Items.Select(u => u.Id));
        Assert.Equal([freshDraft.Id, builtIn.Id], templates.Items.Select(t => t.Id));
    }
}
