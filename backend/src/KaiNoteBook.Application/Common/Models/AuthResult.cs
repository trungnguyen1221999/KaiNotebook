namespace KaiNoteBook.Application.Common.Models;

/// <summary>
/// Result of a successful sign-in. <see cref="GuestToken"/> is only set for a
/// guest sign-in (new or reclaimed) — the client stores it (e.g. localStorage)
/// to reclaim the same guest account on a later visit.
/// </summary>
public sealed record AuthResult(Guid UserId, string Token, string? GuestToken);
