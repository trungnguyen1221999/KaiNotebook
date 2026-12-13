using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>Everything needed to tell someone that a scheduled task finished (or failed).</summary>
public sealed record TaskRunEmail(
    Email To,
    Guid TaskId,
    string TaskName,
    bool Succeeded,
    string? Summary,
    string? Error,
    Guid? NotebookId,
    string? NotebookTitle,
    int Changes,
    DateTimeOffset FinishedAt);
