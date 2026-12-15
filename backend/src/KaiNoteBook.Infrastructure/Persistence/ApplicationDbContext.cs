using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// EF Core gateway to the database. Only exposes the aggregate roots
/// (<see cref="Notebook"/>, <see cref="Page"/>, <see cref="User"/>) — <see cref="NotebookShare"/>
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
    public DbSet<User> Users => Set<User>();
    public DbSet<ScheduledTask> ScheduledTasks => Set<ScheduledTask>();
    public DbSet<TaskRun> TaskRuns => Set<TaskRun>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<CustomTemplate> CustomTemplates => Set<CustomTemplate>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
        base.OnModelCreating(modelBuilder);
    }
}
