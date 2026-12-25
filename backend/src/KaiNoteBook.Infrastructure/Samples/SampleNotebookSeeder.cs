using KaiNoteBook.Application.Samples;
using KaiNoteBook.Domain.Notebooks;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Samples;

/// <summary>
/// Stores the sample notebooks (see <see cref="SampleCatalog"/>) under the system account the first time the app runs, and stores a sample again
/// when what the app carries has changed, so a new version of a sample reaches every database by itself. Nobody can change a sample, so replacing
/// one never loses anyone's work. If the database isn't ready (for example it has not been migrated yet) it tries again a little later, a few times.
/// </summary>
internal sealed class SampleNotebookSeeder : BackgroundService
{
    private static readonly TimeSpan Retry = TimeSpan.FromSeconds(15);
    private const int Attempts = 8;

    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<SampleNotebookSeeder> _logger;

    public SampleNotebookSeeder(IServiceScopeFactory scopes, ILogger<SampleNotebookSeeder> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        for (var attempt = 1; attempt <= Attempts && !stoppingToken.IsCancellationRequested; attempt++)
        {
            try
            {
                var stored = await SeedAsync(stoppingToken);
                if (stored > 0) _logger.LogInformation("Stored {Count} sample notebook(s)", stored);
                return;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not store the sample notebooks (attempt {Attempt} of {Attempts})", attempt, Attempts);
                try
                {
                    await Task.Delay(Retry, stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }
        }
    }

    /// <summary>Stores the samples that are missing or out of date; returns how many it stored.</summary>
    internal async Task<int> SeedAsync(CancellationToken cancellationToken)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        if (!await db.Users.AnyAsync(u => u.Id == SampleNotebooks.OwnerId, cancellationToken))
        {
            db.Users.Add(User.CreateSystem(SampleNotebooks.OwnerId, SampleNotebooks.OwnerName));
            await db.SaveChangesAsync(cancellationToken);
        }

        var stored = 0;
        foreach (var sample in SampleCatalog.All)
        {
            var existing = await db.Notebooks.AsNoTracking().FirstOrDefaultAsync(n => n.Id == sample.Notebook.Id, cancellationToken);
            if (existing is not null)
            {
                var pages = await db.Pages.AsNoTracking().Include(p => p.Elements).Where(p => p.NotebookId == existing.Id).ToListAsync(cancellationToken);
                if (SampleCatalog.Fingerprint(existing, pages) == sample.Fingerprint()) continue;

                // The pages and their elements go with the notebook (the database cascades the delete).
                await db.Notebooks.Where(n => n.Id == existing.Id).ExecuteDeleteAsync(cancellationToken);
            }

            db.Notebooks.Add(sample.Notebook);
            db.Pages.AddRange(sample.Pages);
            await db.SaveChangesAsync(cancellationToken);
            stored++;
        }

        return stored;
    }
}
