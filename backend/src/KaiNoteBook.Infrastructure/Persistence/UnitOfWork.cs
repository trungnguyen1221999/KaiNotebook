using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Infrastructure.Persistence;

public sealed class UnitOfWork : IUnitOfWork
{
    private readonly ApplicationDbContext _context;
    private readonly IDomainEventDispatcher _dispatcher;

    public UnitOfWork(ApplicationDbContext context, IDomainEventDispatcher dispatcher)
    {
        _context = context;
        _dispatcher = dispatcher;
    }

    public async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var entitiesWithEvents = _context.ChangeTracker
            .Entries<Entity>()
            .Select(e => e.Entity)
            .Where(e => e.DomainEvents.Count > 0)
            .ToList();

        var result = await _context.SaveChangesAsync(cancellationToken);

        await _dispatcher.DispatchEventsAsync(entitiesWithEvents, cancellationToken);

        return result;
    }
}
