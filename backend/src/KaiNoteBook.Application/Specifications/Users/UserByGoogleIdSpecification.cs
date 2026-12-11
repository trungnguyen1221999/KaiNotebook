using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.Specifications.Users;

/// <summary>
/// A user by their Google "sub" claim — the stable key for a returning
/// Google sign-in, not the email, which Google itself says can change.
/// </summary>
public sealed class UserByGoogleIdSpecification : BaseSpecification<User>
{
    public UserByGoogleIdSpecification(string googleId) : base(u => u.GoogleId == googleId)
    {
    }
}
