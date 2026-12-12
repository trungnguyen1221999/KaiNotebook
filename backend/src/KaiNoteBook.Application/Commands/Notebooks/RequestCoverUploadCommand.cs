using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>Step 1 of a custom notebook cover: checks the file and returns where the browser should upload it.</summary>
public sealed record RequestCoverUploadCommand(Guid UserId, string ContentType, long Size) : IRequest<Result<UploadTicketDto>>;
