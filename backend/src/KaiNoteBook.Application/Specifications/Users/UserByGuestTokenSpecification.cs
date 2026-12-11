using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.Specifications.Users;

/// <summary>A guest's account, by the reclaim token the client kept in localStorage.</summary>
public sealed class UserByGuestTokenSpecification : BaseSpecification<User>
{
    public UserByGuestTokenSpecification(string guestToken) : base(u => u.GuestToken == guestToken)
    {
    }
}
