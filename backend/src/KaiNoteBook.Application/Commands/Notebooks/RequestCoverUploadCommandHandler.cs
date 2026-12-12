using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

public sealed class RequestCoverUploadCommandHandler : IRequestHandler<RequestCoverUploadCommand, Result<UploadTicketDto>>
{
    private readonly IFileStorage _storage;

    public RequestCoverUploadCommandHandler(IFileStorage storage)
    {
        _storage = storage;
    }

    public async Task<Result<UploadTicketDto>> Handle(RequestCoverUploadCommand request, CancellationToken cancellationToken)
    {
        if (!StorageKeys.CoverTypes.ContainsKey(request.ContentType))
            return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.CoverTypeNotAllowed);
        if (request.Size <= 0 || request.Size > StorageKeys.CoverMaxBytes)
            return Result.Failure<UploadTicketDto>(NotebookApplicationErrors.CoverTooLarge);

        var key = StorageKeys.NewCoverKey(request.UserId, request.ContentType);
        var url = await _storage.CreateUploadUrlAsync(key, request.ContentType, cancellationToken);
        return Result.Success(new UploadTicketDto(key, url, request.ContentType));
    }
}
