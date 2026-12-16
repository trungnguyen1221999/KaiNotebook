using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Demo;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Demo;

/// <summary>Every so often, deletes the admin demo accounts that have lived their session, with what they made. Runs even while the demo is off, so nothing is left behind.</summary>
internal sealed class DemoAccountCleanupService : BackgroundService
{
    private static readonly TimeSpan StartDelay = TimeSpan.FromSeconds(20);

    private readonly IServiceScopeFactory _scopes;
    private readonly DemoOptions _options;
    private readonly ILogger<DemoAccountCleanupService> _logger;

    public DemoAccountCleanupService(IServiceScopeFactory scopes, DemoOptions options, ILogger<DemoAccountCleanupService> logger)
    {
        _scopes = scopes;
        _options = options;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(StartDelay, stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    using var scope = _scopes.CreateScope();
                    var deleted = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new PurgeDemoAccountsCommand(), stoppingToken);
                    if (deleted > 0) _logger.LogInformation("Deleted {Count} admin demo accounts", deleted);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogWarning(ex, "Could not delete the expired admin demo accounts");
                }

                await Task.Delay(TimeSpan.FromMinutes(_options.CleanupMinutes), stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
            // The app is stopping.
        }
    }
}
