using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Scheduling;

/// <summary>
/// Starts scheduled tasks when they are due, and the runs users queued with "Run now". Every claim is a single atomic
/// update, so several API instances can share a database without running a task twice.
/// </summary>
public sealed class ScheduledTaskService : BackgroundService
{
    private static readonly TimeSpan StartDelay = TimeSpan.FromSeconds(10);

    private readonly IServiceScopeFactory _scopes;
    private readonly TimeProvider _clock;
    private readonly SchedulerOptions _options;
    private readonly ILogger<ScheduledTaskService> _logger;

    public ScheduledTaskService(IServiceScopeFactory scopes, TimeProvider clock, SchedulerOptions options, ILogger<ScheduledTaskService> logger)
    {
        _scopes = scopes;
        _clock = clock;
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
                    await TickAsync(stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogError(ex, "The task scheduler could not check for due tasks");
                }

                await Task.Delay(_options.Tick, stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
            // The app is stopping.
        }
    }

    private async Task TickAsync(CancellationToken cancellationToken)
    {
        var runIds = new List<Guid>();
        using (var scope = _scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var now = _clock.GetUtcNow();

            await FailStaleRunsAsync(db, now, cancellationToken);
            await ClaimDueTasksAsync(db, scope.ServiceProvider.GetRequiredService<EntitlementService>(), now, runIds, cancellationToken);
            await ClaimQueuedRunsAsync(db, now, runIds, cancellationToken);
        }

        await Task.WhenAll(runIds.Select(id => RunAsync(id, cancellationToken)));
    }

    /// <summary>Runs that died without reporting back (the app restarted mid-run) stop showing as running.</summary>
    private async Task FailStaleRunsAsync(ApplicationDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var cutoff = now - _options.StaleAfter;
        await db.TaskRuns
            .Where(r => (r.Status == RunStatus.Running && r.StartedAt < cutoff) || (r.Status == RunStatus.Queued && r.CreatedAt < cutoff))
            .ExecuteUpdateAsync(
                s => s.SetProperty(r => r.Status, RunStatus.Failed).SetProperty(r => r.Error, SchedulingApplicationErrors.Stalled).SetProperty(r => r.FinishedAt, now),
                cancellationToken);
    }

    private async Task ClaimDueTasksAsync(ApplicationDbContext db, EntitlementService entitlements, DateTimeOffset now, List<Guid> runIds, CancellationToken cancellationToken)
    {
        var due = await db.ScheduledTasks
            .AsNoTracking()
            .Where(t => t.Enabled && t.NextRunAt <= now)
            .OrderBy(t => t.NextRunAt)
            .Take(_options.MaxParallelRuns)
            .Select(t => new { t.Id, t.OwnerId, t.Cron, t.TimeZone, t.NextRunAt })
            .ToListAsync(cancellationToken);

        foreach (var task in due)
        {
            // Moving the due time forward is the claim: only one instance's update finds it still unchanged.
            var next = CronSchedule.Next(task.Cron, task.TimeZone, now);
            var claimed = await db.ScheduledTasks
                .Where(t => t.Id == task.Id && t.NextRunAt == task.NextRunAt)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.NextRunAt, next), cancellationToken);
            if (claimed != 1) continue;

            // Skip this slot when the previous run is still going.
            var cutoff = now - _options.StaleAfter;
            var busy = await db.TaskRuns.AnyAsync(
                r => r.TaskId == task.Id && (r.Status == RunStatus.Queued || r.Status == RunStatus.Running) && r.CreatedAt >= cutoff,
                cancellationToken);
            if (busy) continue;

            // An owner who has used all their runs this period gets no run (and no failed run in the history) until it resets.
            if ((await entitlements.CheckCanStartTaskRunAsync(task.OwnerId, cancellationToken)).IsFailure) continue;

            var run = TaskRun.Start(task.Id, task.OwnerId, RunTrigger.Schedule, now);
            db.TaskRuns.Add(run);
            await db.SaveChangesAsync(cancellationToken);
            runIds.Add(run.Id);
        }
    }

    private async Task ClaimQueuedRunsAsync(ApplicationDbContext db, DateTimeOffset now, List<Guid> runIds, CancellationToken cancellationToken)
    {
        var room = _options.MaxParallelRuns - runIds.Count;
        if (room <= 0) return;

        var queued = await db.TaskRuns
            .AsNoTracking()
            .Where(r => r.Status == RunStatus.Queued)
            .OrderBy(r => r.CreatedAt)
            .Take(room)
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);

        foreach (var id in queued)
        {
            var claimed = await db.TaskRuns
                .Where(r => r.Id == id && r.Status == RunStatus.Queued)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, RunStatus.Running).SetProperty(r => r.StartedAt, now), cancellationToken);
            if (claimed == 1) runIds.Add(id);
        }
    }

    private async Task RunAsync(Guid runId, CancellationToken cancellationToken)
    {
        try
        {
            using var scope = _scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<ScheduledTaskRunner>().ExecuteAsync(runId, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Scheduled run {RunId} crashed", runId);
        }
    }
}
