using System.Text.Json.Serialization;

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

/// <summary>One thing the agent did during a run, as the run's history shows it. Made through <see cref="Create"/>.</summary>
public sealed record RunStep
{
    public string Label { get; }

    public string? Url { get; }

    /// <summary>When it happened, in Unix milliseconds.</summary>
    public long At { get; }

    // Private: every RunStep must go through Create. The JSON the steps are stored as reads back through this constructor.
    [JsonConstructor]
    private RunStep(string label, string? url, long at)
    {
        Label = label;
        Url = url;
        At = at;
    }

    public static RunStep Create(string? label, string? url, DateTimeOffset at) => new(label ?? "", url, at.ToUnixTimeMilliseconds());

    /// <summary>The same step under another label (a tool called several times in a row is shown once, with a count).</summary>
    public RunStep WithLabel(string label) => new(label, Url, At);
}
