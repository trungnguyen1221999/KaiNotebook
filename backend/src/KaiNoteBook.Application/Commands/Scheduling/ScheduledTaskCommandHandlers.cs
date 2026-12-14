using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Application.Specifications.Scheduling;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Scheduling;

public sealed class CreateScheduledTaskCommandHandler : IRequestHandler<CreateScheduledTaskCommand, Result<TaskDto>>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IUnitOfWork _unitOfWork;
    private readonly TaskDtoFactory _dtos;
    private readonly TimeProvider _clock;
    private readonly EntitlementService _entitlements;
    private readonly SchedulerOptions _options;

    public CreateScheduledTaskCommandHandler(
        IRepository<ScheduledTask> tasks,
        IRepository<Notebook> notebooks,
        IRepository<Page> pages,
        IUnitOfWork unitOfWork,
        TaskDtoFactory dtos,
        TimeProvider clock,
        EntitlementService entitlements,
        SchedulerOptions options)
    {
        _tasks = tasks;
        _notebooks = notebooks;
        _pages = pages;
        _unitOfWork = unitOfWork;
        _dtos = dtos;
        _clock = clock;
        _entitlements = entitlements;
        _options = options;
    }

    public async Task<Result<TaskDto>> Handle(CreateScheduledTaskCommand request, CancellationToken cancellationToken)
    {
        var allowed = await _entitlements.CheckCanCreateTaskAsync(request.OwnerId, cancellationToken);
        if (allowed.IsFailure) return Result.Failure<TaskDto>(allowed.Error!);
        if (request.Draft.Destination.Kind == DestinationKind.New)
        {
            var room = await _entitlements.CheckCanCreateNotebookAsync(request.OwnerId, cancellationToken);
            if (room.IsFailure) return Result.Failure<TaskDto>(room.Error!);
        }

        var draft = request.Draft;
        try
        {
            var resolved = await TaskDrafts.ResolveAsync(draft, request.OwnerId, _notebooks, _pages, _clock, _options.MinIntervalMinutes, cancellationToken);
            if (resolved.IsFailure) return Result.Failure<TaskDto>(resolved.Error!);

            var r = resolved.Value;
            var task = ScheduledTask.Create(request.OwnerId, draft.Name, draft.Instructions, draft.Cron.Trim(), draft.TimeZone, r.Output, r.NotebookId,             r.NotebookTitle, draft.Template, r.NextRunAt, draft.NotifyByEmail);
            _tasks.Add(task);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            return Result.Success(await _dtos.TaskAsync(request.OwnerId, task, cancellationToken));
        }
        catch (DomainException ex)
        {
            return Result.Failure<TaskDto>(ex.Message);
        }
    }
}

public sealed class UpdateScheduledTaskCommandHandler : IRequestHandler<UpdateScheduledTaskCommand, Result<TaskDto>>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IUnitOfWork _unitOfWork;
    private readonly TaskDtoFactory _dtos;
    private readonly TimeProvider _clock;
    private readonly EntitlementService _entitlements;
    private readonly SchedulerOptions _options;

    public UpdateScheduledTaskCommandHandler(
        IRepository<ScheduledTask> tasks,
        IRepository<Notebook> notebooks,
        IRepository<Page> pages,
        IUnitOfWork unitOfWork,
        TaskDtoFactory dtos,
        TimeProvider clock,
        EntitlementService entitlements,
        SchedulerOptions options)
    {
        _tasks = tasks;
        _notebooks = notebooks;
        _pages = pages;
        _unitOfWork = unitOfWork;
        _dtos = dtos;
        _clock = clock;
        _entitlements = entitlements;
        _options = options;
    }

    public async Task<Result<TaskDto>> Handle(UpdateScheduledTaskCommand request, CancellationToken cancellationToken)
    {
        var task = await _tasks.FirstOrDefaultAsync(new ScheduledTaskByIdSpecification(request.TaskId, request.OwnerId), cancellationToken);
        if (task is null) return Result.Failure<TaskDto>(SchedulingApplicationErrors.TaskNotFound);
        if (request.Draft.Destination.Kind == DestinationKind.New)
        {
            var room = await _entitlements.CheckCanCreateNotebookAsync(request.OwnerId, cancellationToken);
            if (room.IsFailure) return Result.Failure<TaskDto>(room.Error!);
        }

        var draft = request.Draft;
        try
        {
            var resolved = await TaskDrafts.ResolveAsync(draft, request.OwnerId, _notebooks, _pages, _clock, _options.MinIntervalMinutes, cancellationToken);
            if (resolved.IsFailure) return Result.Failure<TaskDto>(resolved.Error!);

            var r = resolved.Value;
            task.Update(draft.Name, draft.Instructions, draft.Cron.Trim(), draft.TimeZone, r.Output, r.NotebookId,             r.NotebookTitle, draft.Template, r.NextRunAt, draft.NotifyByEmail);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            return Result.Success(await _dtos.TaskAsync(request.OwnerId, task, cancellationToken));
        }
        catch (DomainException ex)
        {
            return Result.Failure<TaskDto>(ex.Message);
        }
    }
}

public sealed class SetScheduledTaskEnabledCommandHandler : IRequestHandler<SetScheduledTaskEnabledCommand, Result<TaskDto>>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IUnitOfWork _unitOfWork;
    private readonly TaskDtoFactory _dtos;
    private readonly TimeProvider _clock;

    public SetScheduledTaskEnabledCommandHandler(IRepository<ScheduledTask> tasks, IUnitOfWork unitOfWork, TaskDtoFactory dtos, TimeProvider clock)
    {
        _tasks = tasks;
        _unitOfWork = unitOfWork;
        _dtos = dtos;
        _clock = clock;
    }

    public async Task<Result<TaskDto>> Handle(SetScheduledTaskEnabledCommand request, CancellationToken cancellationToken)
    {
        var task = await _tasks.FirstOrDefaultAsync(new ScheduledTaskByIdSpecification(request.TaskId, request.OwnerId), cancellationToken);
        if (task is null) return Result.Failure<TaskDto>(SchedulingApplicationErrors.TaskNotFound);

        task.SetEnabled(request.Enabled, request.Enabled ? CronSchedule.Next(task.Cron, task.TimeZone, _clock.GetUtcNow()) : null);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success(await _dtos.TaskAsync(request.OwnerId, task, cancellationToken));
    }
}

public sealed class DeleteScheduledTaskCommandHandler : IRequestHandler<DeleteScheduledTaskCommand, Result>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IUnitOfWork _unitOfWork;

    public DeleteScheduledTaskCommandHandler(IRepository<ScheduledTask> tasks, IUnitOfWork unitOfWork)
    {
        _tasks = tasks;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result> Handle(DeleteScheduledTaskCommand request, CancellationToken cancellationToken)
    {
        var task = await _tasks.FirstOrDefaultAsync(new ScheduledTaskByIdSpecification(request.TaskId, request.OwnerId), cancellationToken);
        if (task is null) return Result.Failure(SchedulingApplicationErrors.TaskNotFound);

        _tasks.Remove(task);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }
}

public sealed class RunScheduledTaskNowCommandHandler : IRequestHandler<RunScheduledTaskNowCommand, Result<TaskRunDto>>
{
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IRepository<TaskRun> _runs;
    private readonly IAiClient _ai;
    private readonly IUnitOfWork _unitOfWork;
    private readonly TaskDtoFactory _dtos;
    private readonly TimeProvider _clock;
    private readonly SchedulerOptions _options;
    private readonly EntitlementService _entitlements;

    public RunScheduledTaskNowCommandHandler(
        IRepository<ScheduledTask> tasks,
        IRepository<TaskRun> runs,
        IAiClient ai,
        IUnitOfWork unitOfWork,
        TaskDtoFactory dtos,
        TimeProvider clock,
        SchedulerOptions options,
        EntitlementService entitlements)
    {
        _tasks = tasks;
        _runs = runs;
        _ai = ai;
        _unitOfWork = unitOfWork;
        _dtos = dtos;
        _clock = clock;
        _options = options;
        _entitlements = entitlements;
    }

    public async Task<Result<TaskRunDto>> Handle(RunScheduledTaskNowCommand request, CancellationToken cancellationToken)
    {
        var task = await _tasks.FirstOrDefaultAsync(new ScheduledTaskByIdSpecification(request.TaskId, request.OwnerId), cancellationToken);
        if (task is null) return Result.Failure<TaskRunDto>(SchedulingApplicationErrors.TaskNotFound);
        if (!_ai.IsConfigured) return Result.Failure<TaskRunDto>(AiErrors.NotConfigured);

        // Say so now rather than queue a run that would only fail; the run itself takes the allowance when it starts.
        var allowed = await _entitlements.CheckCanStartTaskRunAsync(request.OwnerId, cancellationToken);
        if (allowed.IsFailure) return Result.Failure<TaskRunDto>(allowed.Error!);

        var now = _clock.GetUtcNow();
        var busy = await _runs.FirstOrDefaultAsync(new UnfinishedRunsOfTaskSpecification(task.Id, now - _options.StaleAfter), cancellationToken);
        if (busy is not null) return Result.Failure<TaskRunDto>(SchedulingApplicationErrors.AlreadyRunning);

        var run = TaskRun.Queue(task.Id, task.OwnerId, RunTrigger.Manual, now);
        _runs.Add(run);
        // The run replaces the next scheduled one, so move the task on to the occurrence after it.
        if (request.CountAsNextRun && task.Enabled && task.NextRunAt is { } upcoming) task.ScheduleNext(CronSchedule.Next(task.Cron, task.TimeZone, upcoming));
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success((await _dtos.RunsAsync(request.OwnerId, [run], new Dictionary<Guid, string> { [task.Id] = task.Name }, cancellationToken))[0]);
    }
}
