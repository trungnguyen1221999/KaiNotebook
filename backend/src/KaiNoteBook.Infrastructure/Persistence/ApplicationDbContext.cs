using KaiNoteBook.Domain.Notebooks.Entities;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// EF Core gateway to the database. Only exposes the two aggregate roots
/// (<see cref="Notebook"/>, <see cref="Page"/>) — <see cref="NotebookShare"/>
/// and <see cref="Element"/> are reached through them, never queried directly.
/// See Persistence/Configurations/ for the Fluent API mapping of each entity.
/// </summary>
public sealed class ApplicationDbContext : DbContext
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options)
    {
    }

    public DbSet<Notebook> Notebooks => Set<Notebook>();
    public DbSet<Page> Pages => Set<Page>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
        base.OnModelCreating(modelBuilder);
    }
}
