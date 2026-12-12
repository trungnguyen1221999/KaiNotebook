using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>
/// Checks an image or file about to be placed on a notebook's page and returns where the browser
/// should upload it. Only the owner or an editor may upload; files are stored under the owner's
/// prefix either way, so every key ties back to one notebook.
/// </summary>
public sealed record RequestAssetUploadCommand(
    Guid NotebookId,
    Guid RequestingUserId,
    string? RequestingUserEmail,
    AssetKind Kind,
    string FileName,
    string ContentType,
    long Size) : IRequest<Result<UploadTicketDto>>;
