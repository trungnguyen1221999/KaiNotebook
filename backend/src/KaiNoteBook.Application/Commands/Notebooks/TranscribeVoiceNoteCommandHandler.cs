using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class TranscribeVoiceNoteCommandHandler : IRequestHandler<TranscribeVoiceNoteCommand, Result<TranscriptDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly ISpeechToTextService _speechToText;
    private readonly IVoiceSessionTokenService _tokens;

    public TranscribeVoiceNoteCommandHandler(IRepository<Notebook> notebooks, ISpeechToTextService speechToText, IVoiceSessionTokenService tokens)
    {
        _notebooks = notebooks;
        _speechToText = speechToText;
        _tokens = tokens;
    }

    public async Task<Result<TranscriptDto>> Handle(TranscribeVoiceNoteCommand request, CancellationToken cancellationToken)
    {
        if (!_speechToText.IsConfigured) return Result.Failure<TranscriptDto>(VoiceNoteErrors.NotConfigured);
        if (request.Audio.Length < VoiceNoteErrors.MinAudioBytes) return Result.Failure<TranscriptDto>(VoiceNoteErrors.NoAudio);
        if (request.Audio.Length > VoiceNoteErrors.MaxAudioBytes) return Result.Failure<TranscriptDto>(VoiceNoteErrors.AudioTooLarge);

        switch (_tokens.Validate(request.SessionToken, request.RequestingUserId, request.NotebookId))
        {
            case VoiceSessionTokenStatus.Expired: return Result.Failure<TranscriptDto>(VoiceNoteErrors.SessionExpired);
            case VoiceSessionTokenStatus.Invalid: return Result.Failure<TranscriptDto>(VoiceNoteErrors.SessionInvalid);
        }

        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        var role = notebook is null ? null : NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail);
        if (notebook is null || role is null) return Result.Failure<TranscriptDto>(NotebookApplicationErrors.NotFound);
        if (!NotebookAccess.CanEdit(role.Value)) return Result.Failure<TranscriptDto>(NotebookApplicationErrors.NoEditAccess);

        var result = await _speechToText.TranscribeAsync(request.Audio, NormalizeLanguage(request.Language), cancellationToken);
        return result.IsSuccess ? Result.Success(new TranscriptDto(result.Value)) : Result.Failure<TranscriptDto>(result.Error!);
    }

    // The hint is forwarded to a third party, so only a plain two-letter code goes through.
    private static string? NormalizeLanguage(string? language) =>
        language is { Length: 2 } && language.All(char.IsAsciiLetterLower) ? language : null;
}
