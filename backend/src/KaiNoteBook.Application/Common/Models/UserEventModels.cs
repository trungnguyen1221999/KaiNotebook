namespace KaiNoteBook.Application.Common.Models;

/// <summary>What a notification to one user is about.</summary>
public enum UserEventKind
{
    /// <summary>A scheduled task's run ended, well or not.</summary>
    TaskRun,

    /// <summary>Someone shared a notebook with the user.</summary>
    NotebookShared,

    /// <summary>The user's plan changed: Pro started, a payment failed, Pro ended.</summary>
    PlanChanged,
}

/// <summary>
/// A short notice for one user, pushed to their open pages. <paramref name="Path"/> is where in the app it leads (a page of the frontend),
/// or null. Only things the user is already allowed to see go in a message.
/// </summary>
public sealed record UserEventDto(DateTimeOffset At, UserEventKind Kind, string Message, string? Path);
