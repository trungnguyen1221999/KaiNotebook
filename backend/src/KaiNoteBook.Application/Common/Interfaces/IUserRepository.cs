using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Finds/adds <see cref="User"/> aggregates. No "FindByEmail" — Google's
/// "sub" claim (<see cref="User.GoogleId"/>) is the stable key for a returning
/// Google sign-in, not the email, which Google itself says can change.
/// </summary>
public interface IUserRepository
{
    Task<User?> FindByGoogleIdAsync(string googleId, CancellationToken cancellationToken = default);
    Task<User?> FindByGuestTokenAsync(string guestToken, CancellationToken cancellationToken = default);
    void Add(User user);
}
