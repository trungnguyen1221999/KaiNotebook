namespace KaiNoteBook.Application.Scheduling;

/// <summary>How scheduled tasks are run. Set under "Scheduler" in appsettings.json; the defaults are used for anything left out.</summary>
public sealed class SchedulerOptions
{
    /// <summary>Runs of a task closer together than this are refused, so a schedule can't hammer the AI.</summary>
    public int MinIntervalMinutes { get; set; } = 15;

    /// <summary>The longest one run may take before it is stopped.</summary>
    public int RunBudgetMinutes { get; set; } = 5;

    /// <summary>How often the background service looks for due tasks.</summary>
    public int TickSeconds { get; set; } = 30;

    /// <summary>Most runs going at the same time on one instance.</summary>
    public int MaxParallelRuns { get; set; } = 3;

    /// <summary>A run still going this long after it began is taken to have died and is marked failed.</summary>
    public int StaleAfterMinutes { get; set; } = 15;

    /// <summary>Most scheduled tasks one user may have, whatever the plan. What a plan limits is how often they run, not how many exist.</summary>
    public int MaxTasksPerUser { get; set; } = 50;

    public TimeSpan RunBudget => TimeSpan.FromMinutes(RunBudgetMinutes);

    public TimeSpan Tick => TimeSpan.FromSeconds(TickSeconds);

    public TimeSpan StaleAfter => TimeSpan.FromMinutes(StaleAfterMinutes);

    /// <summary>Refuses numbers that make no sense, so a typo in appsettings.json stops the app at start.</summary>
    public void Validate()
    {
        if (MinIntervalMinutes < 1) throw new InvalidOperationException("Scheduler:MinIntervalMinutes must be at least 1.");
        if (RunBudgetMinutes < 1) throw new InvalidOperationException("Scheduler:RunBudgetMinutes must be at least 1.");
        if (TickSeconds < 5) throw new InvalidOperationException("Scheduler:TickSeconds must be at least 5.");
        if (MaxParallelRuns < 1) throw new InvalidOperationException("Scheduler:MaxParallelRuns must be at least 1.");
        if (StaleAfterMinutes <= RunBudgetMinutes) throw new InvalidOperationException("Scheduler:StaleAfterMinutes must be longer than Scheduler:RunBudgetMinutes.");
        if (MaxTasksPerUser < 1) throw new InvalidOperationException("Scheduler:MaxTasksPerUser must be at least 1.");
    }
}
