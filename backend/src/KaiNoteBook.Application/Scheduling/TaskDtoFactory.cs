using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;

namespace KaiNoteBook.Application.Scheduling;

/// <summary>Builds task and run DTOs, adding the title of the notebook each one points at.</summary>
public sealed class TaskDtoFactory
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly TimeProvider _clock;
    private readonly SchedulerOptions _options;

    public TaskDtoFactory(IRepository<Notebook> notebooks, TimeProvider clock, SchedulerOptions options)
    {
        _notebooks = notebooks;
        _clock = clock;
        _options = options;
    }

    public async Task<IReadOnlyList<TaskDto>> TasksAsync(Guid ownerId, IEnumerable<ScheduledTask> tasks, CancellationToken cancellationToken)
    {
        var titles = await TitlesAsync(ownerId, cancellationToken);
        var now = _clock.GetUtcNow();
        return [.. tasks.Select(t => TaskDto.FromEntity(t, Title(titles, t.NotebookId), Emoji(titles, t.NotebookId), now, _options.StaleAfter))];
    }

    public async Task<TaskDto> TaskAsync(Guid ownerId, ScheduledTask task, CancellationToken cancellationToken) =>
        (await TasksAsync(ownerId, [task], cancellationToken))[0];

    public async Task<IReadOnlyList<TaskRunDto>> RunsAsync(Guid ownerId, IEnumerable<TaskRun> runs, IReadOnlyDictionary<Guid, string> taskNames, CancellationToken cancellationToken)
    {
        var titles = await TitlesAsync(ownerId, cancellationToken);
        var now = _clock.GetUtcNow();
        return [.. runs.Select(r => TaskRunDto.FromEntity(r, taskNames.GetValueOrDefault(r.TaskId, ""), Title(titles, r.NotebookId), now, _options.StaleAfter))];
    }

    private async Task<Dictionary<Guid, Notebook>> TitlesAsync(Guid ownerId, CancellationToken cancellationToken) =>
        (await _notebooks.ListAsync(new NotebooksByOwnerSpecification(ownerId), cancellationToken)).ToDictionary(n => n.Id);

    private static string? Title(Dictionary<Guid, Notebook> notebooks, Guid? id) => id is { } key && notebooks.TryGetValue(key, out var n) ? n.Title : null;

    private static string? Emoji(Dictionary<Guid, Notebook> notebooks, Guid? id) => id is { } key && notebooks.TryGetValue(key, out var n) ? n.Emoji : null;
}
