using System.Linq.Expressions;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Specifications.Notebooks;

/// <summary>
/// A user's own notebooks, most recently updated first; <paramref name="search"/>
/// filters by title (case-insensitive) when given. Built with plain LINQ
/// (`ToLower`/`Contains`, not a Postgres-only function like `ILIKE`) so this
/// specification — in the Application layer — stays free of any EF Core/provider dependency.
/// </summary>
public sealed class NotebooksByOwnerSpecification : BaseSpecification<Notebook>
{
    public NotebooksByOwnerSpecification(Guid ownerId, string? search = null) : base(BuildCriteria(ownerId, search))
    {
        ApplyOrderByDescending(n => n.UpdatedAt);
    }

    private static Expression<Func<Notebook, bool>> BuildCriteria(Guid ownerId, string? search)
    {
        if (string.IsNullOrWhiteSpace(search)) return n => n.OwnerId == ownerId;
        var term = search.Trim().ToLower();
        return n => n.OwnerId == ownerId && n.Title.ToLower().Contains(term);
    }
}
