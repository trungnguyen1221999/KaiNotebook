using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using KaiNoteBook.Infrastructure.Identity;
using Microsoft.Extensions.Configuration;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class LiveFeedTests
{
    private sealed class NoAdmins : IAdminEmailPolicy
    {
        public bool IsAdminEmail(Email email) => false;
    }

    private sealed class Tokens : IJwtTokenGenerator
    {
        public string GenerateToken(User user) => "token";
    }

    private sealed class Limiter(bool allow) : IGuestSignupLimiter
    {
        public bool TryAcquire(string clientKey) => allow;
    }

    private static SignInWithGoogleCommandHandler Google(FakeRepository<User> users, FakeLiveNotifier live) => new(users, new FakeUnitOfWork(), new NoAdmins(), new Tokens(), live);

    [Fact]
    public async Task A_new_Google_account_and_a_guest_becoming_one_go_to_the_live_feed_but_signing_in_again_does_not()
    {
        var live = new FakeLiveNotifier();
        var guest = User.CreateGuest();
        var users = new FakeRepository<User>(guest);
        var handler = Google(users, live);

        await handler.Handle(new("g-new", "new@example.com", "New", null, null), CancellationToken.None);
        await handler.Handle(new("g-up", "up@example.com", "Up", null, guest.GuestToken), CancellationToken.None);
        await handler.Handle(new("g-new", "new@example.com", "New", null, null), CancellationToken.None);
        await handler.Handle(new("g-up", "up@example.com", "Up", null, null), CancellationToken.None);

        Assert.Equal(
            [(LiveEventKind.Signup, "New sign-up with Google"), (LiveEventKind.Signup, "A guest signed in with Google")],
            live.Published);
    }

    [Fact]
    public async Task A_new_guest_account_goes_to_the_live_feed_but_a_returning_guest_or_a_refused_one_does_not()
    {
        var live = new FakeLiveNotifier();
        var returning = User.CreateGuest();
        var users = new FakeRepository<User>(returning);

        await new SignInAsGuestCommandHandler(users, new FakeUnitOfWork(), new Tokens(), new Limiter(true), live).Handle(new(null, "1.2.3.4"), CancellationToken.None);
        await new SignInAsGuestCommandHandler(users, new FakeUnitOfWork(), new Tokens(), new Limiter(true), live).Handle(new(returning.GuestToken, "1.2.3.4"), CancellationToken.None);
        await new SignInAsGuestCommandHandler(users, new FakeUnitOfWork(), new Tokens(), new Limiter(false), live).Handle(new(null, "1.2.3.4"), CancellationToken.None);

        Assert.Equal([(LiveEventKind.Signup, "New guest account")], live.Published);
    }

    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static RealtimeTicketService Tickets(Clock clock, string secret = "a-test-secret-of-at-least-32-characters!") =>
        new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:Secret"] = secret }).Build(), clock);

    [Fact]
    public void A_ticket_names_the_user_it_was_issued_to_until_it_expires()
    {
        var clock = new Clock(new DateTimeOffset(2026, 12, 15, 10, 0, 0, TimeSpan.Zero));
        var tickets = Tickets(clock);
        var user = Guid.NewGuid();

        var ticket = tickets.Issue(user, out var expires);

        Assert.Equal(clock.Now + RealtimeTicketService.Lifetime, expires);
        Assert.Equal(user, tickets.Validate(ticket));
        clock.Now = clock.Now.AddMinutes(1);
        Assert.Equal(user, tickets.Validate(ticket));
        clock.Now = clock.Now.AddMinutes(2);
        Assert.Null(tickets.Validate(ticket));
    }

    [Fact]
    public void A_ticket_that_was_altered_made_with_another_secret_or_is_just_junk_is_refused()
    {
        var clock = new Clock(new DateTimeOffset(2026, 12, 15, 10, 0, 0, TimeSpan.Zero));
        var tickets = Tickets(clock);
        var ticket = tickets.Issue(Guid.NewGuid(), out _);
        var parts = ticket.Split('.');
        var someoneElse = $"{Guid.NewGuid():N}.{parts[1]}.{parts[2]}";
        var longer = $"{parts[0]}.{long.Parse(parts[1]) + 3600}.{parts[2]}";

        Assert.Null(tickets.Validate(someoneElse));
        Assert.Null(tickets.Validate(longer));
        Assert.Null(Tickets(clock, "another-secret-of-at-least-32-characters!!").Validate(ticket));
        Assert.Null(tickets.Validate(null));
        Assert.Null(tickets.Validate(""));
        Assert.Null(tickets.Validate("not.a.ticket"));
        Assert.Null(tickets.Validate(new string('a', 500)));
    }
}
