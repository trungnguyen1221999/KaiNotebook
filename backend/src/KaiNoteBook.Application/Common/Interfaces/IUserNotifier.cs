using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Tells a user, on whatever pages of theirs are open, that something happened that they did not ask for: a task finished, a notebook was
/// shared with them, their plan changed. Best effort and never throws: with no page open it does nothing, and it must never undo or
/// fail the thing that happened.
/// </summary>
public interface IUserNotifier
{
    Task NotifyAsync(Guid userId, UserEventKind kind, string message, string? path = null, CancellationToken cancellationToken = default);
}
