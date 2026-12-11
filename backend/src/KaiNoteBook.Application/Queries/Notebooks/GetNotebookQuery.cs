using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>A notebook the user can open, as its owner or through sharing, with their role. Null if they have no access.</summary>
public sealed record GetNotebookQuery(Guid NotebookId, Guid RequestingUserId, string? RequestingUserEmail) : IRequest<NotebookWithRoleDto?>;
