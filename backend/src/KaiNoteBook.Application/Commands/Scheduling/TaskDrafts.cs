using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;

namespace KaiNoteBook.Application.Commands.Scheduling;

/// <summary>What a task draft means for the task: where its results go and when it first runs.</summary>
internal sealed record ResolvedDraft(TaskOutput Output, Guid? NotebookId, string? NotebookTitle, DateTimeOffset? NextRunAt);

internal static class TaskDrafts
{
    /// <summary>
    /// Checks the draft's schedule and destination. A "new notebook" destination is created here (and added to the
    /// unit of work, which the caller saves); an existing one must be the caller's own.
    /// </summary>
    public static async Task<Result<ResolvedDraft>> ResolveAsync(
        TaskDraft draft,
        Guid ownerId,
        IRepository<Notebook> notebooks,
        IRepository<Page> pages,
        TimeProvider clock,
        int minIntervalMinutes,
        CancellationToken cancellationToken)
    {
        if (CronSchedule.Problem(draft.Cron, draft.TimeZone, minIntervalMinutes) is { } problem) return Result.Failure<ResolvedDraft>(problem);
        var next = CronSchedule.Next(draft.Cron, draft.TimeZone, clock.GetUtcNow());

        var destination = draft.Destination;
        switch (destination.Kind)
        {
            case DestinationKind.Existing:
            {
                if (destination.NotebookId is not { } id) return Result.Failure<ResolvedDraft>(SchedulingApplicationErrors.DestinationInvalid);
                var notebook = await notebooks.FindByIdAsync(id, cancellationToken);
                if (notebook is null || notebook.OwnerId != ownerId) return Result.Failure<ResolvedDraft>(SchedulingApplicationErrors.NotebookGone);
                return Result.Success(new ResolvedDraft(TaskOutput.Page, notebook.Id, null, next));
            }
            case DestinationKind.New:
            {
                var created = Notebook.Create(ownerId, destination.Title ?? "", draft.Template);
                notebooks.Add(created);
                pages.Add(created.AddPage(position: 0));
                return Result.Success(new ResolvedDraft(TaskOutput.Page, created.Id, null, next));
            }
            case DestinationKind.PerRun:
                return Result.Success(new ResolvedDraft(TaskOutput.Notebook, null, destination.Title, next));
            default:
                return Result.Failure<ResolvedDraft>(SchedulingApplicationErrors.DestinationInvalid);
        }
    }
}
