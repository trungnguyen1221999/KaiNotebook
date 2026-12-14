using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Scheduling.Errors;
using KaiNoteBook.Domain.Scheduling.ValueObjects;

namespace KaiNoteBook.Domain.Scheduling.Entities;

/// <summary>
/// A recurring AI task: on a schedule the agent does what <see cref="Instructions"/> say and writes the result into a
/// notebook. The schedule is a five-field cron expression read in <see cref="TimeZone"/>; whether the expression and
/// time zone are valid is the Application layer's check (it has the cron library), the entity only keeps them.
/// </summary>
public sealed class ScheduledTask : AuditableEntity
{
    public const int MaxNameLength = 100;
    public const int MinInstructionsLength = 10;
    public const int MaxInstructionsLength = 4000;
    public const int MaxNotebookTitleLength = 80;

    public Guid OwnerId { get; private set; }
    public string Name { get; private set; }

    /// <summary>What the agent should do on each run, in the user's words.</summary>
    public string Instructions { get; private set; }

    public string Cron { get; private set; }

    /// <summary>An IANA time zone id, e.g. <c>Europe/Helsinki</c>.</summary>
    public string TimeZone { get; private set; }

    public TaskOutput Output { get; private set; }

    /// <summary>The notebook that receives a page each run (<see cref="TaskOutput.Page"/>); cleared if that notebook is deleted.</summary>
    public Guid? NotebookId { get; private set; }

    /// <summary>The title fresh notebooks get (<see cref="TaskOutput.Notebook"/>), followed by the run's date.</summary>
    public string? NotebookTitle { get; private set; }

    /// <summary>Template of the pages and notebooks the task creates.</summary>
    public Template Template { get; private set; }

    public bool Enabled { get; private set; }

    /// <summary>Whether the owner is emailed when a run finishes.</summary>
    public bool NotifyByEmail { get; private set; }

    /// <summary>When the task is next due; null while paused.</summary>
    public DateTimeOffset? NextRunAt { get; private set; }

    public DateTimeOffset? LastRunAt { get; private set; }
    public RunStatus? LastStatus { get; private set; }
    public string? LastError { get; private set; }

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private ScheduledTask() { }
#pragma warning restore CS8618

    public static ScheduledTask Create(
        Guid ownerId,
        string name,
        string instructions,
        string cron,
        string timeZone,
        TaskOutput output,
        Guid? notebookId,
        string? notebookTitle,
        Template template,
        DateTimeOffset? nextRunAt,
        bool notifyByEmail = true)
    {
        var now = DateTimeOffset.UtcNow;
        var task = new ScheduledTask
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId,
            Enabled = true,
            CreatedAt = now,
            UpdatedAt = now,
        };
        task.Apply(name, instructions, cron, timeZone, output, notebookId, notebookTitle, template, notifyByEmail);
        task.NextRunAt = nextRunAt;
        return task;
    }

    /// <summary>Changes what the task does and when. The caller works out the new <paramref name="nextRunAt"/>.</summary>
    public void Update(
        string name,
        string instructions,
        string cron,
        string timeZone,
        TaskOutput output,
        Guid? notebookId,
        string? notebookTitle,
        Template template,
        DateTimeOffset? nextRunAt,
        bool notifyByEmail = true)
    {
        Apply(name, instructions, cron, timeZone, output, notebookId, notebookTitle, template, notifyByEmail);
        NextRunAt = Enabled ? nextRunAt : null;
        Touch();
    }

    /// <summary>Pauses the task, or resumes it with the <paramref name="nextRunAt"/> the caller worked out.</summary>
    public void SetEnabled(bool enabled, DateTimeOffset? nextRunAt)
    {
        Enabled = enabled;
        NextRunAt = enabled ? nextRunAt : null;
        Touch();
    }

    /// <summary>The task has been picked up for a run; this is when it is due next.</summary>
    public void ScheduleNext(DateTimeOffset? nextRunAt)
    {
        NextRunAt = Enabled ? nextRunAt : null;
        Touch();
    }

    public void RecordRun(RunStatus status, DateTimeOffset at, string? error)
    {
        LastRunAt = at;
        LastStatus = status;
        LastError = status == RunStatus.Failed ? error : null;
        Touch();
    }

    /// <summary>A run of this task waiting to be picked up (started by hand with "Run now"). Runs are only made through their task.</summary>
    public TaskRun QueueRun(RunTrigger trigger, DateTimeOffset now) => TaskRun.Queue(Id, OwnerId, trigger, now);

    /// <summary>A run of this task that starts straight away (a scheduled one has no queue to wait in).</summary>
    public TaskRun StartRun(RunTrigger trigger, DateTimeOffset now) => TaskRun.Start(Id, OwnerId, trigger, now);

    private void Apply(
        string name,
        string instructions,
        string cron,
        string timeZone,
        TaskOutput output,
        Guid? notebookId,
        string? notebookTitle,
        Template template,
        bool notifyByEmail)
    {
        name = name?.Trim() ?? "";
        instructions = instructions?.Trim() ?? "";
        if (name.Length == 0) throw new DomainException(SchedulingErrors.NameRequired);
        if (name.Length > MaxNameLength) throw new DomainException(SchedulingErrors.NameTooLong);
        if (instructions.Length < MinInstructionsLength) throw new DomainException(SchedulingErrors.InstructionsTooShort);
        if (instructions.Length > MaxInstructionsLength) throw new DomainException(SchedulingErrors.InstructionsTooLong);

        if (output == TaskOutput.Page)
        {
            if (notebookId is null) throw new DomainException(SchedulingErrors.NotebookRequired);
            notebookTitle = null;
        }
        else
        {
            notebookTitle = notebookTitle?.Trim() ?? "";
            if (notebookTitle.Length == 0) throw new DomainException(SchedulingErrors.NotebookTitleRequired);
            if (notebookTitle.Length > MaxNotebookTitleLength) throw new DomainException(SchedulingErrors.NotebookTitleTooLong);
            notebookId = null;
        }

        Name = name;
        Instructions = instructions;
        Cron = cron;
        TimeZone = timeZone;
        Output = output;
        NotebookId = notebookId;
        NotebookTitle = notebookTitle;
        Template = template;
        NotifyByEmail = notifyByEmail;
    }
}
