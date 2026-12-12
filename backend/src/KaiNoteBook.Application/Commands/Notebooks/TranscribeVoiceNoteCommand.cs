using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>
/// Transcribes one spoken phrase (a WAV file) for a notebook the caller can edit. Only the owner or
/// an editor may dictate into a notebook, and only within a session started by <see cref="StartVoiceSessionCommand"/>.
/// <paramref name="Language"/> is an optional ISO 639-1 hint.
/// </summary>
public sealed record TranscribeVoiceNoteCommand(
    Guid NotebookId,
    Guid RequestingUserId,
    string? RequestingUserEmail,
    string? SessionToken,
    byte[] Audio,
    string? Language) : IRequest<Result<TranscriptDto>>;
