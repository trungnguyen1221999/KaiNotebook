using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Scheduling;

/// <summary>Saves a new scheduled task for its owner.</summary>
public sealed record CreateScheduledTaskCommand(Guid OwnerId, TaskDraft Draft) : IRequest<Result<TaskDto>>;

/// <summary>Changes a task's details and schedule. Only its owner may.</summary>
public sealed record UpdateScheduledTaskCommand(Guid TaskId, Guid OwnerId, TaskDraft Draft) : IRequest<Result<TaskDto>>;

/// <summary>Pauses or resumes a task. Only its owner may.</summary>
public sealed record SetScheduledTaskEnabledCommand(Guid TaskId, Guid OwnerId, bool Enabled) : IRequest<Result<TaskDto>>;

/// <summary>Deletes a task and its run history; notebooks it wrote stay. Only its owner may.</summary>
public sealed record DeleteScheduledTaskCommand(Guid TaskId, Guid OwnerId) : IRequest<Result>;

/// <summary>
/// Queues one run of a task for the scheduler to pick up now. With <paramref name="CountAsNextRun"/> the run stands in for
/// the next scheduled one, which is skipped. Only the task's owner may.
/// </summary>
public sealed record RunScheduledTaskNowCommand(Guid TaskId, Guid OwnerId, bool CountAsNextRun = false) : IRequest<Result<TaskRunDto>>;
