using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

public enum DestinationKind
{
    /// <summary>A new page in one of the user's notebooks, every run.</summary>
    Existing,

    /// <summary>A notebook made when the task is saved; each run adds a page to it.</summary>
    New,

    /// <summary>A fresh notebook for every run, titled with the run's date.</summary>
    PerRun,
}

/// <summary>Where a task's results go, as the client sets it: a notebook to write to (<c>Existing</c>) or the title for new notebooks.</summary>
public sealed record TaskDestination(DestinationKind Kind, Guid? NotebookId, string? Title);

/// <summary>What a task is made of, as the schedule form sends it.</summary>
public sealed record TaskDraft(string Name, string Instructions, string Cron, string TimeZone, TaskDestination Destination, Template Template, bool NotifyByEmail = true);

public sealed record TaskDestinationDto(DestinationKind Kind, Guid? NotebookId, string? Title, string? Emoji);

public sealed record TaskDto(
    Guid Id,
    string Name,
    string Instructions,
    string Cron,
    string TimeZone,
    string Status,
    TaskDestinationDto Destination,
    Template Template,
    bool NotifyByEmail,
    DateTimeOffset? NextRunAt,
    DateTimeOffset? LastRunAt,
    RunStatus? LastStatus,
    string? LastError,
    DateTimeOffset CreatedAt)
{
    /// <summary>A run that died without reporting back shows as failed.</summary>
    public static TaskDto FromEntity(ScheduledTask task, string? notebookTitle, string? notebookEmoji, DateTimeOffset now)
    {
        var existing = task.Output == TaskOutput.Page;
        var stale = task.LastStatus is RunStatus.Running or RunStatus.Queued && task.LastRunAt is { } at && now - at > TaskRunDto.StaleAfter;
        return new TaskDto(
            task.Id,
            task.Name,
            task.Instructions,
            task.Cron,
            task.TimeZone,
            task.Enabled ? "active" : "paused",
            existing
                ? new TaskDestinationDto(DestinationKind.Existing, task.NotebookId, notebookTitle, notebookEmoji)
                : new TaskDestinationDto(DestinationKind.PerRun, null, task.NotebookTitle, null),
            task.Template,
            task.NotifyByEmail,
            task.Enabled ? task.NextRunAt : null,
            task.LastRunAt,
            stale ? RunStatus.Failed : task.LastStatus,
            stale ? SchedulingApplicationErrors.Stalled : task.LastError,
            task.CreatedAt);
    }
}

public sealed record TaskRunDto(
    Guid Id,
    Guid TaskId,
    string TaskName,
    RunTrigger Trigger,
    RunStatus Status,
    DateTimeOffset? StartedAt,
    DateTimeOffset? FinishedAt,
    long? DurationMs,
    string? Summary,
    string? Error,
    Guid? NotebookId,
    string? NotebookTitle,
    Guid? PageId,
    int Changes,
    IReadOnlyList<RunStep> Steps,
    DateTimeOffset CreatedAt)
{
    /// <summary>A run still going this long after it began is taken to have died.</summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromMinutes(15);

    public static TaskRunDto FromEntity(TaskRun run, string taskName, string? notebookTitle, DateTimeOffset now)
    {
        var stale = run.Status is RunStatus.Queued or RunStatus.Running && now - (run.StartedAt ?? run.CreatedAt) > StaleAfter;
        return new TaskRunDto(
            run.Id,
            run.TaskId,
            taskName,
            run.Trigger,
            stale ? RunStatus.Failed : run.Status,
            run.StartedAt,
            run.FinishedAt,
            run.Duration is { } d ? (long)d.TotalMilliseconds : null,
            run.Summary,
            stale ? SchedulingApplicationErrors.Stalled : run.Error,
            run.NotebookId,
            notebookTitle,
            run.PageId,
            run.Changes,
            run.Steps,
            run.CreatedAt);
    }
}
