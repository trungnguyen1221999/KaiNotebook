namespace KaiNoteBook.Domain.Scheduling.ValueObjects;

/// <summary>Where a scheduled task's results go.</summary>
public enum TaskOutput
{
    /// <summary>A new page in one existing notebook, every run.</summary>
    Page,

    /// <summary>A fresh notebook (titled with the run's date) for every run.</summary>
    Notebook,
}

public enum RunStatus
{
    Queued,
    Running,
    Succeeded,
    Failed,
}

public enum RunTrigger
{
    Schedule,
    Manual,
}

/// <summary>One thing the agent did during a run, as the run's history shows it.</summary>
public sealed record RunStep(string Label, string? Url, long At);
