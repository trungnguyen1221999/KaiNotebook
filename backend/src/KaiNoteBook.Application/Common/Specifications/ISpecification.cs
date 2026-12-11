using System.Linq.Expressions;

namespace KaiNoteBook.Application.Common.Specifications;

/// <summary>
/// A reusable, named query against one aggregate's repository — the filter
/// (<see cref="Criteria"/>), what to eager-load, ordering and paging, all in
/// one object instead of scattered LINQ in every handler. Concrete
/// specifications live next to the use case they serve (e.g.
/// Specifications/Notebooks), each with an intention-revealing name
/// (<c>NotebooksByOwnerSpecification</c>), so the generic repository itself
/// can stay generic without becoming a "query anything" DAO.
/// </summary>
public interface ISpecification<TEntity>
{
    Expression<Func<TEntity, bool>>? Criteria { get; }

    /// <summary>Navigation properties to eager-load (one level deep — this app's aggregates don't need more).</summary>
    IReadOnlyList<Expression<Func<TEntity, object>>> Includes { get; }

    Expression<Func<TEntity, object>>? OrderBy { get; }
    Expression<Func<TEntity, object>>? OrderByDescending { get; }

    int Skip { get; }
    int Take { get; }
    bool IsPagingEnabled { get; }
}
