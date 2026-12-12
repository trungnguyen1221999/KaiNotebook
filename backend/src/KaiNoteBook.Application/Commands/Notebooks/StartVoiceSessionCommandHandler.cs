using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class StartVoiceSessionCommandHandler : IRequestHandler<StartVoiceSessionCommand, Result<VoiceSessionDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly ISpeechToTextService _speechToText;
    private readonly IVoiceSessionTokenService _tokens;

    public StartVoiceSessionCommandHandler(IRepository<Notebook> notebooks, ISpeechToTextService speechToText, IVoiceSessionTokenService tokens)
    {
        _notebooks = notebooks;
        _speechToText = speechToText;
        _tokens = tokens;
    }

    public async Task<Result<VoiceSessionDto>> Handle(StartVoiceSessionCommand request, CancellationToken cancellationToken)
    {
        if (!_speechToText.IsConfigured) return Result.Failure<VoiceSessionDto>(VoiceNoteErrors.NotConfigured);

        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        var role = notebook is null ? null : NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail);
        if (notebook is null || role is null) return Result.Failure<VoiceSessionDto>(NotebookApplicationErrors.NotFound);
        if (!NotebookAccess.CanEdit(role.Value)) return Result.Failure<VoiceSessionDto>(NotebookApplicationErrors.NoEditAccess);

        var token = _tokens.Issue(request.RequestingUserId, notebook.Id, out var expiresAt);
        return Result.Success(new VoiceSessionDto(token, expiresAt));
    }
}
