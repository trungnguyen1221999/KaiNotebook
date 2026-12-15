using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class SignInAsGuestTests
{
    private sealed class CountingLimiter : IGuestSignupLimiter
    {
        public bool Allow { get; init; } = true;
        public List<string> Asked { get; } = [];

        public bool TryAcquire(string clientKey)
        {
            Asked.Add(clientKey);
            return Allow;
        }
    }

    private sealed class FakeJwt : IJwtTokenGenerator
    {
        public string GenerateToken(User user) => $"jwt-{user.Id}";
    }

    private static SignInAsGuestCommandHandler Handler(FakeRepository<User> users, CountingLimiter limiter) =>
        new(users, new FakeUnitOfWork(), new FakeJwt(), limiter, new FakeLiveNotifier());

    [Fact]
    public async Task A_new_guest_is_created_and_counted_against_the_clients_allowance()
    {
        var users = new FakeRepository<User>();
        var limiter = new CountingLimiter();

        var result = await Handler(users, limiter).Handle(new(null, "10.0.0.1"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Single(users.Items);
        Assert.NotNull(result.Value.GuestToken);
        Assert.Equal(["10.0.0.1"], limiter.Asked);
    }

    [Fact]
    public async Task A_guest_with_a_valid_token_comes_back_without_using_the_allowance()
    {
        var guest = User.CreateGuest();
        var users = new FakeRepository<User>(guest);
        var limiter = new CountingLimiter { Allow = false };

        var result = await Handler(users, limiter).Handle(new(guest.GuestToken, "10.0.0.1"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(guest.Id, result.Value.UserId);
        Assert.Single(users.Items);
        Assert.Empty(limiter.Asked);
    }

    [Fact]
    public async Task A_client_over_its_allowance_gets_no_new_guest_even_with_a_made_up_token()
    {
        var users = new FakeRepository<User>();
        var limiter = new CountingLimiter { Allow = false };

        var fresh = await Handler(users, limiter).Handle(new(null, "10.0.0.1"), CancellationToken.None);
        var madeUp = await Handler(users, limiter).Handle(new("0123456789abcdef0123456789abcdef", "10.0.0.1"), CancellationToken.None);

        Assert.Equal(RateLimitErrors.TooManyGuests, fresh.Error);
        Assert.Equal(RateLimitErrors.TooManyGuests, madeUp.Error);
        Assert.Empty(users.Items);
    }
}
