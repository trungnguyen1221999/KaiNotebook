using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Common;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>The one <see cref="IRepository{TEntity}"/> implementation every aggregate's repository interface resolves to.</summary>
public sealed class EfRepository<TEntity> : IRepository<TEntity> where TEntity : Entity
{
    private readonly ApplicationDbContext _context;

    public EfRepository(ApplicationDbContext context)
    {
        _context = context;
    }

    public Task<TEntity?> FindByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
        _context.Set<TEntity>().FirstOrDefaultAsync(e => e.Id == id, cancellationToken);

    public Task<TEntity?> FirstOrDefaultAsync(ISpecification<TEntity> specification, CancellationToken cancellationToken = default) =>
        SpecificationEvaluator.Apply(_context.Set<TEntity>().AsQueryable(), specification).FirstOrDefaultAsync(cancellationToken);

    public async Task<IReadOnlyList<TEntity>> ListAsync(ISpecification<TEntity> specification, CancellationToken cancellationToken = default) =>
        await SpecificationEvaluator.Apply(_context.Set<TEntity>().AsQueryable(), specification).ToListAsync(cancellationToken);

    public void Add(TEntity entity) => _context.Set<TEntity>().Add(entity);

    public void Remove(TEntity entity) => _context.Set<TEntity>().Remove(entity);
}
