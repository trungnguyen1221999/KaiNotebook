using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Application.Specifications.Scheduling;
using KaiNoteBook.Domain.Scheduling.Entities;
using MediatR;

namespace KaiNoteBook.Application.Queries.Scheduling;

/// <summary>A user's scheduled tasks, newest first.</summary>
public sealed record GetScheduledTasksQuery(Guid OwnerId) : IRequest<IReadOnlyList<TaskDto>>;

/// <summary>One of a user's scheduled tasks; null when it isn't theirs or doesn't exist.</summary>
public sealed record GetScheduledTaskQuery(Guid TaskId, Guid OwnerId) : IRequest<TaskDto?>;

/// <summary>A user's runs, newest first, optionally only one task's (up to <see cref="Max"/>).</summary>
public sealed record GetTaskRunsQuery(Guid OwnerId, Guid? TaskId, int Limit = 50) : IRequest<IReadOnlyList<TaskRunDto>>
{
    public const int Max = 200;
}

/// <summary>One of a user's runs; null when it isn't theirs or doesn't exist.</summary>
public sealed record GetTaskRunQuery(Guid RunId, Guid OwnerId) : IRequest<TaskRunDto?>;

public sealed class GetScheduledTasksQueryHandler : IRequestHandler<GetScheduledTasksQuery, IReadOnlyList<TaskDto>>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly TaskDtoFactory _dtos;

    public GetScheduledTasksQueryHandler(IRepository<ScheduledTask> tasks, TaskDtoFactory dtos)
    {
        _tasks = tasks;
        _dtos = dtos;
    }

    public async Task<IReadOnlyList<TaskDto>> Handle(GetScheduledTasksQuery request, CancellationToken cancellationToken) =>
        await _dtos.TasksAsync(request.OwnerId, await _tasks.ListAsync(new ScheduledTasksByOwnerSpecification(request.OwnerId), cancellationToken), cancellationToken);
}

public sealed class GetScheduledTaskQueryHandler : IRequestHandler<GetScheduledTaskQuery, TaskDto?>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly TaskDtoFactory _dtos;

    public GetScheduledTaskQueryHandler(IRepository<ScheduledTask> tasks, TaskDtoFactory dtos)
    {
        _tasks = tasks;
        _dtos = dtos;
    }

    public async Task<TaskDto?> Handle(GetScheduledTaskQuery request, CancellationToken cancellationToken)
    {
        var task = await _tasks.FirstOrDefaultAsync(new ScheduledTaskByIdSpecification(request.TaskId, request.OwnerId), cancellationToken);
        return task is null ? null : await _dtos.TaskAsync(request.OwnerId, task, cancellationToken);
    }
}

public sealed class GetTaskRunsQueryHandler : IRequestHandler<GetTaskRunsQuery, IReadOnlyList<TaskRunDto>>
{
    private readonly IRepository<TaskRun> _runs;
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly TaskDtoFactory _dtos;

    public GetTaskRunsQueryHandler(IRepository<TaskRun> runs, IRepository<ScheduledTask> tasks, TaskDtoFactory dtos)
    {
        _runs = runs;
        _tasks = tasks;
        _dtos = dtos;
    }

    public async Task<IReadOnlyList<TaskRunDto>> Handle(GetTaskRunsQuery request, CancellationToken cancellationToken)
    {
        var take = Math.Clamp(request.Limit, 1, GetTaskRunsQuery.Max);
        var runs = await _runs.ListAsync(new TaskRunsByOwnerSpecification(request.OwnerId, request.TaskId, take), cancellationToken);
        var names = (await _tasks.ListAsync(new ScheduledTasksByOwnerSpecification(request.OwnerId), cancellationToken)).ToDictionary(t => t.Id, t => t.Name);
        return await _dtos.RunsAsync(request.OwnerId, runs, names, cancellationToken);
    }
}

public sealed class GetTaskRunQueryHandler : IRequestHandler<GetTaskRunQuery, TaskRunDto?>
{
    private readonly IRepository<TaskRun> _runs;
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly TaskDtoFactory _dtos;

    public GetTaskRunQueryHandler(IRepository<TaskRun> runs, IRepository<ScheduledTask> tasks, TaskDtoFactory dtos)
    {
        _runs = runs;
        _tasks = tasks;
        _dtos = dtos;
    }

    public async Task<TaskRunDto?> Handle(GetTaskRunQuery request, CancellationToken cancellationToken)
    {
        var run = await _runs.FirstOrDefaultAsync(new TaskRunByIdSpecification(request.RunId, request.OwnerId), cancellationToken);
        if (run is null) return null;
        var task = await _tasks.FindByIdAsync(run.TaskId, cancellationToken);
        return (await _dtos.RunsAsync(request.OwnerId, [run], new Dictionary<Guid, string> { [run.TaskId] = task?.Name ?? "" }, cancellationToken))[0];
    }
}
