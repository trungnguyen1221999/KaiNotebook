using KaiNoteBook.Application.Templates;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Templates;

/// <summary>
/// Stores the templates the app started with the first time it runs, and any that are missing later. A stored template is never touched (an
/// admin may have changed or retired it), so this only ever adds. If the database isn't ready (for example it has not been migrated yet) it tries
/// again a little later, a few times.
/// </summary>
internal sealed class BuiltInTemplateSeeder : BackgroundService
{
    private static readonly TimeSpan Retry = TimeSpan.FromSeconds(15);
    private const int Attempts = 8;

    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<BuiltInTemplateSeeder> _logger;

    public BuiltInTemplateSeeder(IServiceScopeFactory scopes, ILogger<BuiltInTemplateSeeder> logger)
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
                var added = await SeedAsync(stoppingToken);
                if (added > 0) _logger.LogInformation("Stored {Count} built-in page templates", added);
                return;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not store the built-in page templates (attempt {Attempt} of {Attempts})", attempt, Attempts);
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

    /// <summary>Adds the built-in templates that aren't stored yet; returns how many it added.</summary>
    internal async Task<int> SeedAsync(CancellationToken cancellationToken)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var all = BuiltInTemplateCatalog.All;
        var ids = all.Select(t => t.Id).ToList();
        var stored = await db.CustomTemplates.AsNoTracking().Where(t => ids.Contains(t.Id)).Select(t => t.Id).ToListAsync(cancellationToken);
        var missing = all.Where(t => !stored.Contains(t.Id)).ToList();
        if (missing.Count == 0) return 0;

        db.CustomTemplates.AddRange(missing);
        await db.SaveChangesAsync(cancellationToken);
        return missing.Count;
    }
}
