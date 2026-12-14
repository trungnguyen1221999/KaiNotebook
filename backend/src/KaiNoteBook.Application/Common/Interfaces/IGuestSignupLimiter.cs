namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Stops one client from creating guest accounts without end. Asked only when a guest account is really about to be
/// created, so a guest coming back with a valid token is never counted.
/// </summary>
public interface IGuestSignupLimiter
{
    /// <summary>Takes one new guest account for <paramref name="clientKey"/> (the caller's network address); false when it is over its share.</summary>
    bool TryAcquire(string clientKey);
}
