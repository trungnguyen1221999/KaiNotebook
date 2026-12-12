using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class RequestAssetUploadCommandHandler : IRequestHandler<RequestAssetUploadCommand, Result<UploadTicketDto>>
{
    private readonly IRepository<Notebook> _notebooks;
    private readonly IFileStorage _storage;

    public RequestAssetUploadCommandHandler(IRepository<Notebook> notebooks, IFileStorage storage)
    {
        _notebooks = notebooks;
        _storage = storage;
    }

    public async Task<Result<UploadTicketDto>> Handle(RequestAssetUploadCommand request, CancellationToken cancellationToken)
    {
        var contentType = string.IsNullOrWhiteSpace(request.ContentType) ? "application/octet-stream" : request.ContentType;

        if (request.Kind == AssetKind.Image)
        {
            if (!StorageKeys.ImageTypes.Contains(contentType)) return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.ImageTypeNotAllowed);
            if (request.Size <= 0 || request.Size > StorageKeys.ImageMaxBytes) return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.ImageTooLarge);
        }
        else if (request.Size <= 0 || request.Size > StorageKeys.FileMaxBytes)
        {
            return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.FileTooLarge);
        }

        var notebook = await _notebooks.FirstOrDefaultAsync(new NotebookWithSharesByIdSpecification(request.NotebookId), cancellationToken);
        var role = notebook is null ? null : NotebookAccess.Resolve(notebook, request.RequestingUserId, request.RequestingUserEmail);
        if (notebook is null || role is null) return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.NotFound);
        if (!NotebookAccess.CanEdit(role.Value)) return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.NoEditAccess);

        var key = StorageKeys.NewAssetKey(notebook.OwnerId, notebook.Id, request.FileName);
        var url = await _storage.CreateUploadUrlAsync(key, contentType, cancellationToken);
        return Result.Success(new UploadTicketDto(key, url, contentType));
    }
}
