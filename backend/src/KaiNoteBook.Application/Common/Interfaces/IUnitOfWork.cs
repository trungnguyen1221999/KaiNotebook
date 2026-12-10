namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Commits everything changed in the current unit of work in a single
/// database transaction, then dispatches any domain events raised along the
/// way. A use case calls this once at the end, after making all its calls
/// into the Domain — it never calls a repository's save directly.
/// </summary>
public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
