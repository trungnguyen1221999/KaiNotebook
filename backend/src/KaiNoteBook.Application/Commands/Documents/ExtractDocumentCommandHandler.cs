using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Documents;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Documents;

public sealed class ExtractDocumentCommandHandler : IRequestHandler<ExtractDocumentCommand, Result<DocumentDto>>
{
    private readonly DocumentExtractor _extractor;

    public ExtractDocumentCommandHandler(DocumentExtractor extractor)
    {
        _extractor = extractor;
    }

    public Task<Result<DocumentDto>> Handle(ExtractDocumentCommand request, CancellationToken cancellationToken)
    {
        if (request.Bytes.Length == 0) return Task.FromResult(Result.Failure<DocumentDto>(DocumentErrors.NoFile));
        if (request.Bytes.Length > DocumentErrors.MaxUploadBytes) return Task.FromResult(Result.Failure<DocumentDto>(DocumentErrors.UploadTooLarge));
        return _extractor.ExtractAsync(request.Name, request.ContentType, request.Bytes, cancellationToken);
    }
}
