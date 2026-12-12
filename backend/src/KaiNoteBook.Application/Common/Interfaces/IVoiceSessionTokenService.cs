namespace KaiNoteBook.Application.Common.Interfaces;

public enum VoiceSessionTokenStatus
{
    Valid,
    Expired,
    Invalid,
}

/// <summary>
/// Issues and checks the short-lived token that ties a voice-note recording to one user and one
/// notebook, so each transcribed phrase is known to belong to a session that was started properly.
/// </summary>
public interface IVoiceSessionTokenService
{
    /// <summary>Returns a signed token for this user and notebook, valid for a few hours.</summary>
    string Issue(Guid userId, Guid notebookId, out DateTimeOffset expiresAt);

    VoiceSessionTokenStatus Validate(string? token, Guid userId, Guid notebookId);
}
