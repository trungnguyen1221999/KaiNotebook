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
        var rows = await _db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO ai_usage (user_id, period_start, count) VALUES ({userId}, {start}, 1)
            ON CONFLICT (user_id, period_start) DO UPDATE SET count = ai_usage.count + 1
            WHERE ai_usage.count < {limit}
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
            INSERT INTO ai_usage (user_id, period_start, count, task_runs) VALUES ({userId}, {start}, 0, 1)
            ON CONFLICT (user_id, period_start) DO UPDATE SET task_runs = ai_usage.task_runs + 1
            WHERE ai_usage.task_runs < {limit}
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
    }

    public async Task<int> GetTaskRunsUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        var start = periodStart.ToUniversalTime();
        return await _db.Set<AiUsageRow>().AsNoTracking()
            .Where(r => r.UserId == userId && r.PeriodStart == start)
            .Select(r => r.TaskRuns)
            .FirstOrDefaultAsync(cancellationToken);
    }
}
