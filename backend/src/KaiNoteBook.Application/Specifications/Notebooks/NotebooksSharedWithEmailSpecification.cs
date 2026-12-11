using System.Linq.Expressions;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Specifications.Notebooks;

/// <summary>Notebooks someone invited this email to (by a <see cref="NotebookShare"/>), most recently updated first.</summary>
public sealed class NotebooksSharedWithEmailSpecification : BaseSpecification<Notebook>
{
    public NotebooksSharedWithEmailSpecification(string email) : base(BuildCriteria(email))
    {
        AddInclude(n => n.Shares);
        ApplyOrderByDescending(n => n.UpdatedAt);
    }

    // Normalizes once outside the expression tree, so the predicate only ever compares
    // 2 already-normalized Email values — nothing for the query provider to evaluate.
    private static Expression<Func<Notebook, bool>> BuildCriteria(string email)
    {
        var normalized = Email.Create(email);
        return n => n.Shares.Any(s => s.Email == normalized);
    }
}
