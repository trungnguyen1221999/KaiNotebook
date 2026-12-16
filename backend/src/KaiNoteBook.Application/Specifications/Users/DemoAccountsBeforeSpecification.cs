using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Application.Specifications.Users;

/// <summary>Admin demo accounts made before <paramref name="cutoff"/>.</summary>
public sealed class DemoAccountsBeforeSpecification : BaseSpecification<User>
{
    public DemoAccountsBeforeSpecification(DateTimeOffset cutoff) : base(u => u.Role == Role.DemoAdmin && u.CreatedAt <= cutoff)
    {
    }
}
