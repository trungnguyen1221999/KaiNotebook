using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>A notebook's pages and elements. Null when the notebook doesn't exist or the user has no access to it.</summary>
public sealed record GetNotebookContentQuery(Guid NotebookId, Guid RequestingUserId, string? RequestingUserEmail) : IRequest<NotebookContentDto?>;
