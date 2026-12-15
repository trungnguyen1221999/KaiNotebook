using System.Globalization;
using System.Text;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.Scheduling;

/// <summary>
/// Executes one run of a scheduled task with nobody watching: the agent searches and writes onto a page, which is laid
/// out and saved here. The run must already be marked running (the scheduler claims it); this records how it ended.
/// </summary>
public sealed class ScheduledTaskRunner
{
    private const int MaxSteps = 16;
    private const int MaxSummaryChars = 2000;

    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IRepository<TaskRun> _runs;
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<Page> _pages;
    private readonly IRepository<User> _users;
    private readonly IEmailSender _email;
    private readonly IUserNotifier _notifier;
    private readonly IAiClient _ai;
    private readonly SearchTools _search;
    private readonly IUnitOfWork _unitOfWork;
    private readonly TimeProvider _clock;
    private readonly EntitlementService _entitlements;
    private readonly SchedulerOptions _options;
    private readonly ILogger<ScheduledTaskRunner> _logger;
    private readonly List<Page> _addedPages = [];
    private Notebook? _addedNotebook;
    private AiReservation? _reservation;

    public ScheduledTaskRunner(
        IRepository<ScheduledTask> tasks,
        IRepository<TaskRun> runs,
        IRepository<Notebook> notebooks,
        IRepository<Page> pages,
        IRepository<User> users,
        IEmailSender email,
        IUserNotifier notifier,
        IAiClient ai,
        SearchTools search,
        IUnitOfWork unitOfWork,
        TimeProvider clock,
        EntitlementService entitlements,
        SchedulerOptions options,
        ILogger<ScheduledTaskRunner> logger)
    {
        _tasks = tasks;
        _runs = runs;
        _notebooks = notebooks;
        _pages = pages;
        _users = users;
        _email = email;
        _notifier = notifier;
        _ai = ai;
        _search = search;
        _unitOfWork = unitOfWork;
        _clock = clock;
        _entitlements = entitlements;
        _options = options;
        _logger = logger;
    }

    /// <summary>A run that can't continue, with what to tell the user.</summary>
    private sealed class RunFailedException : Exception
    {
        public RunFailedException(string message) : base(message)
        {
        }
    }

    public async Task ExecuteAsync(Guid runId, CancellationToken cancellationToken)
    {
        var run = await _runs.FindByIdAsync(runId, cancellationToken);
        if (run is null || run.Status != RunStatus.Running) return;
        var task = await _tasks.FindByIdAsync(run.TaskId, cancellationToken);
        if (task is null) return;

        var steps = new List<RunStep>();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(_options.RunBudget);
        string? failure = null;
        try
        {
            await WriteAsync(task, run, steps, timeout.Token);
        }
        catch (RunFailedException ex)
        {
            failure = ex.Message;
        }
        catch (DomainException ex)
        {
            failure = ex.Message;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            failure = SchedulingApplicationErrors.TimedOut;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Scheduled task {TaskId} run {RunId} failed", task.Id, run.Id);
            failure = AiErrors.Unavailable;
        }

        if (failure is null) return;

        // A run that failed doesn't count against the allowance.
        if (_reservation is not null) await _reservation.ReleaseAsync();

        // Don't keep the empty notebook or pages made for a run that wrote nothing.
        foreach (var page in _addedPages) _pages.Remove(page);
        if (_addedNotebook is not null) _notebooks.Remove(_addedNotebook);

        var now = _clock.GetUtcNow();
        run.Fail(now, failure, steps);
        task.RecordRun(RunStatus.Failed, now, failure);
        await _unitOfWork.SaveChangesAsync(CancellationToken.None);
        await AnnounceAsync(task, run);
        await NotifyAsync(task, run, null);
    }

    private async Task WriteAsync(ScheduledTask task, TaskRun run, List<RunStep> steps, CancellationToken cancellationToken)
    {
        if (!_ai.IsConfigured) throw new RunFailedException(AiErrors.NotConfigured);

        if (task.Output == TaskOutput.Notebook)
        {
            var room = await _entitlements.CheckCanCreateNotebookAsync(task.OwnerId, cancellationToken);
            if (room.IsFailure) throw new RunFailedException(room.Error!);
        }

        // From here the run costs AI, so it takes one of the owner's runs for the period (given back if the run fails).
        var taken = await _entitlements.ReserveTaskRunAsync(task.OwnerId, cancellationToken);
        if (taken.IsFailure) throw new RunFailedException(taken.Error!);
        _reservation = taken.Value;

        var now = _clock.GetUtcNow();
        var (notebook, pages, current) = await PrepareTargetAsync(task, now, cancellationToken);

        var ask = $"Run the scheduled task “{task.Name}”.\n\nInstructions:\n{task.Instructions}";
        var system = ChatPrompt.Build(NotebookContextFactory.Create(notebook, pages, current), [], write: true, ask, now, search: _search.Definitions().Count > 0, scheduled: true);
        var workspace = new AgentWorkspace(current.Id, current.Elements, pages.Select(p => p.Id));
        List<AiChatMessage> history = [AiChatMessage.User(ask)];

        var summary = new StringBuilder();
        // Drawing tools are offered only when the instructions ask for a drawing, as in the chat.
        DrawingPlan? drawing = DrawingIntent.Wants(task.Instructions) ? new DrawingPlan(null, false) : null;
        string? lastLabel = null;
        var repeat = 0;
        await foreach (var e in new AgentLoop(_ai, _search).RunAsync(system, history, workspace, write: true, drawing, MaxSteps, cancellationToken))
        {
            switch (e.Type)
            {
                case AgentEvent.TextType:
                    summary.Append(e.Text);
                    break;
                case AgentEvent.ToolType:
                    if (e.Label == lastLabel)
                    {
                        repeat++;
                        steps[^1] = steps[^1].WithLabel($"{lastLabel} ×{repeat}");
                    }
                    else
                    {
                        lastLabel = e.Label;
                        repeat = 1;
                        steps.Add(RunStep.Create(e.Label ?? e.Name, null, _clock.GetUtcNow()));
                    }
                    break;
                case AgentEvent.ErrorType:
                    throw new RunFailedException(e.Message ?? AiErrors.Unavailable);
            }
        }

        var placed = FlowLayout.Compose(workspace.Ops);
        var count = placed.Sum(p => p.Elements.Count);
        if (count == 0) throw new RunFailedException("The agent didn't write anything.");

        for (var i = 0; i < placed.Count; i++)
        {
            Page page;
            if (i == 0)
            {
                page = current;
            }
            else
            {
                page = notebook.AddPage(current.Position + i, task.Template);
                _pages.Add(page);
                _addedPages.Add(page);
            }

            foreach (var el in placed[i].Elements) page.AddElement(el.Type, el.X, el.Y, el.Width, el.Height, el.ZIndex, el.DataJson, el.Id);
        }

        notebook.NotifyContentChanged();
        var finished = _clock.GetUtcNow();
        var text = summary.ToString().Trim();
        run.Succeed(finished, text.Length > MaxSummaryChars ? text[..MaxSummaryChars] : text, notebook.Id, current.Id, count, steps);
        task.RecordRun(RunStatus.Succeeded, finished, null);
        await _unitOfWork.SaveChangesAsync(CancellationToken.None);
        await AnnounceAsync(task, run);
        await NotifyAsync(task, run, notebook);
    }

    /// <summary>Tells the owner, on any page of theirs that is open, that the run is over, so the task list and history can update by themselves.</summary>
    private Task AnnounceAsync(ScheduledTask task, TaskRun run) =>
        _notifier.NotifyAsync(
            task.OwnerId,
            UserEventKind.TaskRun,
            run.Status == RunStatus.Succeeded ? $"“{task.Name}” finished" : $"“{task.Name}” didn't finish",
            $"/dashboard/tasks/{task.Id}",
            CancellationToken.None);

    /// <summary>Emails the owner how the run ended. Best effort: a guest has no address, and a mail problem must not undo the run.</summary>
    private async Task NotifyAsync(ScheduledTask task, TaskRun run, Notebook? notebook)
    {
        if (!task.NotifyByEmail) return;
        try
        {
            var owner = await _users.FindByIdAsync(task.OwnerId, CancellationToken.None);
            if (owner?.Email is not { } to || !owner.NotifyOnTaskRun) return;

            await _email.SendTaskRunAsync(
                new TaskRunEmail(to, task.Id, task.Name, run.Status == RunStatus.Succeeded, run.Summary, run.Error, run.NotebookId, notebook?.Title, run.Changes, run.FinishedAt ?? _clock.GetUtcNow()),
                CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Could not email the result of run {RunId}", run.Id);
        }
    }

    /// <summary>The notebook and the empty page this run writes on, creating them as the task says.</summary>
    private async Task<(Notebook Notebook, IReadOnlyList<Page> Pages, Page Current)> PrepareTargetAsync(ScheduledTask task, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (task.Output == TaskOutput.Notebook)
        {
            var title = $"{task.NotebookTitle} · {DateIn(task.TimeZone, now)}";
            var created = Notebook.Create(task.OwnerId, title.Length > ScheduledTask.MaxNotebookTitleLength ? title[..ScheduledTask.MaxNotebookTitleLength] : title, task.Template);
            var first = created.AddPage(position: 0);
            _notebooks.Add(created);
            _pages.Add(first);
            _addedNotebook = created;
            _addedPages.Add(first);
            return (created, [first], first);
        }

        var notebook = task.NotebookId is { } id ? await _notebooks.FindByIdAsync(id, cancellationToken) : null;
        if (notebook is null || notebook.OwnerId != task.OwnerId) throw new RunFailedException(SchedulingApplicationErrors.NotebookDeleted);

        var existing = await _pages.ListAsync(new PagesByNotebookSpecification(notebook.Id), cancellationToken);
        // Write on the last page if it is still empty (a brand-new notebook); otherwise on a new page at the end.
        if (existing.Count > 0 && existing[^1].Elements.Count == 0) return (notebook, existing, existing[^1]);

        var page = notebook.AddPage(existing.Count == 0 ? 0 : existing[^1].Position + 1, task.Template);
        _pages.Add(page);
        _addedPages.Add(page);
        return (notebook, [.. existing, page], page);
    }

    private static string DateIn(string timeZone, DateTimeOffset now)
    {
        try
        {
            var local = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(timeZone));
            return local.ToString("MMM d, yyyy", CultureInfo.InvariantCulture);
        }
        catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            return now.ToString("MMM d, yyyy", CultureInfo.InvariantCulture);
        }
    }
}
