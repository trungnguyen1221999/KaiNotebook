using KaiNoteBook.Application.Common.Interfaces;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Analytics;

/// <summary>How long visits are kept. Set under "Analytics" in appsettings.json.</summary>
public sealed class AnalyticsOptions
{
    public const int MinRetentionDays = 30;

    /// <summary>Visits older than this are deleted, once a day.</summary>
    public int RetentionDays { get; set; } = 400;

    /// <summary>Refuses a value that would wipe the reports, so a typo stops the app at start.</summary>
    public void Validate()
    {
        if (RetentionDays < MinRetentionDays) throw new InvalidOperationException($"Analytics:RetentionDays must be at least {MinRetentionDays}.");
    }
}

/// <summary>Deletes visits older than <see cref="AnalyticsOptions.RetentionDays"/>, shortly after start and then every day.</summary>
internal sealed class VisitorRetentionService : BackgroundService
{
    private static readonly TimeSpan Every = TimeSpan.FromDays(1);

    private readonly IServiceScopeFactory _scopes;
    private readonly AnalyticsOptions _options;
    private readonly TimeProvider _clock;
    private readonly ILogger<VisitorRetentionService> _logger;

    public VisitorRetentionService(IServiceScopeFactory scopes, AnalyticsOptions options, TimeProvider clock, ILogger<VisitorRetentionService> logger)
    {
        _scopes = scopes;
        _options = options;
        _clock = clock;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            // Not right at start, so it does not compete with the app starting up.
            await Task.Delay(TimeSpan.FromMinutes(2), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                await PurgeAsync(stoppingToken);
                await Task.Delay(Every, stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }

    private async Task PurgeAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = _scopes.CreateScope();
            var store = scope.ServiceProvider.GetRequiredService<IVisitorStore>();
            await store.PurgeBeforeAsync(_clock.GetUtcNow().AddDays(-_options.RetentionDays), cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Tried again tomorrow; the database being away for a moment must not stop the service.
            _logger.LogError(ex, "Deleting old visits failed");
        }
    }
}
