using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Scheduling;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Scheduling;
using KaiNoteBook.Domain.Common;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

public sealed record SetTaskEnabledRequest(bool Enabled);
public sealed record RunTaskRequest(bool CountAsNextRun = false);

/// <summary>Scheduled AI tasks: what the agent does on a schedule, and the history of its runs. Every call is scoped to the caller's own tasks.</summary>
[Authorize]
[ApiController]
[Route("api/tasks")]
public sealed class TasksController : ControllerBase
{
    private readonly ISender _sender;

    public TasksController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TaskDto>>> GetTasks(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetScheduledTasksQuery(User.GetUserId()), cancellationToken));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<TaskDto>> GetTask(Guid id, CancellationToken cancellationToken)
    {
        var task = await _sender.Send(new GetScheduledTaskQuery(id, User.GetUserId()), cancellationToken);
        return task is null ? NotFound() : Ok(task);
    }

    /// <summary>Saves a new task. The schedule is a five-field cron expression read in the given time zone, at least 15 minutes between runs.</summary>
    [HttpPost]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<TaskDto>> CreateTask([FromBody] TaskDraft draft, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new CreateScheduledTaskCommand(User.GetUserId(), draft), cancellationToken));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<TaskDto>> UpdateTask(Guid id, [FromBody] TaskDraft draft, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new UpdateScheduledTaskCommand(id, User.GetUserId(), draft), cancellationToken));

    /// <summary>Pauses or resumes a task.</summary>
    [HttpPatch("{id:guid}/enabled")]
    public async Task<ActionResult<TaskDto>> SetEnabled(Guid id, [FromBody] SetTaskEnabledRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new SetScheduledTaskEnabledCommand(id, User.GetUserId(), request.Enabled), cancellationToken));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteTask(Guid id, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new DeleteScheduledTaskCommand(id, User.GetUserId()), cancellationToken));

    /// <summary>
    /// Queues one run now; the scheduler starts it within about half a minute. <c>countAsNextRun</c> makes it replace the next
    /// scheduled run instead of being an extra one. 409 while the task is already running.
    /// </summary>
    [HttpPost("{id:guid}/run")]
    [EnableRateLimiting(RateLimitPolicies.RunTask)]
    public async Task<ActionResult<TaskRunDto>> RunNow(Guid id, [FromBody] RunTaskRequest? request, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new RunScheduledTaskNowCommand(id, User.GetUserId(), request?.CountAsNextRun ?? false), cancellationToken);
        return result.IsSuccess ? Accepted(result.Value) : FailureResult(result.Error);
    }

    /// <summary>The caller's runs, newest first; <paramref name="taskId"/> narrows them to one task.</summary>
    [HttpGet("runs")]
    public async Task<ActionResult<IReadOnlyList<TaskRunDto>>> GetRuns([FromQuery] Guid? taskId, [FromQuery] int limit = 50, CancellationToken cancellationToken = default) =>
        Ok(await _sender.Send(new GetTaskRunsQuery(User.GetUserId(), taskId, limit), cancellationToken));

    [HttpGet("runs/{runId:guid}")]
    public async Task<ActionResult<TaskRunDto>> GetRun(Guid runId, CancellationToken cancellationToken)
    {
        var run = await _sender.Send(new GetTaskRunQuery(runId, User.GetUserId()), cancellationToken);
        return run is null ? NotFound() : Ok(run);
    }

    private ActionResult ToActionResult(Result result) => result.IsSuccess ? Ok() : FailureResult(result.Error);

    private ActionResult<T> ToActionResult<T>(Result<T> result) => result.IsSuccess ? Ok(result.Value) : FailureResult(result.Error);

    /// <summary>Maps a failure to a status: 404 not found, 409 already running, 503 AI not set up, else 400.</summary>
    private ActionResult FailureResult(string? error) => error switch
    {
        SchedulingApplicationErrors.TaskNotFound or SchedulingApplicationErrors.RunNotFound => NotFound(error),
        SchedulingApplicationErrors.AlreadyRunning => Conflict(error),
        AiErrors.NotConfigured => StatusCode(StatusCodes.Status503ServiceUnavailable, error),
        BillingApplicationErrors.GoogleRequired => StatusCode(StatusCodes.Status403Forbidden, error),
        _ when BillingApplicationErrors.IsLimit(error) => StatusCode(StatusCodes.Status402PaymentRequired, error),
        _ => BadRequest(error),
    };
}
