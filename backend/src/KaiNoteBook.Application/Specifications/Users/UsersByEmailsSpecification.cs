using System.Linq.Expressions;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.Specifications.Users;

/// <summary>
/// Users with one of these emails — used to show a name/avatar next to a
/// notebook share, which is keyed on email, not a user id.
/// </summary>
public sealed class UsersByEmailsSpecification : BaseSpecification<User>
{
    public UsersByEmailsSpecification(IReadOnlyCollection<string> emails) : base(BuildCriteria(emails))
    {
    }

    private static Expression<Func<User, bool>> BuildCriteria(IReadOnlyCollection<string> emails)
    {
        var normalized = emails.Select(Email.Create).ToList();
        return u => u.Email != null && normalized.Contains(u.Email);
    }
}
