using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Finds/adds/removes one aggregate type. Generic on purpose: the common
/// shape (by id, by specification, add, remove) is the same for every
/// aggregate; what differs is which <see cref="ISpecification{TEntity}"/> a
/// use case passes in, not the repository's own surface.
/// </summary>
public interface IRepository<TEntity> where TEntity : Entity
{
    Task<TEntity?> FindByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<TEntity?> FirstOrDefaultAsync(ISpecification<TEntity> specification, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<TEntity>> ListAsync(ISpecification<TEntity> specification, CancellationToken cancellationToken = default);

    void Add(TEntity entity);
    void Remove(TEntity entity);
}
