using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Scheduling.ValueObjects;

namespace KaiNoteBook.Domain.Scheduling.Entities;

/// <summary>One execution of a <see cref="ScheduledTask"/>: queued, then running, then succeeded or failed.</summary>
public sealed class TaskRun : Entity
{
    private List<RunStep> _steps = [];

    public Guid TaskId { get; private set; }
    public Guid OwnerId { get; private set; }
    public RunTrigger Trigger { get; private set; }
    public RunStatus Status { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? StartedAt { get; private set; }
    public DateTimeOffset? FinishedAt { get; private set; }

    /// <summary>The agent's closing summary (Markdown).</summary>
    public string? Summary { get; private set; }

    public string? Error { get; private set; }
    public Guid? NotebookId { get; private set; }
    public Guid? PageId { get; private set; }

    /// <summary>Elements the run added.</summary>
    public int Changes { get; private set; }

    public IReadOnlyList<RunStep> Steps => _steps;

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private TaskRun() { }
#pragma warning restore CS8618

    /// <summary>Made through <see cref="ScheduledTask.QueueRun"/>: a run only exists as part of its task.</summary>
    internal static TaskRun Queue(Guid taskId, Guid ownerId, RunTrigger trigger, DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        TaskId = taskId,
        OwnerId = ownerId,
        Trigger = trigger,
        Status = RunStatus.Queued,
        CreatedAt = now,
    };

    /// <summary>A run that starts straight away (a scheduled one has no queue to wait in). Made through <see cref="ScheduledTask.StartRun"/>.</summary>
    internal static TaskRun Start(Guid taskId, Guid ownerId, RunTrigger trigger, DateTimeOffset now)
    {
        var run = Queue(taskId, ownerId, trigger, now);
        run.Status = RunStatus.Running;
        run.StartedAt = now;
        return run;
    }

    public void Succeed(DateTimeOffset now, string? summary, Guid notebookId, Guid pageId, int changes, IEnumerable<RunStep> steps)
    {
        Status = RunStatus.Succeeded;
        FinishedAt = now;
        Summary = summary;
        NotebookId = notebookId;
        PageId = pageId;
        Changes = changes;
        _steps = [.. steps];
    }

    public void Fail(DateTimeOffset now, string error, IEnumerable<RunStep> steps)
    {
        Status = RunStatus.Failed;
        FinishedAt = now;
        Error = error;
        _steps = [.. steps];
    }

    public TimeSpan? Duration => StartedAt is { } start && FinishedAt is { } end ? end - start : null;
}
