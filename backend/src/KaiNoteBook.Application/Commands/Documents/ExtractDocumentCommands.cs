using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Documents;

/// <summary>Reads the text of a document the user picked in the chat box. <paramref name="Bytes"/> is the file as the browser sent it.</summary>
public sealed record ExtractDocumentCommand(string Name, string ContentType, byte[] Bytes) : IRequest<Result<DocumentDto>>;

/// <summary>
/// Reads the text of a file already uploaded into a notebook, when the user may open that notebook (as its owner, by
/// invite or through link access).
/// </summary>
public sealed record ExtractStoredDocumentCommand(Guid RequestingUserId, string? RequestingUserEmail, string Key, string Name) : IRequest<Result<DocumentDto>>;
