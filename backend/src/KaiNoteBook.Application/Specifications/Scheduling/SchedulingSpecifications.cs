using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;

namespace KaiNoteBook.Application.Specifications.Scheduling;

/// <summary>A user's scheduled tasks, newest first.</summary>
public sealed class ScheduledTasksByOwnerSpecification : BaseSpecification<ScheduledTask>
{
    public ScheduledTasksByOwnerSpecification(Guid ownerId) : base(t => t.OwnerId == ownerId)
    {
        ApplyOrderByDescending(t => t.CreatedAt);
    }
}

/// <summary>One of a user's scheduled tasks.</summary>
public sealed class ScheduledTaskByIdSpecification : BaseSpecification<ScheduledTask>
{
    public ScheduledTaskByIdSpecification(Guid id, Guid ownerId) : base(t => t.Id == id && t.OwnerId == ownerId)
    {
    }
}

/// <summary>A user's task runs, newest first, optionally only those of one task.</summary>
public sealed class TaskRunsByOwnerSpecification : BaseSpecification<TaskRun>
{
    public TaskRunsByOwnerSpecification(Guid ownerId, Guid? taskId, int take)
        : base(r => r.OwnerId == ownerId && (taskId == null || r.TaskId == taskId))
    {
        ApplyOrderByDescending(r => r.CreatedAt);
        ApplyPaging(0, take);
    }
}

/// <summary>One of a user's task runs.</summary>
public sealed class TaskRunByIdSpecification : BaseSpecification<TaskRun>
{
    public TaskRunByIdSpecification(Guid id, Guid ownerId) : base(r => r.Id == id && r.OwnerId == ownerId)
    {
    }
}

/// <summary>Runs of a task that haven't finished.</summary>
public sealed class UnfinishedRunsOfTaskSpecification : BaseSpecification<TaskRun>
{
    public UnfinishedRunsOfTaskSpecification(Guid taskId, DateTimeOffset notBefore)
        : base(r => r.TaskId == taskId
            && (r.Status == RunStatus.Queued || r.Status == RunStatus.Running)
            && r.CreatedAt >= notBefore)
    {
    }
}

