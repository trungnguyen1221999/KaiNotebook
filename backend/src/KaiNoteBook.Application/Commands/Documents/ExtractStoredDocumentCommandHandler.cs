using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Documents;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Documents;

public sealed class ExtractStoredDocumentCommandHandler : IRequestHandler<ExtractStoredDocumentCommand, Result<DocumentDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;
    private readonly DocumentExtractor _extractor;

    public ExtractStoredDocumentCommandHandler(IRepository<Notebook> notebooks, IFileStorage storage, DocumentExtractor extractor)
    {
        _notebooks = notebooks;
        _storage = storage;
        _extractor = extractor;
    }

    public async Task<Result<DocumentDto>> Handle(ExtractStoredDocumentCommand request, CancellationToken cancellationToken)
    {
        if (!StorageKeys.TryParseAssetKey(request.Key, out var ownerId, out var notebookId)) return Result.Failure<DocumentDto>(DocumentErrors.NotFound);

        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(notebookId), cancellationToken);
        // The key's owner must really own the notebook, so a key can't be forged to reach another notebook's files.
        if (notebook is null || notebook.OwnerId != ownerId
            || NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail) is null)
        {
            return Result.Failure<DocumentDto>(DocumentErrors.NotFound);
        }

        StoredFileInfo? info;
        byte[]? bytes;
        try
        {
            info = await _storage.GetInfoAsync(request.Key, cancellationToken);
            if (info is null) return Result.Failure<DocumentDto>(DocumentErrors.NotFound);
            if (info.Size > StorageKeys.FileMaxBytes) return Result.Failure<DocumentDto>(DocumentErrors.StoredTooLarge);

            bytes = await _storage.ReadAsync(request.Key, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return Result.Failure<DocumentDto>(DocumentErrors.StorageUnavailable);
        }

        if (bytes is null) return Result.Failure<DocumentDto>(DocumentErrors.NotFound);
        return await _extractor.ExtractAsync(request.Name, info.ContentType, bytes, cancellationToken);
    }
}
