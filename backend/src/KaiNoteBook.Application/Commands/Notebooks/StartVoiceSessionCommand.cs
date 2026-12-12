using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>
/// Starts a voice-note recording on a notebook the caller can edit and returns the token that
/// transcription requests must carry. Billing (one AI use per recording) is the frontend's concern.
/// </summary>
public sealed record StartVoiceSessionCommand(Guid NotebookId, Guid RequestingUserId, string? RequestingUserEmail)
    : IRequest<Result<VoiceSessionDto>>;
