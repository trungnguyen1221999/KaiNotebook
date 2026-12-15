using KaiNoteBook.Application.Common.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary><see cref="IAiUsageStore"/> over the `ai_usage` table. Reserving is a single upsert, so the limit holds under concurrent requests.</summary>
internal sealed class AiUsageStore : IAiUsageStore
{
    private readonly ApplicationDbContext _db;

    public AiUsageStore(ApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<bool> TryReserveAsync(Guid userId, DateTimeOffset periodStart, int limit, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        // Taking the use and logging it are one statement, so the log never holds a use the counter refused.
        var rows = await _db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            WITH reserved AS (
                INSERT INTO ai_usage (user_id, period_start, count) VALUES ({userId}, {start}, 1)
                ON CONFLICT (user_id, period_start) DO UPDATE SET count = ai_usage.count + 1
                WHERE ai_usage.count < {limit}
                RETURNING 1)
            INSERT INTO usage_events (user_id, kind, occurred_at) SELECT {userId}, {UsageEventRow.AiUse}, now() FROM reserved
            """,
            cancellationToken);
        return rows > 0;
    }

    public async Task ReleaseAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE ai_usage SET count = GREATEST(count - 1, 0) WHERE user_id = {userId} AND period_start = {start}",
            cancellationToken);
        await ForgetLatestEventAsync(userId, UsageEventRow.AiUse, cancellationToken);
    }

    public async Task<int> GetUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        return await _db.Set<AiUsageRow>().AsNoTracking()
            .Where(r => r.UserId == userId && r.PeriodStart == start)
            .Select(r => r.Count)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<bool> TryReserveTaskRunAsync(Guid userId, DateTimeOffset periodStart, int limit, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        var rows = await _db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            WITH reserved AS (
                INSERT INTO ai_usage (user_id, period_start, count, task_runs) VALUES ({userId}, {start}, 0, 1)
                ON CONFLICT (user_id, period_start) DO UPDATE SET task_runs = ai_usage.task_runs + 1
                WHERE ai_usage.task_runs < {limit}
                RETURNING 1)
            INSERT INTO usage_events (user_id, kind, occurred_at) SELECT {userId}, {UsageEventRow.TaskRun}, now() FROM reserved
            """,
            cancellationToken);
        return rows > 0;
    }

    public async Task ReleaseTaskRunAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE ai_usage SET task_runs = GREATEST(task_runs - 1, 0) WHERE user_id = {userId} AND period_start = {start}",
            cancellationToken);
        await ForgetLatestEventAsync(userId, UsageEventRow.TaskRun, cancellationToken);
    }

    /// <summary>A use that was given back didn't happen, so the newest matching entry in the log goes too.</summary>
    private Task<int> ForgetLatestEventAsync(Guid userId, string kind, CancellationToken cancellationToken) =>
        _db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            DELETE FROM usage_events WHERE id = (
                SELECT id FROM usage_events WHERE user_id = {userId} AND kind = {kind} ORDER BY occurred_at DESC LIMIT 1)
            """,
            cancellationToken);

    private static string KindName(UsageKind kind) => kind == UsageKind.TaskRun ? UsageEventRow.TaskRun : UsageEventRow.AiUse;

    public async Task LogUseAsync(Guid userId, UsageKind kind, CancellationToken cancellationToken = default)
    {
        var name = KindName(kind);
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO usage_events (user_id, kind, occurred_at) VALUES ({userId}, {name}, now())",
            cancellationToken);
    }

    public Task ForgetUseAsync(Guid userId, UsageKind kind, CancellationToken cancellationToken = default) =>
        ForgetLatestEventAsync(userId, KindName(kind), cancellationToken);

    public async Task<int> GetTaskRunsUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        return await _db.Set<AiUsageRow>().AsNoTracking()
            .Where(r => r.UserId == userId && r.PeriodStart == start)
            .Select(r => r.TaskRuns)
            .FirstOrDefaultAsync(cancellationToken);
    }
}
