namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Counts a user's AI uses and scheduled task runs per period. Reserving is one atomic step in the database, so two
/// requests at once can't both take the last one.
/// </summary>
public interface IAiUsageStore
{
    /// <summary>Takes one use unless <paramref name="limit"/> are already used in the period; false when there is none left.</summary>
    Task<bool> TryReserveAsync(Guid userId, DateTimeOffset periodStart, int limit, CancellationToken cancellationToken = default);

    /// <summary>Gives back a use that was reserved but never produced anything.</summary>
    Task ReleaseAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default);

    Task<int> GetUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default);

    /// <summary>Takes one scheduled task run unless <paramref name="limit"/> are already used in the period; false when there is none left.</summary>
    Task<bool> TryReserveTaskRunAsync(Guid userId, DateTimeOffset periodStart, int limit, CancellationToken cancellationToken = default);

    /// <summary>Gives back a task run that was reserved but ended in failure.</summary>
    Task ReleaseTaskRunAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default);

    Task<int> GetTaskRunsUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default);

    /// <summary>
    /// Writes a use to the usage log without counting it, for a plan with no limit (the counted ones are logged as they are reserved).
    /// The log is only for reporting, such as the admin's charts of AI use by day.
    /// </summary>
    Task LogUseAsync(Guid userId, UsageKind kind, CancellationToken cancellationToken = default);

    /// <summary>Removes the newest log entry of that kind for a use that was given back (for a plan with no limit).</summary>
    Task ForgetUseAsync(Guid userId, UsageKind kind, CancellationToken cancellationToken = default);
}

/// <summary>What a use in the usage log was.</summary>
public enum UsageKind
{
    AiUse,
    TaskRun,
}
