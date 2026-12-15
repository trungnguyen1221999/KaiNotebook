using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace KaiNoteBook.Api.Realtime;

/// <summary>
/// A signed-in user's own connection (SignalR): whatever pages of theirs are open receive the notices meant for them (a task finished,
/// a notebook was shared, their plan changed). A user only ever receives their own: messages are sent to the user the connection's
/// ticket was issued to, never to a group someone could join. The server sends; the browser never calls anything on it.
/// </summary>
[Authorize]
public sealed class UserHub : Hub
{
    public const string Path = "/hubs/me";

    /// <summary>The client-side method that receives one <c>UserEventDto</c>.</summary>
    public const string EventMethod = "event";
}

/// <summary>
/// <see cref="IUserNotifier"/> over <see cref="UserHub"/>. SignalR routes <c>Clients.User(id)</c> to every connection of that user (the
/// ticket's user id is the connection's identity). With none open it sends nothing. It never throws: a notice that can't be delivered must not
/// fail what it is about. On several instances only the one holding the connection delivers; the page still catches up on its next load.
/// </summary>
public sealed class UserNotifier : IUserNotifier
{
    private readonly IHubContext<UserHub> _hub;
    private readonly TimeProvider _clock;
    private readonly ILogger<UserNotifier> _logger;

    public UserNotifier(IHubContext<UserHub> hub, TimeProvider clock, ILogger<UserNotifier> logger)
    {
        _hub = hub;
        _clock = clock;
        _logger = logger;
    }

    public async Task NotifyAsync(Guid userId, UserEventKind kind, string message, string? path = null, CancellationToken cancellationToken = default)
    {
        try
        {
            await _hub.Clients.User(userId.ToString()).SendAsync(UserHub.EventMethod, new UserEventDto(_clock.GetUtcNow(), kind, message, path), cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Could not deliver a {Kind} notice to a user", kind);
        }
    }
}
