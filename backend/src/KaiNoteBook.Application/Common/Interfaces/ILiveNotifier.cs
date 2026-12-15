namespace KaiNoteBook.Application.Common.Interfaces;

using KaiNoteBook.Application.Common.Models;

/// <summary>
/// Tells whoever is watching the admin's Live View that something happened, so they see it at once instead of at the next refresh. Cheap
/// to call and never fails: with nobody watching it does nothing. A message never says who, only what and where.
/// </summary>
public interface ILiveNotifier
{
    /// <summary>The numbers changed (a visit was counted); watchers are sent the new ones.</summary>
    void Changed();

    /// <summary>Something worth a line in the activity feed happened. Also counts as a change.</summary>
    void Publish(LiveEventKind kind, string message);
}

/// <summary>
/// Issues and checks the short-lived ticket a browser uses to open a realtime connection. The browser cannot read the session cookie
/// (it is HttpOnly), so the frontend's server asks for a ticket on its behalf; a ticket works only for opening the connection.
/// </summary>
public interface IRealtimeTicketService
{
    /// <summary>A signed ticket for this user, valid for a couple of minutes.</summary>
    string Issue(Guid userId, out DateTimeOffset expiresAt);

    /// <summary>The user the ticket was issued to, or null if it is not genuine, was altered, or has expired.</summary>
    Guid? Validate(string? ticket);
}
